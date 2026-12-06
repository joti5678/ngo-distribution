'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  Download,
  Eye,
  FileArchive,
  HardDrive,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';

interface BackupRecord {
  id: string;
  backup_name: string;
  backup_type: 'manual' | 'auto' | 'pre_restore' | string;
  storage_path: string;
  file_size_bytes: number;
  table_count: number;
  total_rows: number;
  tables_summary: Record<string, number>;
  status: string;
  notes: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
  created_at: string;
}

interface BackupSettings {
  id: number;
  auto_backup_enabled: boolean;
  backup_time_gmt6: string;
  retention_days: number;
  include_logs_tables: boolean;
  github_repo: string;
  last_auto_backup_date: string | null;
  last_auto_backup_at: string | null;
}

function formatBytes(bytes: number): string {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return 'Never';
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

function getBackupTypeBadge(type: string) {
  switch (type) {
    case 'auto':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'pre_restore':
      return 'bg-amber-100 text-amber-900 border-amber-300';
    default:
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not read file contents.'));
        return;
      }
      resolve(res.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(file);
  });
}

export default function CombinedBackupCenterPage() {
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [activeTab, setActiveTab] = useState<'database' | 'site'>('database');

  // Data States
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [totalSizeBytes, setTotalSizeBytes] = useState<number>(0);
  const [settings, setSettings] = useState<BackupSettings>({
    id: 1,
    auto_backup_enabled: true,
    backup_time_gmt6: '02:00',
    retention_days: 14,
    include_logs_tables: false,
    github_repo: '',
    last_auto_backup_date: null,
    last_auto_backup_at: null,
  });
  const [ghEnv, setGhEnv] = useState<{ has_token: boolean; env_repo: string }>({
    has_token: false,
    env_repo: '',
  });

  // Action Loading & Filter States
  const [savingSettings, setSavingSettings] = useState(false);
  const [backupNotes, setBackupNotes] = useState('');
  const [manualIncludeLogs, setManualIncludeLogs] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'manual' | 'auto' | 'pre_restore'>('all');

  // Local Upload Restore Ref & State
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  // Inspect Tables Modal
  const [inspectBackup, setInspectBackup] = useState<BackupRecord | null>(null);

  // Backup Confirm + Live Progress + Animated Success Popup Modal
  const [backupModal, setBackupModal] = useState<{
    phase: 'confirm' | 'running' | 'success' | 'error';
    progress: number;
    statusText: string;
    resultBackup?: BackupRecord | null;
    prunedCount?: number;
    errorMessage?: string;
  } | null>(null);

  // Download Confirmation Modal (DB Snapshot or GitHub Site .ZIP)
  const [downloadConfirm, setDownloadConfirm] = useState<{
    kind: 'db' | 'site';
    backup?: BackupRecord | null;
    busy: boolean;
    error?: string;
  } | null>(null);

  // Master-Password Protected Modal (restore | delete_single | delete_all)
  const [authModal, setAuthModal] = useState<{
    mode: 'restore_cloud' | 'restore_upload' | 'delete_single' | 'delete_all';
    targetBackup?: BackupRecord | null;
  } | null>(null);
  const [masterPwd, setMasterPwd] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalErr, setModalErr] = useState('');
  const [restoreReport, setRestoreReport] = useState<{
    restoredTables: number;
    restoredRows: number;
    errors: string[];
    message: string;
  } | null>(null);

  // Toast Notice
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  };

  const loadBackupCenter = useCallback(async () => {
    setLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/backup', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Backup Center.');

      setBackups(data.backups || []);
      setTotalSizeBytes(Number(data.total_size_bytes) || 0);
      if (data.settings) {
        setSettings({
          id: 1,
          auto_backup_enabled: Boolean(data.settings.auto_backup_enabled),
          backup_time_gmt6: data.settings.backup_time_gmt6 || '02:00',
          retention_days: Number(data.settings.retention_days) || 14,
          include_logs_tables: Boolean(data.settings.include_logs_tables),
          github_repo: data.settings.github_repo || '',
          last_auto_backup_date: data.settings.last_auto_backup_date || null,
          last_auto_backup_at: data.settings.last_auto_backup_at || null,
        });
        setManualIncludeLogs(Boolean(data.settings.include_logs_tables));
      }
      if (data.github_env_configured) {
        setGhEnv(data.github_env_configured);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load Backup Center.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBackupCenter();
  }, [loadBackupCenter]);

  const filteredBackups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return backups.filter((b) => {
      if (typeFilter !== 'all' && b.backup_type !== typeFilter) return false;
      if (!q) return true;
      return (
        b.backup_name.toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q) ||
        (b.created_by_name || '').toLowerCase().includes(q)
      );
    });
  }, [backups, searchQuery, typeFilter]);

  const latestBackup = backups[0] || null;
  const activeRepoDisplay = ghEnv.env_repo || settings.github_repo || 'Not configured';

  // Step 1: Open Backup Confirmation Popup
  const handleOpenBackupConfirm = () => {
    setBackupModal({
      phase: 'confirm',
      progress: 0,
      statusText: 'Ready to create full encrypted cloud snapshot',
    });
  };

  // Step 2: Run Manual Backup with Interactive Live Progress Bar -> Animated Success Popup
  const handleConfirmRunBackup = async () => {
    setBackupModal({
      phase: 'running',
      progress: 8,
      statusText: 'Verifying Super Admin session & storage bucket...',
    });

    const stages = [
      { target: 24, text: 'Exporting core configuration, users, roles & menus...' },
      { target: 46, text: 'Scanning warehouses, distribution points & inventory tables...' },
      { target: 68, text: 'Collecting manifests, LPG targets & distribution reports...' },
      { target: 84, text: 'Compressing snapshot with Gzip (.json.gz)...' },
      { target: 93, text: 'Uploading securely to private cloud bucket & pruning old copies...' },
    ];

    let stageIdx = 0;
    const progressTimer = setInterval(() => {
      setBackupModal((prev) => {
        if (!prev || prev.phase !== 'running') return prev;
        const currentStage = stages[Math.min(stageIdx, stages.length - 1)];
        const nextPct = Math.min(94, prev.progress + (prev.progress < 70 ? 5 : 2));
        if (nextPct >= currentStage.target && stageIdx < stages.length - 1) {
          stageIdx += 1;
        }
        return {
          ...prev,
          progress: nextPct,
          statusText: stages[Math.min(stageIdx, stages.length - 1)].text,
        };
      });
    }, 450);

    try {
      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'create_backup',
          payload: {
            include_logs_tables: manualIncludeLogs,
            notes: backupNotes.trim() || 'Manual full database backup',
          },
        }),
      });

      clearInterval(progressTimer);

      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Backup creation failed.');

      setBackupModal({
        phase: 'running',
        progress: 100,
        statusText: 'Snapshot verified & saved in private cloud!',
      });

      setBackupNotes('');
      await loadBackupCenter();

      setTimeout(() => {
        setBackupModal({
          phase: 'success',
          progress: 100,
          statusText: 'Completed',
          resultBackup: data.backup || null,
          prunedCount: Number(data.pruned_count || 0),
        });
      }, 450);
    } catch (err: any) {
      clearInterval(progressTimer);
      setBackupModal({
        phase: 'error',
        progress: 0,
        statusText: 'Failed',
        errorMessage: err?.message || 'Unexpected error while creating database backup.',
      });
    }
  };

  // Save Schedule, Retention & GitHub Repo Settings
  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_settings',
          payload: {
            auto_backup_enabled: settings.auto_backup_enabled,
            backup_time_gmt6: settings.backup_time_gmt6,
            retention_days: settings.retention_days,
            include_logs_tables: settings.include_logs_tables,
            github_repo: settings.github_repo,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save settings.');

      showNotice('ok', data.message || 'Backup settings saved!');
      await loadBackupCenter();
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  // Confirmed Download Executor (DB Snapshot or GitHub Site .ZIP)
  const handleConfirmDownload = async () => {
    if (!downloadConfirm) return;
    setDownloadConfirm((prev) => (prev ? { ...prev, busy: true, error: '' } : null));

    try {
      const url =
        downloadConfirm.kind === 'db' && downloadConfirm.backup
          ? `/api/admin/backup?downloadId=${encodeURIComponent(downloadConfirm.backup.id)}`
          : '/api/admin/backup?siteBackup=1';

      const res = await fetch(url, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Download failed.');
      }

      let fileName =
        downloadConfirm.kind === 'db' && downloadConfirm.backup
          ? downloadConfirm.backup.backup_name
          : 'Site_Source_Code_Backup.zip';

      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/i);
      if (match?.[1]) fileName = match[1];

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);

      setDownloadConfirm(null);
      showNotice('ok', `Downloaded ${fileName} successfully!`);
    } catch (err: any) {
      setDownloadConfirm((prev) =>
        prev ? { ...prev, busy: false, error: err?.message || 'Download failed.' } : null
      );
    }
  };

  // Open Master Password Modal (Restore / Delete)
  const openProtectedModal = (
    mode: 'restore_cloud' | 'restore_upload' | 'delete_single' | 'delete_all',
    targetBackup?: BackupRecord | null
  ) => {
    setMasterPwd('');
    setConfirmWord('');
    setModalErr('');
    setRestoreReport(null);
    setAuthModal({ mode, targetBackup: targetBackup || null });
  };

  const handleExecuteProtectedAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authModal) return;
    setModalErr('');

    if (!masterPwd.trim()) {
      setModalErr('Common Master Password is required.');
      return;
    }

    if (
      (authModal.mode === 'restore_cloud' || authModal.mode === 'restore_upload') &&
      confirmWord.trim().toUpperCase() !== 'RESTORE'
    ) {
      setModalErr('Please type RESTORE in uppercase to confirm.');
      return;
    }

    if (authModal.mode === 'delete_all' && confirmWord.trim().toUpperCase() !== 'DELETE ALL') {
      setModalErr('Please type DELETE ALL in uppercase to confirm.');
      return;
    }

    setModalBusy(true);
    try {
      let bodyPayload: Record<string, any> = {};

      if (authModal.mode === 'restore_cloud' && authModal.targetBackup) {
        bodyPayload = {
          action: 'restore_backup',
          masterPassword: masterPwd,
          payload: { backup_id: authModal.targetBackup.id, confirm_text: 'RESTORE' },
        };
      } else if (authModal.mode === 'restore_upload') {
        if (!uploadedFile) throw new Error('Please select a backup file first.');
        const base64 = await readFileAsBase64(uploadedFile);
        bodyPayload = {
          action: 'restore_backup',
          masterPassword: masterPwd,
          payload: { uploaded_base64: base64, confirm_text: 'RESTORE' },
        };
      } else if (authModal.mode === 'delete_single' && authModal.targetBackup) {
        bodyPayload = {
          action: 'delete_backup',
          masterPassword: masterPwd,
          payload: { backup_id: authModal.targetBackup.id },
        };
      } else if (authModal.mode === 'delete_all') {
        bodyPayload = {
          action: 'delete_all_backups',
          masterPassword: masterPwd,
          payload: { confirm_text: 'DELETE ALL' },
        };
      }

      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(bodyPayload),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Operation failed.');

      if (authModal.mode === 'restore_cloud' || authModal.mode === 'restore_upload') {
        setRestoreReport({
          restoredTables: Number(data.restoredTables) || 0,
          restoredRows: Number(data.restoredRows) || 0,
          errors: Array.isArray(data.errors) ? data.errors : [],
          message: data.message || 'Database restored successfully!',
        });
        setUploadedFile(null);
        if (uploadInputRef.current) uploadInputRef.current.value = '';
        await loadBackupCenter();
      } else {
        setAuthModal(null);
        showNotice('ok', data.message || 'Action completed successfully.');
        await loadBackupCenter();
      }
    } catch (err: any) {
      setModalErr(err?.message || 'Operation failed.');
    } finally {
      setModalBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-6">
      {/* Compact Sporty Top Header + Inline KPI Strip (Fits cleanly on one screen) */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-emerald-900/50 px-3.5 md:px-5 py-2.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <Archive size={18} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-black tracking-tight leading-tight truncate">
                Backup &amp; Restore Center
              </h1>
              <p className="text-[10.5px] text-emerald-200/85 font-semibold truncate hidden sm:block">
                Cloud snapshots, 1-click restore &amp; full GitHub source archive
              </p>
            </div>
          </div>

          {/* Inline Compact KPI Pills */}
          {!loading && !accessDenied && (
            <div className="hidden xl:flex items-center gap-2 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                <Database size={12} className="text-indigo-300" />
                <span>{backups.length} Snapshots</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                <HardDrive size={12} className="text-emerald-300" />
                <span>{formatBytes(totalSizeBytes)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                <Clock size={12} className="text-sky-300" />
                <span>
                  Auto: {settings.auto_backup_enabled ? `${settings.backup_time_gmt6} GMT+6` : 'Off'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-200">
                <ShieldCheck size={12} />
                <span>
                  Latest: {latestBackup ? `${latestBackup.total_rows.toLocaleString()} rows` : 'None'}
                </span>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/database-management/force-delete"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/85 hover:bg-rose-600 text-white text-[11px] font-extrabold shadow-xs transition"
            >
              <ShieldAlert size={13} />
              <span className="hidden sm:inline">Force Delete</span>
            </Link>

            <button
              type="button"
              onClick={loadBackupCenter}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-extrabold transition disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1620px] mx-auto p-3 sm:p-4 space-y-3.5">
        {/* Toast Notice */}
        {notice && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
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
          <div className="bg-white border-2 border-dashed border-rose-300 rounded-3xl p-10 text-center space-y-2.5 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
              <Lock size={28} />
            </div>
            <h2 className="text-base font-black text-slate-900">Super Admin Access Required</h2>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Only Super Admin / Admin accounts can manage database backups, restore points, and
              source code exports.
            </p>
          </div>
        ) : loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="animate-spin text-emerald-600" size={18} />
            <span>Loading Backup Center...</span>
          </div>
        ) : (
          <>
            {/* Mobile / Tablet Compact KPI Strip (Hidden on XL where it's in Header) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 xl:hidden text-xs">
              <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[9.5px] font-black uppercase text-slate-400 block">
                    Snapshots
                  </span>
                  <span className="font-black text-slate-900">{backups.length}</span>
                </div>
                <Database size={16} className="text-indigo-500" />
              </div>
              <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[9.5px] font-black uppercase text-slate-400 block">
                    Storage
                  </span>
                  <span className="font-black text-emerald-700">{formatBytes(totalSizeBytes)}</span>
                </div>
                <HardDrive size={16} className="text-emerald-500" />
              </div>
              <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[9.5px] font-black uppercase text-slate-400 block">
                    Auto Daily
                  </span>
                  <span className="font-black text-sky-700">
                    {settings.auto_backup_enabled ? settings.backup_time_gmt6 : 'Paused'}
                  </span>
                </div>
                <Clock size={16} className="text-sky-500" />
              </div>
              <div className="bg-slate-900 text-white px-3 py-2 rounded-xl flex items-center justify-between">
                <div className="min-w-0">
                  <span className="text-[9.5px] font-black uppercase text-indigo-300 block">
                    Latest
                  </span>
                  <span className="font-black text-emerald-300 truncate block">
                    {latestBackup ? `${latestBackup.total_rows.toLocaleString()} rows` : 'None'}
                  </span>
                </div>
                <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
              </div>
            </div>

            {/* Compact 2-Tab Switcher */}
            <div className="bg-white border border-slate-200 rounded-xl p-1.5 shadow-2xs flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('database')}
                className={`flex-1 min-w-[200px] flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer ${
                  activeTab === 'database'
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Database size={15} />
                <span>1. Database Backup &amp; 1-Click Restore ({backups.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('site')}
                className={`flex-1 min-w-[200px] flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer ${
                  activeTab === 'site'
                    ? 'bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-900 text-white shadow-sm'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Code2 size={15} />
                <span>2. Full Site Source Code (.ZIP) &amp; GCP Auto-Cron</span>
              </button>
            </div>

            {/* ================================================================= */}
            {/* TAB 1: DATABASE BACKUP, SCHEDULE SETTINGS & 1-CLICK RESTORE       */}
            {/* ================================================================= */}
            {activeTab === 'database' && (
              <div className="space-y-3.5">
                {/* Compact 3-Card Row */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
                  {/* Card 1: Instant Snapshot */}
                  <div className="lg:col-span-4 bg-white rounded-2xl border-2 border-emerald-200 shadow-2xs p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <FileArchive size={16} />
                          </div>
                          <div>
                            <h2 className="text-xs sm:text-sm font-black text-slate-900 leading-tight">
                              Create Instant Snapshot
                            </h2>
                            <p className="text-[10px] font-semibold text-slate-500">
                              46 core tables + site settings (.json.gz)
                            </p>
                          </div>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={backupNotes}
                        onChange={(e) => setBackupNotes(e.target.value)}
                        placeholder="Optional note (e.g. Before monthly target upload)"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                      />

                      <label className="flex items-center gap-2 text-[11px] font-bold text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={manualIncludeLogs}
                          onChange={(e) => setManualIncludeLogs(e.target.checked)}
                          className="w-3.5 h-3.5 accent-emerald-600 rounded"
                        />
                        <span>Include heavy audit &amp; GDT live logs</span>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={handleOpenBackupConfirm}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Archive size={15} />
                      <span>Backup Database Now</span>
                    </button>
                  </div>

                  {/* Card 2: Auto-Backup Schedule & Retention */}
                  <form
                    onSubmit={handleSaveSettings}
                    className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-2xs p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center justify-center shrink-0">
                            <Settings size={16} />
                          </div>
                          <div>
                            <h2 className="text-xs sm:text-sm font-black text-slate-900 leading-tight">
                              Daily Schedule &amp; Retention
                            </h2>
                            <p className="text-[10px] font-semibold text-slate-500">
                              Last auto: {formatGmt6DateTime(settings.last_auto_backup_at)}
                            </p>
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settings.auto_backup_enabled}
                            onChange={(e) =>
                              setSettings((s) => ({ ...s, auto_backup_enabled: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 accent-indigo-600 rounded"
                          />
                          <span className="text-[10px] font-black text-indigo-800">
                            {settings.auto_backup_enabled ? 'ON' : 'OFF'}
                          </span>
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[9.5px] font-extrabold uppercase text-slate-500 mb-0.5">
                            Time (GMT+6)
                          </label>
                          <input
                            type="time"
                            value={settings.backup_time_gmt6}
                            onChange={(e) =>
                              setSettings((s) => ({ ...s, backup_time_gmt6: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-black text-slate-900 outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[9.5px] font-extrabold uppercase text-slate-500 mb-0.5">
                            Keep Last (Days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={settings.retention_days}
                            onChange={(e) =>
                              setSettings((s) => ({
                                ...s,
                                retention_days: Math.max(
                                  1,
                                  Math.min(365, parseInt(e.target.value || '14', 10) || 14)
                                ),
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-black text-slate-900 outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
                    >
                      {savingSettings ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save size={14} />
                          <span>Save Schedule Settings</span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Card 3: Upload Downloaded Backup & Restore */}
                  <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-2xs p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                          <UploadCloud size={16} />
                        </div>
                        <div>
                          <h2 className="text-xs sm:text-sm font-black text-slate-900 leading-tight">
                            Restore From Local File
                          </h2>
                          <p className="text-[10px] font-semibold text-slate-500">
                            Upload any downloaded .json.gz or .json snapshot
                          </p>
                        </div>
                      </div>

                      <div className="px-3 py-2 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/40 flex items-center justify-between gap-2">
                        <input
                          ref={uploadInputRef}
                          type="file"
                          accept=".gz,.json,application/gzip,application/json"
                          onChange={(e) => setUploadedFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                        <span className="text-[11px] font-bold text-slate-600 truncate">
                          {uploadedFile
                            ? `${uploadedFile.name} (${formatBytes(uploadedFile.size)})`
                            : 'Select .json.gz file...'}
                        </span>
                        <button
                          type="button"
                          onClick={() => uploadInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[11px] font-extrabold shrink-0 cursor-pointer"
                        >
                          Browse
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!uploadedFile}
                      onClick={() => openProtectedModal('restore_upload', null)}
                      className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-40 cursor-pointer"
                    >
                      <RotateCcw size={14} />
                      <span>Upload &amp; Restore Database</span>
                    </button>
                  </div>
                </div>

                {/* Compact Scrollable Cloud Backups Table (Fits cleanly in one viewport) */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xs sm:text-sm font-black text-slate-900">
                        Cloud Backups ({filteredBackups.length})
                      </h2>
                      <span className="hidden sm:inline text-[10.5px] font-semibold text-slate-500">
                        • Private Bucket • Pre-restore safety snapshot runs automatically
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={typeFilter}
                        onChange={(e) => setTypeFilter(e.target.value as any)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-800 outline-none focus:border-indigo-500"
                      >
                        <option value="all">All Types</option>
                        <option value="manual">Manual</option>
                        <option value="auto">Auto Daily</option>
                        <option value="pre_restore">Pre-Restore</option>
                      </select>

                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search backup, note..."
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-900 outline-none focus:border-indigo-500 sm:w-48"
                      />

                      <button
                        type="button"
                        disabled={backups.length === 0}
                        onClick={() => openProtectedModal('delete_all', null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-extrabold transition disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 size={13} />
                        <span>Delete All</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-auto max-h-[46vh] custom-scrollbar">
                    <table className="w-full text-left border-collapse min-w-[880px] text-xs">
                      <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600 sticky top-0 z-10">
                        <tr>
                          <th className="px-3.5 py-2.5">Date &amp; Time (GMT+6)</th>
                          <th className="px-3.5 py-2.5">Backup File &amp; Note</th>
                          <th className="px-3.5 py-2.5 text-center">Type</th>
                          <th className="px-3.5 py-2.5 text-right">Tables &amp; Rows</th>
                          <th className="px-3.5 py-2.5 text-right">Size</th>
                          <th className="px-3.5 py-2.5">Created By</th>
                          <th className="px-3.5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredBackups.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-4 py-10 text-center text-slate-400 font-bold"
                            >
                              No backups found. Click &ldquo;Backup Database Now&rdquo; above to
                              create your first snapshot.
                            </td>
                          </tr>
                        ) : (
                          filteredBackups.map((b) => (
                            <tr key={b.id} className="hover:bg-slate-50/90 transition-colors">
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <p className="font-extrabold text-slate-900">
                                  {formatGmt6DateTime(b.created_at)}
                                </p>
                              </td>

                              <td className="px-3.5 py-2.5 max-w-[280px]">
                                <p className="font-mono font-bold text-slate-900 truncate">
                                  {b.backup_name}
                                </p>
                                {b.notes && (
                                  <p className="text-[10.5px] font-semibold text-slate-500 truncate">
                                    {b.notes}
                                  </p>
                                )}
                              </td>

                              <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                                <span
                                  className={`inline-block text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full border ${getBackupTypeBadge(
                                    b.backup_type
                                  )}`}
                                >
                                  {b.backup_type.replace('_', ' ')}
                                </span>
                              </td>

                              <td className="px-3.5 py-2.5 text-right whitespace-nowrap tabular-nums">
                                <span className="font-black text-slate-900">
                                  {Number(b.total_rows || 0).toLocaleString()}
                                </span>
                                <span className="text-[10px] font-semibold text-slate-500 ml-1">
                                  ({b.table_count}t)
                                </span>
                              </td>

                              <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono font-bold text-indigo-700">
                                {formatBytes(b.file_size_bytes)}
                              </td>

                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <p className="font-bold text-slate-800">
                                  {b.created_by_name || 'System'}
                                </p>
                              </td>

                              <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setInspectBackup(b)}
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                                    title="Inspect Tables"
                                  >
                                    <Eye size={13} />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDownloadConfirm({ kind: 'db', backup: b, busy: false })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold transition cursor-pointer"
                                    title="Download .json.gz"
                                  >
                                    <Download size={12} />
                                    <span>Download</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openProtectedModal('restore_cloud', b)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold shadow-2xs transition cursor-pointer"
                                    title="1-Click Restore"
                                  >
                                    <RotateCcw size={12} />
                                    <span>Restore</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openProtectedModal('delete_single', b)}
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                                    title="Delete Backup"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ================================================================= */}
            {/* TAB 2: FULL SITE SOURCE CODE (.ZIP) & GCP VM CRON SETUP           */}
            {/* ================================================================= */}
            {activeTab === 'site' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                        GitHub Source Export
                      </span>
                      <h2 className="text-base font-black mt-0.5">
                        1-Click Full Site Source Code (.ZIP)
                      </h2>
                      <p className="text-[11px] text-slate-300">
                        Downloads your complete Next.js App Router codebase directly from GitHub
                      </p>
                    </div>
                    <Code2 size={24} className="text-cyan-300 shrink-0" />
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] font-black uppercase text-slate-500 block">
                          Active GitHub Repository
                        </span>
                        <p className="font-mono font-black text-slate-900 text-sm mt-0.5 truncate">
                          {activeRepoDisplay}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] font-black uppercase text-slate-500 block">
                          Private Repo Token (GITHUB_BACKUP_TOKEN)
                        </span>
                        <p
                          className={`font-black text-sm mt-0.5 flex items-center gap-1.5 ${
                            ghEnv.has_token ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {ghEnv.has_token ? (
                            <>
                              <CheckCircle2 size={15} /> Configured on Server
                            </>
                          ) : (
                            <>
                              <AlertTriangle size={15} /> Not Set (Public Repo Only)
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleSaveSettings} className="space-y-2">
                      <label className="block text-[10.5px] font-black uppercase text-slate-600">
                        GitHub Repository Slug (owner/repo)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={settings.github_repo}
                          onChange={(e) =>
                            setSettings((s) => ({ ...s, github_repo: e.target.value }))
                          }
                          placeholder="e.g. jotigolder/distribution-system"
                          className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                        />
                        <button
                          type="submit"
                          disabled={savingSettings}
                          className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-black text-xs shadow-xs transition disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {savingSettings ? 'Saving...' : 'Save Repo'}
                        </button>
                      </div>
                    </form>

                    <button
                      type="button"
                      onClick={() => setDownloadConfirm({ kind: 'site', busy: false })}
                      className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 hover:brightness-110 text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Download size={16} />
                      <span>Download Full Site Source Code (.ZIP)</span>
                    </button>
                  </div>
                </div>

                {/* Right Column: Professional Google Cloud VM Cron Setup */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5 text-xs">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
                    <ShieldCheck size={16} className="text-emerald-600" />
                    <span>Google Cloud Server Auto-Backup (Recommended)</span>
                  </h3>

                  <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1.5">
                    <p className="font-black text-emerald-950">
                      1. 24/7 GCP Linux Crontab (Zero Delay)
                    </p>
                    <p className="text-slate-700 leading-relaxed">
                      Run <code className="font-mono font-bold">crontab -e</code> on your Google
                      Cloud CUBOID/Playwright VM and add this single line (triggers daily at 02:05
                      AM GMT+6):
                    </p>
                    <code className="block p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[10.5px] break-all">
                      5 20 * * * curl -fsS -H &quot;Authorization: Bearer YOUR_CRON_SECRET&quot;
                      &quot;https://YOUR_DOMAIN/api/admin/backup/cron&quot; &gt;&gt;
                      /var/log/dp_backup.log 2&gt;&amp;1
                    </code>
                  </div>

                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1">
                    <p className="font-black text-indigo-950">
                      2. Required Server Environment Variables
                    </p>
                    <p className="text-slate-700 leading-relaxed">
                      Set <code className="font-mono font-bold text-indigo-800">CRON_SECRET</code>,{' '}
                      <code className="font-mono font-bold text-indigo-800">GITHUB_REPO</code>, and
                      for private repos{' '}
                      <code className="font-mono font-bold text-indigo-800">
                        GITHUB_BACKUP_TOKEN
                      </code>{' '}
                      in Vercel &amp; <code className="font-mono">.env.local</code>.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* BACKUP CONFIRM + LIVE PROGRESS BAR + ANIMATED SUCCESS POPUP       */}
      {/* ================================================================= */}
      {backupModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => backupModal.phase !== 'running' && setBackupModal(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* PHASE 1: CONFIRMATION POPUP */}
            {backupModal.phase === 'confirm' && (
              <div>
                <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Archive size={20} />
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-emerald-100">
                        Confirm Action
                      </p>
                      <h3 className="text-base font-black">Start Full Database Backup?</h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBackupModal(null)}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="p-5 space-y-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-bold">Scope:</span>
                      <span className="font-black text-slate-900">
                        {manualIncludeLogs ? '52 Tables (Core + Logs)' : '46 Core Tables'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-bold">Compression:</span>
                      <span className="font-mono font-bold text-indigo-700">Gzip (.json.gz)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-bold">Destination:</span>
                      <span className="font-bold text-emerald-700">Private Cloud Bucket</span>
                    </div>
                    <div className="flex justify-between gap-3 pt-1.5 border-t border-slate-200">
                      <span className="text-slate-500 font-bold shrink-0">Note:</span>
                      <span className="font-semibold text-slate-800 truncate">
                        {backupNotes.trim() || 'Manual full database backup'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 text-center">
                    Live operations will continue without interruption during the backup.
                  </p>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBackupModal(null)}
                    className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRunBackup}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md cursor-pointer"
                  >
                    ✓ Confirm &amp; Backup
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 2: INTERACTIVE LIVE PROGRESS BAR */}
            {backupModal.phase === 'running' && (
              <div className="p-6 space-y-5 text-center">
                <div className="relative w-18 h-18 mx-auto flex items-center justify-center">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-25" />
                  <div className="relative w-16 h-16 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg">
                    <Loader2 size={30} className="animate-spin" />
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-black text-slate-900">Creating Cloud Snapshot...</h3>
                  <p className="text-xs font-semibold text-slate-500 mt-1">
                    {backupModal.statusText}
                  </p>
                </div>

                <div className="space-y-2 text-left">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="text-slate-600 uppercase tracking-wider text-[10px]">
                      Progress
                    </span>
                    <span className="text-emerald-700 font-mono text-sm tabular-nums">
                      {backupModal.progress}%
                    </span>
                  </div>
                  <div className="w-full h-3.5 rounded-full bg-slate-200 overflow-hidden shadow-inner p-0.5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-emerald-500 to-teal-400 transition-all duration-300"
                      style={{ width: `${backupModal.progress}%` }}
                    />
                  </div>
                </div>

                <p className="text-[11px] font-semibold text-slate-400">
                  Please keep this window open until compression finishes.
                </p>
              </div>
            )}

            {/* PHASE 3: ANIMATED SUCCESS SUMMARY POPUP */}
            {backupModal.phase === 'success' && (
              <div>
                <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 via-teal-50/40 to-white text-center space-y-3">
                  <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                    <span className="animate-ping absolute inline-flex h-16 w-16 rounded-full bg-emerald-400 opacity-30" />
                    <div className="relative w-18 h-18 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50">
                      <div className="w-14 h-14 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg">
                        <CheckCircle2 size={34} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <Sparkles size={11} /> Snapshot Verified (100%)
                    </span>
                    <h3 className="text-xl font-black text-slate-900 mt-1.5">
                      Backup Completed Successfully!
                    </h3>
                  </div>

                  {backupModal.resultBackup && (
                    <div className="space-y-2.5 pt-1 text-left">
                      <div className="px-3 py-2 rounded-xl bg-slate-900 text-emerald-300 font-mono text-[11px] font-bold text-center truncate">
                        {backupModal.resultBackup.backup_name}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2.5 rounded-xl bg-white border border-indigo-200 shadow-2xs">
                          <span className="block text-[9px] font-black uppercase text-indigo-600">
                            Tables
                          </span>
                          <span className="text-base font-black text-slate-900 tabular-nums">
                            {backupModal.resultBackup.table_count}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-emerald-200 shadow-2xs">
                          <span className="block text-[9px] font-black uppercase text-emerald-700">
                            Total Rows
                          </span>
                          <span className="text-base font-black text-emerald-800 tabular-nums">
                            {backupModal.resultBackup.total_rows.toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-sky-200 shadow-2xs">
                          <span className="block text-[9px] font-black uppercase text-sky-700">
                            File Size
                          </span>
                          <span className="text-sm font-black text-sky-900 tabular-nums">
                            {formatBytes(backupModal.resultBackup.file_size_bytes)}
                          </span>
                        </div>
                      </div>

                      <p className="text-[11px] font-semibold text-slate-500 text-center">
                        Saved at {formatGmt6DateTime(backupModal.resultBackup.created_at)}
                        {backupModal.prunedCount ? ` • ${backupModal.prunedCount} expired pruned` : ''}
                      </p>
                    </div>
                  )}
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2.5">
                  {backupModal.resultBackup && (
                    <button
                      type="button"
                      onClick={() => {
                        const saved = backupModal.resultBackup;
                        setBackupModal(null);
                        if (saved) {
                          setDownloadConfirm({ kind: 'db', backup: saved, busy: false });
                        }
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download size={14} />
                      <span>Download Copy</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBackupModal(null)}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md cursor-pointer"
                  >
                    OK, Done
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 4: ERROR */}
            {backupModal.phase === 'error' && (
              <div className="p-6 text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
                  <XCircle size={34} />
                </div>
                <h3 className="text-lg font-black text-slate-900">Backup Failed</h3>
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 p-3 rounded-xl">
                  {backupModal.errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => setBackupModal(null)}
                  className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-black text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DOWNLOAD CONFIRMATION POPUP (DB .JSON.GZ OR GITHUB SITE .ZIP)     */}
      {/* ================================================================= */}
      {downloadConfirm && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !downloadConfirm.busy && setDownloadConfirm(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-indigo-900 to-blue-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Download size={19} className="text-cyan-300" />
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-cyan-200">
                    Confirm Download
                  </p>
                  <h3 className="text-base font-black">
                    {downloadConfirm.kind === 'db'
                      ? 'Download Database Snapshot'
                      : 'Download Full Site Source (.ZIP)'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={downloadConfirm.busy}
                onClick={() => setDownloadConfirm(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {downloadConfirm.kind === 'db' && downloadConfirm.backup ? (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-mono font-black text-slate-900 break-all">
                    {downloadConfirm.backup.backup_name}
                  </p>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200">
                    <span className="text-slate-500 font-bold">Rows &amp; Tables:</span>
                    <span className="font-black text-slate-900">
                      {downloadConfirm.backup.total_rows.toLocaleString()} rows (
                      {downloadConfirm.backup.table_count} tables)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-bold">Compressed Size:</span>
                    <span className="font-mono font-black text-indigo-700">
                      {formatBytes(downloadConfirm.backup.file_size_bytes)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-black text-slate-900">Repository: {activeRepoDisplay}</p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    This will package and download the latest branch source code directly from
                    GitHub as a <code className="font-mono font-bold">.zip</code> file.
                  </p>
                </div>
              )}

              {downloadConfirm.error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  ⚠️ {downloadConfirm.error}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2.5">
              <button
                type="button"
                disabled={downloadConfirm.busy}
                onClick={() => setDownloadConfirm(null)}
                className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={downloadConfirm.busy}
                onClick={handleConfirmDownload}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {downloadConfirm.busy ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Downloading...</span>
                  </>
                ) : (
                  <>
                    <Download size={14} />
                    <span>Confirm Download</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* INSPECT TABLE BREAKDOWN MODAL                                     */}
      {/* ================================================================= */}
      {inspectBackup && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setInspectBackup(null)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[82vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  Snapshot Contents ({inspectBackup.table_count} Tables)
                </p>
                <h3 className="text-xs font-mono font-black truncate mt-0.5">
                  {inspectBackup.backup_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectBackup(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto custom-scrollbar space-y-1.5 text-xs">
              {Object.entries(inspectBackup.tables_summary || {})
                .sort(([, a], [, b]) => Number(b) - Number(a))
                .map(([tbl, count]) => (
                  <div
                    key={tbl}
                    className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80"
                  >
                    <span className="font-mono font-bold text-slate-800">{tbl}</span>
                    <span
                      className={`font-mono font-black tabular-nums ${
                        Number(count) > 0 ? 'text-indigo-700' : 'text-slate-400'
                      }`}
                    >
                      {Number(count).toLocaleString()} rows
                    </span>
                  </div>
                ))}
            </div>

            <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setInspectBackup(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MASTER PASSWORD PROTECTED MODAL (RESTORE / DELETE / DELETE ALL)   */}
      {/* ================================================================= */}
      {authModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !modalBusy && setAuthModal(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            {restoreReport ? (
              <div className="flex flex-col">
                <div className="p-6 bg-gradient-to-b from-emerald-50 to-white text-center space-y-2">
                  <div className="w-16 h-16 rounded-full bg-emerald-600 text-white mx-auto flex items-center justify-center shadow-lg ring-8 ring-emerald-100">
                    <CheckCircle2 size={34} />
                  </div>
                  <h3 className="text-xl font-black text-slate-900 pt-2">
                    Database Restore Complete!
                  </h3>
                  <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                    {restoreReport.message}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-white border border-emerald-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">
                        Tables Restored
                      </span>
                      <span className="text-lg font-black text-emerald-700">
                        {restoreReport.restoredTables}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-indigo-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">
                        Rows Restored
                      </span>
                      <span className="text-lg font-black text-indigo-700">
                        {restoreReport.restoredRows.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {restoreReport.errors.length > 0 && (
                  <div className="px-6 pb-4">
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 max-h-32 overflow-y-auto space-y-1">
                      <p className="font-black">Warnings ({restoreReport.errors.length}):</p>
                      {restoreReport.errors.map((errStr, idx) => (
                        <p key={idx} className="font-mono">
                          • {errStr}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-4 bg-slate-50 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModal(null);
                      setRestoreReport(null);
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleExecuteProtectedAction} className="flex flex-col">
                <div
                  className={`p-4 text-white flex items-center justify-between ${
                    authModal.mode === 'delete_single' || authModal.mode === 'delete_all'
                      ? 'bg-gradient-to-r from-rose-700 to-red-700'
                      : 'bg-gradient-to-r from-indigo-900 to-slate-900'
                  }`}
                >
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest opacity-80">
                      Common Master Password Required
                    </p>
                    <h3 className="text-base font-black mt-0.5">
                      {authModal.mode === 'restore_cloud' && 'Confirm Cloud Database Restore'}
                      {authModal.mode === 'restore_upload' && 'Confirm Local File Restore'}
                      {authModal.mode === 'delete_single' && 'Delete Backup Permanently'}
                      {authModal.mode === 'delete_all' && 'Delete ALL Cloud Backups'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() => setAuthModal(null)}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="p-5 space-y-3.5 text-xs">
                  {(authModal.mode === 'restore_cloud' || authModal.mode === 'restore_upload') && (
                    <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 space-y-1">
                      <p className="font-black">
                        Source:{' '}
                        <span className="font-mono break-all">
                          {authModal.mode === 'restore_cloud'
                            ? authModal.targetBackup?.backup_name
                            : uploadedFile?.name}
                        </span>
                      </p>
                      <p className="text-[11px] font-semibold text-indigo-800">
                        A <strong>Pre-Restore Safety Backup</strong> will automatically be saved
                        before restoring data.
                      </p>
                    </div>
                  )}

                  {authModal.mode === 'delete_single' && authModal.targetBackup && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
                      Permanently delete{' '}
                      <strong className="font-mono break-all">
                        {authModal.targetBackup.backup_name}
                      </strong>
                      ?
                    </div>
                  )}

                  {authModal.mode === 'delete_all' && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 font-semibold">
                      This will permanently remove all <strong>{backups.length}</strong> backup
                      files from Supabase Storage and clear the backup registry.
                    </div>
                  )}

                  {modalErr && (
                    <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold">
                      ⚠️ {modalErr}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-black uppercase text-slate-600 mb-1">
                      Common Master Password *
                    </label>
                    <input
                      type="password"
                      autoFocus
                      required
                      value={masterPwd}
                      onChange={(e) => {
                        setMasterPwd(e.target.value);
                        setModalErr('');
                      }}
                      placeholder="Enter Common Master Password"
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-500 text-sm font-black text-slate-900 outline-none"
                    />
                  </div>

                  {(authModal.mode === 'restore_cloud' ||
                    authModal.mode === 'restore_upload' ||
                    authModal.mode === 'delete_all') && (
                    <div>
                      <label className="block text-[11px] font-black uppercase text-slate-600 mb-1">
                        Type{' '}
                        <span className="font-mono text-rose-600">
                          {authModal.mode === 'delete_all' ? 'DELETE ALL' : 'RESTORE'}
                        </span>{' '}
                        to Confirm *
                      </label>
                      <input
                        type="text"
                        required
                        value={confirmWord}
                        onChange={(e) => {
                          setConfirmWord(e.target.value);
                          setModalErr('');
                        }}
                        placeholder={authModal.mode === 'delete_all' ? 'DELETE ALL' : 'RESTORE'}
                        className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-500 text-sm font-black font-mono uppercase tracking-widest text-slate-900 outline-none"
                      />
                    </div>
                  )}
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2.5">
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() => setAuthModal(null)}
                    className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={modalBusy}
                    className={`flex-1 py-2.5 rounded-xl text-white font-black text-xs shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                      authModal.mode === 'delete_single' || authModal.mode === 'delete_all'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    {modalBusy ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Processing...</span>
                      </>
                    ) : (
                      <span>
                        {authModal.mode === 'restore_cloud' || authModal.mode === 'restore_upload'
                          ? 'Start Restore'
                          : 'Confirm Delete'}
                      </span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}