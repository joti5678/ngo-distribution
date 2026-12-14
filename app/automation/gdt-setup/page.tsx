'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import RemoteFolderBrowserModal from './components/RemoteFolderBrowserModal';
import CloudArchivePanel from './components/CloudArchivePanel';
import {
  Cloud,
  Eye,
  EyeOff,
  FolderOpen,
  FolderSearch,
  KeyRound,
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface SiteItem {
  id: string;
  site_name: string;
  site_code: string;
  base_url: string;
  default_login_manifest: string;
  sort_order: number;
  is_active: boolean;
  has_email: boolean;
  masked_email: string;
  plain_email_for_edit: string;
  has_password: boolean;
  last_catalog_synced_at: string | null;
  report_count: number;
  manifest_count: number;
}

interface CampItem {
  id: string;
  camp_name: string;
  match_keywords: string[];
  is_active: boolean;
  sort_order: number;
}

interface WorkerPcItem {
  worker_id: string;
  worker_name: string;
  hostname: string | null;
  platform: string | null;
  status: 'online' | 'busy' | 'paused' | 'offline';
  current_job_id: string | null;
  app_version: string;
  engine_version: string;
  keep_awake: boolean;
  auto_start: boolean;
  browser_ready: boolean;
  browser_mode: string;
  is_paused: boolean;
  pdf_base_dir: string | null;
  last_heartbeat: string | null;
}

interface WorkerCommandItem {
  id: string;
  worker_id: string;
  command: string;
  payload: any;
  status: 'pending' | 'running' | 'done' | 'error';
  result_message: string | null;
  issued_by: string | null;
  created_at: string;
  executed_at: string | null;
}

interface ReleaseInfoItem {
  latest_engine_version: string;
  engine_bundle_path: string | null;
  engine_notes: string | null;
  latest_app_version: string;
  app_installer_url: string | null;
  updated_at: string | null;
}

interface JobLog {
  time: string;
  message: string;
}

interface ConfirmActionState {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'warn';
  requireTypedWord?: string;
  action: string;
  payload: any;
}

function formatDhakaDateTime(iso: string | null): string {
  if (!iso) return 'Never';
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

function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

const COMMAND_LABELS: Record<string, string> = {
  pause_worker: 'Pause Service',
  resume_worker: 'Resume Service',
  restart_worker: 'Restart Service',
  update_engine: 'Push Engine Update',
  set_keep_awake: 'Toggle Keep-Awake',
  lock_pc: 'Lock PC Screen',
  sleep_pc: 'Sleep PC',
  restart_pc: 'Restart PC',
  shutdown_pc: 'Shutdown PC',
  list_directory: 'Browse PC Folder',
  create_directory: 'Create PC Folder',
  set_pdf_base_dir: 'Update PC Download Folder',
  remote_download_file: 'Download File from PC',
  remote_download_folder: 'Download Folder ZIP from PC',
};

export default function DpSetupPage() {
  const [masterPassword, setMasterPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'sites' | 'camps' | 'workers' | 'security' | 'cloud'
  >('sites');
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [onlineWorkerCount, setOnlineWorkerCount] = useState<number>(0);
  const [workers, setWorkers] = useState<WorkerPcItem[]>([]);
  const [recentCommands, setRecentCommands] = useState<WorkerCommandItem[]>([]);
  const [releaseInfo, setReleaseInfo] = useState<ReleaseInfoItem | null>(null);
  const [sendingCmdKey, setSendingCmdKey] = useState<string | null>(null);

  const [sites, setSites] = useState<SiteItem[]>([]);
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [pdfBaseDir, setPdfBaseDir] = useState('E:\\Distribution\\DP_Reports');
  const [cloudBackupEnabled, setCloudBackupEnabled] = useState<boolean>(true);
  const [savingCloudToggle, setSavingCloudToggle] = useState<boolean>(false);
  const [defaultTargetWorker, setDefaultTargetWorker] = useState<string>('AUTO');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Per-PC Dedicated Folder Drafts & Remote Browser Modal
  const [workerFolderDrafts, setWorkerFolderDrafts] = useState<Record<string, string>>({});
  const [savingWorkerFolderId, setSavingWorkerFolderId] = useState<string | null>(null);
  const [folderBrowserWorker, setFolderBrowserWorker] = useState<WorkerPcItem | null>(null);

  // Portal form state (URL obscured by default so IP never flashes accidentally)
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [siteName, setSiteName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [showUrlInForm, setShowUrlInForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [defaultManifest, setDefaultManifest] = useState('');

  // Camp form state
  const [editingCampId, setEditingCampId] = useState<string | null>(null);
  const [campName, setCampName] = useState('');
  const [keywordsText, setKeywordsText] = useState('');

  // Drag-and-drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Test login & Multi-PC target state
  const [testTargetWorker, setTestTargetWorker] = useState<string>('AUTO');
  const [showBrowser, setShowBrowser] = useState(true);
  const [recordVideo, setRecordVideo] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobStatus, setActiveJobStatus] = useState<string>('');
  const [activeJobClaimedBy, setActiveJobClaimedBy] = useState<string | null>(null);
  const [activeJobLogs, setActiveJobLogs] = useState<JobLog[]>([]);

  // Interactive confirmation modal
  const [confirmModal, setConfirmModal] = useState<ConfirmActionState | null>(null);
  const [modalTypedWord, setModalTypedWord] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  }, []);

  const syncWorkerFolderDrafts = (workerList: WorkerPcItem[], overwriteExisting = false) => {
    setWorkerFolderDrafts((prev) => {
      const next = { ...prev };
      for (const w of workerList) {
        if (overwriteExisting || next[w.worker_id] === undefined) {
          next[w.worker_id] = w.pdf_base_dir || '';
        }
      }
      return next;
    });
  };

  const callVault = async (action: string, payload?: any, customPass?: string) => {
    const res = await fetch('/api/gdt/vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        action,
        masterPassword: customPass ?? masterPassword,
        payload,
      }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  const reloadVault = async (passOverride?: string, overwriteFolderDrafts = false) => {
    const data = await callVault('unlock', {}, passOverride);
    const loadedWorkers: WorkerPcItem[] = data.workers || [];
    setSites(data.sites || []);
    setCamps(data.camps || []);
    setWorkers(loadedWorkers);
    syncWorkerFolderDrafts(loadedWorkers, overwriteFolderDrafts);
    setRecentCommands(data.recent_commands || []);
    setReleaseInfo(data.release_info || null);
    setPdfBaseDir(data.settings?.pdf_base_dir || 'E:\\Distribution\\DP_Reports');
    setCloudBackupEnabled(data.settings?.cloud_backup_enabled !== false);
    const savedDefaultWorker = data.settings?.default_target_worker || 'AUTO';
    setDefaultTargetWorker(savedDefaultWorker);
    setTestTargetWorker((prev) => (prev === 'AUTO' ? savedDefaultWorker : prev));
    if (data.worker?.status) setWorkerStatus(data.worker.status);
    setOnlineWorkerCount(data.worker?.online_count || 0);
  };

  const hasPendingCommands = recentCommands.some(
    (c) => c.status === 'pending' || c.status === 'running'
  );

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const url = activeJobId
          ? `/api/gdt/vault?jobId=${encodeURIComponent(activeJobId)}`
          : '/api/gdt/vault';
        const res = await fetch(url, { cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (data.worker?.status) setWorkerStatus(data.worker.status);
        if (typeof data.worker?.online_count === 'number') {
          setOnlineWorkerCount(data.worker.online_count);
        }
        if (Array.isArray(data.workers)) {
          setWorkers(data.workers);
          syncWorkerFolderDrafts(data.workers, false);
        }
        if (Array.isArray(data.recent_commands)) setRecentCommands(data.recent_commands);
        if (data.release_info !== undefined) setReleaseInfo(data.release_info);

        if (data.job) {
          setActiveJobStatus(data.job.status);
          setActiveJobClaimedBy(data.job.claimed_by_worker || null);
          setActiveJobLogs(Array.isArray(data.job.logs) ? data.job.logs : []);
          if (data.job.status === 'done' || data.job.status === 'error') {
            setActiveJobId(null);
            if (unlocked && masterPassword) {
              reloadVault().catch(() => {});
            }
          }
        }
      } catch {
        // Ignore transient network errors
      }
    };

    fetchStatus();
    const pollMs = activeJobId || hasPendingCommands ? 2500 : 8000;
    const timer = setInterval(fetchStatus, pollMs);
    return () => clearInterval(timer);
  }, [activeJobId, hasPendingCommands, unlocked, masterPassword]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setLoading(true);
    try {
      await reloadVault(masterPassword, true);
      setUnlocked(true);
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const openConfirmModal = (cfg: ConfirmActionState) => {
    setConfirmModal(cfg);
    setModalTypedWord('');
    setModalSubmitting(false);
  };

  const executeConfirmedAction = async () => {
    if (!confirmModal) return;
    setModalSubmitting(true);
    try {
      const res = await callVault(confirmModal.action, confirmModal.payload);
      await reloadVault();
      showNotice('ok', res.message || 'Action executed successfully.');
      setConfirmModal(null);
    } catch (err: any) {
      showNotice('err', err.message || 'Operation failed.');
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleToggleCloudBackup = async (nextEnabled: boolean) => {
    setSavingCloudToggle(true);
    try {
      await callVault('update_settings', { cloud_backup_enabled: nextEnabled });
      setCloudBackupEnabled(nextEnabled);
      showNotice(
        'ok',
        nextEnabled
          ? 'Cloud Auto-Backup enabled! Future PDF/Excel/Word reports will mirror to Cloud Server.'
          : 'Cloud Auto-Backup disabled — files will save only on the local office PC.'
      );
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not update Cloud Auto-Backup setting.');
    } finally {
      setSavingCloudToggle(false);
    }
  };

  const handleSaveWorkerFolder = async (workerId: string, folderPath: string) => {
    setSavingWorkerFolderId(workerId);
    try {
      const cleanPath = folderPath.trim();
      const res = await callVault('set_worker_folder', {
        worker_id: workerId,
        pdf_base_dir: cleanPath,
      });
      setWorkerFolderDrafts((prev) => ({ ...prev, [workerId]: cleanPath }));
      setWorkers((prev) =>
        prev.map((w) =>
          w.worker_id === workerId ? { ...w, pdf_base_dir: cleanPath || null } : w
        )
      );
      if (res.command) {
        setRecentCommands((prev) => [res.command, ...prev].slice(0, 25));
      }
      showNotice('ok', res.message || 'PC download folder updated.');
    } catch (err: any) {
      showNotice('err', err?.message || 'Could not update PC download folder.');
      throw err;
    } finally {
      setSavingWorkerFolderId(null);
    }
  };

  const handleQuickWorkerCommand = async (
    worker: WorkerPcItem,
    command: string,
    commandPayload?: Record<string, any>
  ) => {
    const key = `${worker.worker_id}:${command}`;
    setSendingCmdKey(key);
    try {
      const res = await callVault('send_worker_command', {
        worker_id: worker.worker_id,
        command,
        command_payload: commandPayload || {},
        issued_by: 'Web Admin',
      });
      if (res.command) {
        setRecentCommands((prev) => [res.command, ...prev].slice(0, 25));
      }
      showNotice('ok', res.message || `Command sent to ${worker.worker_name}.`);
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to send remote command.');
    } finally {
      setSendingCmdKey(null);
    }
  };

  const handlePowerCommandPrompt = (
    worker: WorkerPcItem,
    command: 'lock_pc' | 'sleep_pc' | 'restart_pc' | 'shutdown_pc'
  ) => {
    const cfgMap: Record<
      'lock_pc' | 'sleep_pc' | 'restart_pc' | 'shutdown_pc',
      { title: string; desc: string; label: string; tone: 'warn' | 'danger'; typed?: string }
    > = {
      lock_pc: {
        title: `Lock Screen on ${worker.worker_name}?`,
        desc: 'Immediately locks the Windows desktop screen. Background tasks will keep running while locked.',
        label: 'Lock Screen Now',
        tone: 'warn',
      },
      sleep_pc: {
        title: `Put ${worker.worker_name} to Sleep?`,
        desc: 'This PC will go offline until someone physically wakes it up. Background automation will stop.',
        label: 'Sleep PC Now',
        tone: 'danger',
        typed: 'SLEEP',
      },
      restart_pc: {
        title: `Restart ${worker.worker_name}?`,
        desc: 'Windows will restart in 5 seconds. Daily Helper will automatically reconnect after Windows signs back in.',
        label: 'Restart PC Now',
        tone: 'danger',
        typed: 'RESTART',
      },
      shutdown_pc: {
        title: `Shutdown ${worker.worker_name}?`,
        desc: 'Windows will shut down completely in 5 seconds. It cannot be powered back on remotely.',
        label: 'Shutdown PC Now',
        tone: 'danger',
        typed: 'SHUTDOWN',
      },
    };

    const meta = cfgMap[command];
    openConfirmModal({
      title: meta.title,
      description: meta.desc,
      confirmLabel: meta.label,
      tone: meta.tone,
      requireTypedWord: meta.typed,
      action: 'send_worker_command',
      payload: {
        worker_id: worker.worker_id,
        command,
        command_payload: {},
        issued_by: 'Web Admin',
      },
    });
  };

  const handleClearCommandHistory = async () => {
    try {
      const res = await callVault('clear_command_history', {});
      await reloadVault();
      showNotice('ok', res.message || 'Command history cleared.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Portal Form Handlers
  const resetSiteForm = () => {
    setEditingSiteId(null);
    setSiteName('');
    setBaseUrl('');
    setShowUrlInForm(false);
    setEmailInput('');
    setPasswordInput('');
    setDefaultManifest('');
  };

  const startEditSite = (site: SiteItem) => {
    setEditingSiteId(site.id);
    setSiteName(site.site_name);
    setBaseUrl(site.base_url);
    setShowUrlInForm(false);
    setEmailInput(site.plain_email_for_edit || '');
    setPasswordInput('');
    setDefaultManifest(site.default_login_manifest || '');
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await callVault('save_site', {
        id: editingSiteId,
        site_name: siteName,
        base_url: baseUrl,
        email: emailInput,
        password: passwordInput,
        default_login_manifest: defaultManifest,
      });
      await reloadVault();
      resetSiteForm();
      showNotice('ok', 'Portal details and encrypted credentials saved.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleSiteDrop = async (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) return;
    const updated = [...sites];
    const [moved] = updated.splice(dragIndex, 1);
    updated.splice(targetIdx, 0, moved);
    setSites(updated);
    setDragIndex(null);
    try {
      await callVault('reorder_sites', { orderedIds: updated.map((s) => s.id) });
      showNotice('ok', 'Portal sequence updated.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Camp Form Handlers
  const resetCampForm = () => {
    setEditingCampId(null);
    setCampName('');
    setKeywordsText('');
  };

  const startEditCamp = (camp: CampItem) => {
    setEditingCampId(camp.id);
    setCampName(camp.camp_name);
    setKeywordsText((camp.match_keywords || []).join(', '));
  };

  const handleSaveCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await callVault('save_camp', {
        id: editingCampId,
        camp_name: campName,
        keywords_text: keywordsText,
      });
      await reloadVault();
      resetCampForm();
      showNotice('ok', 'Camp and matching keywords saved.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleCampDrop = async (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) return;
    const updated = [...camps];
    const [moved] = updated.splice(dragIndex, 1);
    updated.splice(targetIdx, 0, moved);
    setCamps(updated);
    setDragIndex(null);
    try {
      await callVault('reorder_camps', { orderedIds: updated.map((c) => c.id) });
      showNotice('ok', 'Camp sequence updated.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Test Login Handler
  const handleTriggerTestLogin = async (siteId: string) => {
    if (workerStatus === 'offline') {
      showNotice(
        'err',
        'No online Daily Helper PC detected. Make sure Daily Helper is running on an office PC.'
      );
      return;
    }

    if (testTargetWorker !== 'AUTO') {
      const targetPc = workers.find((w) => w.worker_id === testTargetWorker);
      if (targetPc && (targetPc.status === 'offline' || targetPc.status === 'paused')) {
        showNotice(
          'err',
          `Selected PC "${targetPc.worker_name}" is currently ${targetPc.status.toUpperCase()}. Switch Target PC to Auto or resume it.`
        );
        return;
      }
    }

    try {
      setActiveJobLogs([]);
      setActiveJobStatus('pending');
      setActiveJobClaimedBy(null);
      const res = await callVault('trigger_job', {
        site_id: siteId,
        job_type: 'test_login',
        show_browser: showBrowser,
        record_video: recordVideo,
        target_worker_id: testTargetWorker,
      });
      setActiveJobId(res.job.id);
      showNotice('ok', 'Login test started. Watch the live worker log below.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Settings Handlers
  const handleSaveDefaultTargetWorker = async (nextWorkerId: string) => {
    setDefaultTargetWorker(nextWorkerId);
    setTestTargetWorker(nextWorkerId);
    try {
      await callVault('update_settings', { default_target_worker: nextWorkerId });
      showNotice(
        'ok',
        nextWorkerId === 'AUTO'
          ? 'Global default PC set to Auto (Any Free Online PC).'
          : 'Global default PC saved.'
      );
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleSaveFolderPath = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await callVault('update_settings', { pdf_base_dir: pdfBaseDir });
      showNotice('ok', 'Global fallback download folder updated.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const workerNameById = (workerId: string) =>
    workers.find((w) => w.worker_id === workerId)?.worker_name || workerId;

  const connectedCount = workers.filter((w) => w.status !== 'offline').length;

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
      : workerStatus === 'busy'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/40';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                DP Automation Setup &amp; Secure Vault
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Encrypted portal server details, per-PC folders, remote ZIP download &amp; Cloud
                Archive
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${workerStatus === 'busy' ? ' (Busy)' : ''}`
                : 'Workers: Offline'}
            </span>
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 transition"
            >
              Master Manifests &amp; Sync
            </Link>
            <Link
              href="/automation/gdt-v2"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-cyan-600 text-white hover:bg-cyan-500 transition"
            >
              GDT V2 Store
            </Link>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-sky-600 text-white hover:bg-sky-500 transition"
            >
              Daily Report Generator
            </Link>
            {unlocked && (
              <button
                type="button"
                onClick={() => {
                  setUnlocked(false);
                  setMasterPassword('');
                  resetSiteForm();
                }}
                className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25 transition cursor-pointer"
              >
                <Lock size={12} /> Lock Vault
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-3.5 sm:p-5 space-y-4">
        {notice && (
          <div
            className={`px-4 py-3 rounded-2xl text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Lock Screen (Common Master Password) */}
        {!unlocked ? (
          <div className="max-w-md mx-auto mt-12 bg-white border-2 border-slate-200 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                <KeyRound size={22} />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
                  Common Master Password
                </p>
                <h2 className="text-lg font-black text-slate-900 leading-tight">
                  Unlock Secure Vault
                </h2>
              </div>
            </div>
            <p className="text-xs text-slate-500 font-medium leading-relaxed">
              Enter your centralized <strong>Common Master Password</strong> (managed in Database
              Management) to configure DP portals, camps, per-PC download folders, remote PC
              controls, and Cloud Archive.
            </p>
            <form onSubmit={handleUnlock} className="space-y-3">
              <input
                type="password"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder="Enter Common Master Password..."
                autoFocus
                className="w-full px-3.5 py-2.5 text-sm font-bold border-2 border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                required
              />
              {authError && (
                <p className="text-xs text-rose-600 font-bold bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                  ⚠️ {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 text-sm font-black rounded-xl bg-slate-900 text-white hover:bg-black disabled:opacity-50 transition cursor-pointer"
              >
                {loading ? 'Verifying...' : 'Unlock Vault'}
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* 5-Tab Navigation */}
            <div className="flex flex-wrap gap-2 border-b border-slate-300 pb-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('sites')}
                className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                  activeTab === 'sites'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                1. Portals &amp; Server Vault ({sites.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('camps')}
                className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                  activeTab === 'camps'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                2. Dynamic Camps &amp; Keywords ({camps.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('workers')}
                className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                  activeTab === 'workers'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                3. Multi-PC Workers &amp; Remote Control ({connectedCount}/{workers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                  activeTab === 'security'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                4. Per-PC Folders &amp; Security
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cloud')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                  activeTab === 'cloud'
                    ? 'bg-cyan-700 text-white shadow-sm'
                    : 'bg-white border border-cyan-200 text-cyan-900 hover:bg-cyan-50'
                }`}
              >
                <Cloud size={15} />
                <span>5. Cloud Report Archive</span>
              </button>
            </div>

            {/* ============================================================= */}
            {/* TAB 1: PORTALS & SERVER VAULT                                 */}
            {/* ============================================================= */}
            {activeTab === 'sites' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-3">
                  <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-900 font-semibold">
                      Need to run <strong>Smart Sync</strong>, update manifests, or map products?
                    </span>
                    <Link
                      href="/automation/dp-manifests"
                      className="font-black text-emerald-800 hover:underline"
                    >
                      Open Master Manifests &amp; Sync Hub →
                    </Link>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-black text-slate-600">Test PC:</span>
                      <select
                        value={testTargetWorker}
                        onChange={(e) => setTestTargetWorker(e.target.value)}
                        className="px-2.5 py-1.5 rounded-xl border border-indigo-300 bg-indigo-50/40 font-bold text-slate-900 text-xs cursor-pointer"
                      >
                        <option value="AUTO">Auto (Any Free Online PC)</option>
                        {workers.map((w) => (
                          <option key={w.worker_id} value={w.worker_id}>
                            {w.worker_name} ({w.status.toUpperCase()})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showBrowser}
                          onChange={(e) => setShowBrowser(e.target.checked)}
                        />
                        Show Browser
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={recordVideo}
                          onChange={(e) => setRecordVideo(e.target.checked)}
                        />
                        Record Video
                      </label>
                    </div>
                  </div>

                  {sites.map((site, idx) => (
                    <div
                      key={site.id}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleSiteDrop(idx)}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:border-indigo-300 cursor-move space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
                            ☰ #{idx + 1}
                          </span>
                          <h3 className="text-base font-black text-slate-900">{site.site_name}</h3>
                          <span className="text-xs font-bold text-slate-400">
                            ({site.site_code})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditSite(site)}
                            className="text-xs px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openConfirmModal({
                                title: `Delete Portal: ${site.site_name}`,
                                description: `Permanently delete "${site.site_name}" and its encrypted login credentials?`,
                                confirmLabel: 'Delete Portal Permanently',
                                tone: 'danger',
                                requireTypedWord: 'DELETE',
                                action: 'delete_site',
                                payload: { id: site.id },
                              })
                            }
                            className="text-xs px-3 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      <div className="relative rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 overflow-hidden select-none">
                        <div
                          aria-hidden="true"
                          className="blur-[9px] pointer-events-none select-none opacity-65 space-y-2.5"
                        >
                          <p className="text-xs font-mono text-indigo-700">
                            https://•••.•••.•••.•••/••••••••••/login
                          </p>
                          <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div>
                              <span className="text-slate-400 block">User Email</span>
                              <span className="font-mono">••••••••@••••••••.org</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Password</span>
                              <span className="font-mono">••••••••••••••••</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Default Login Manifest</span>
                              <span>••••••••••••••••••</span>
                            </div>
                          </div>
                        </div>

                        <div className="absolute inset-0 bg-slate-900/5 backdrop-blur-[5px] flex items-center justify-center p-3">
                          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 border border-slate-200 shadow-sm text-[11px] font-black text-slate-700">
                            <Lock size={13} className="text-indigo-600 shrink-0" />
                            <span>
                              Server IP, URL &amp; Login Credentials Hidden (Encrypted)
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9.5px] uppercase ${
                                site.has_email && site.has_password
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {site.has_email && site.has_password ? 'Configured' : 'Incomplete'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleTriggerTestLogin(site.id)}
                          disabled={Boolean(activeJobId)}
                          className="text-xs font-extrabold px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          Test Login Connection
                        </button>
                        <span className="text-[11px] font-semibold text-slate-400">
                          Last Catalog Sync: {formatDhakaDateTime(site.last_catalog_synced_at)}
                        </span>
                      </div>
                    </div>
                  ))}

                  {(activeJobLogs.length > 0 || activeJobStatus) && (
                    <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 text-xs font-mono">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="font-bold text-emerald-400">
                          Live Test Log (Status: {activeJobStatus}
                          {activeJobClaimedBy ? ` • PC: ${activeJobClaimedBy}` : ''})
                        </span>
                        {!activeJobId && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveJobLogs([]);
                              setActiveJobStatus('');
                              setActiveJobClaimedBy(null);
                            }}
                            className="text-slate-400 hover:text-white cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <div className="max-h-56 overflow-y-auto space-y-1">
                        {activeJobLogs.map((l, i) => (
                          <div key={i} className="[overflow-wrap:anywhere]">
                            <span className="text-slate-400">[{l.time}]</span> {l.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm sticky top-20">
                    <h3 className="text-sm font-black text-slate-900 mb-3">
                      {editingSiteId ? 'Update DP Portal & Credentials' : '+ Add Dynamic DP Portal'}
                    </h3>
                    <form onSubmit={handleSaveSite} className="space-y-3 text-sm">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          Portal Name (e.g., LPG, NFI)
                        </label>
                        <input
                          type="text"
                          value={siteName}
                          onChange={(e) => setSiteName(e.target.value)}
                          placeholder="LPG"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold"
                          required
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-bold text-slate-600">
                            DP Server URL (Hidden by default)
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowUrlInForm((v) => !v)}
                            className="inline-flex items-center gap-1 text-[10.5px] font-bold text-indigo-600 hover:underline cursor-pointer"
                          >
                            {showUrlInForm ? <EyeOff size={12} /> : <Eye size={12} />}
                            <span>{showUrlInForm ? 'Hide URL' : 'Show URL'}</span>
                          </button>
                        </div>
                        <input
                          type={showUrlInForm ? 'text' : 'password'}
                          value={baseUrl}
                          onChange={(e) => setBaseUrl(e.target.value)}
                          placeholder="Enter protected server URL..."
                          autoComplete="off"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          DP Login Email (stored encrypted)
                        </label>
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="user@organization.org"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          DP Login Password {editingSiteId ? '(leave blank to keep current)' : ''}
                        </label>
                        <input
                          type="password"
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="••••••••••••"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          Default Login Manifest Keyword (optional)
                        </label>
                        <input
                          type="text"
                          value={defaultManifest}
                          onChange={(e) => setDefaultManifest(e.target.value)}
                          placeholder="e.g., Camp 04Ext (blank = auto 1st option)"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                        />
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="submit"
                          className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white font-black hover:bg-black transition cursor-pointer"
                        >
                          {editingSiteId ? 'Save Updates' : 'Save Portal'}
                        </button>
                        {editingSiteId && (
                          <button
                            type="button"
                            onClick={resetSiteForm}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* TAB 2: DYNAMIC CAMPS & KEYWORDS                               */}
            {/* ============================================================= */}
            {activeTab === 'camps' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                  <div className="p-3.5 bg-slate-100 border-b border-slate-200 text-xs font-bold text-slate-700">
                    Camp / DP List (drag &amp; drop to reorder sequence)
                  </div>
                  <div className="divide-y divide-slate-100">
                    {camps.map((camp, idx) => (
                      <div
                        key={camp.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleCampDrop(idx)}
                        className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-move"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400">☰ #{idx + 1}</span>
                            <span className="font-bold text-sm text-slate-900">
                              {camp.camp_name}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {(camp.match_keywords || []).map((kw, ki) => (
                              <span
                                key={ki}
                                className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditCamp(camp)}
                            className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openConfirmModal({
                                title: `Delete Camp: ${camp.camp_name}`,
                                description: `Remove "${camp.camp_name}" from the dynamic camp list?`,
                                confirmLabel: 'Delete Camp',
                                tone: 'danger',
                                action: 'delete_camp',
                                payload: { id: camp.id },
                              })
                            }
                            className="text-xs px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                    <h3 className="text-sm font-black text-slate-900 mb-3">
                      {editingCampId ? 'Edit Camp & Keywords' : '+ Add New Camp / DP'}
                    </h3>
                    <form onSubmit={handleSaveCamp} className="space-y-3 text-sm">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          Camp / DP Name
                        </label>
                        <input
                          type="text"
                          value={campName}
                          onChange={(e) => setCampName(e.target.value)}
                          placeholder="e.g., Camp 04Ext or Camp 05"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          Matching Keywords (comma-separated)
                        </label>
                        <textarea
                          rows={3}
                          value={keywordsText}
                          onChange={(e) => setKeywordsText(e.target.value)}
                          placeholder="e.g., Camp 04Ext, Camp-4X, 04Ext, 4X"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                        />
                        <p className="text-[11px] text-slate-500 mt-1">
                          To link each camp to a Distribution Point universally, use Tab 2 inside
                          Master Manifests.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white font-black hover:bg-black cursor-pointer"
                        >
                          {editingCampId ? 'Update Camp' : 'Add Camp'}
                        </button>
                        {editingCampId && (
                          <button
                            type="button"
                            onClick={resetCampForm}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* TAB 3: MULTI-PC WORKERS & REMOTE PC CONTROL + PER-PC FOLDERS  */}
            {/* ============================================================= */}
            {activeTab === 'workers' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 bg-white border border-indigo-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        Global Default Target PC
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Auto lets any free online PC handle sync &amp; live fetch jobs, or pin a
                        specific PC.
                      </p>
                    </div>
                    <select
                      value={defaultTargetWorker}
                      onChange={(e) => handleSaveDefaultTargetWorker(e.target.value)}
                      className="text-xs font-bold px-3 py-2 rounded-xl border-2 border-indigo-300 bg-indigo-50/40 text-slate-900 min-w-[230px] cursor-pointer"
                    >
                      <option value="AUTO">Auto — Any Free Online PC</option>
                      {workers.map((w) => (
                        <option key={w.worker_id} value={w.worker_id}>
                          {w.worker_name} ({w.status.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-5 bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm flex flex-col justify-center">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900">
                        Latest Published Cloud Engine
                      </span>
                      <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Engine v{releaseInfo?.latest_engine_version || '1.0.0'} • App v
                        {releaseInfo?.latest_app_version || '1.0.0'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 truncate">
                      {releaseInfo?.engine_notes || 'No engine hot-update published yet.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                  <div className="xl:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-800">
                        Connected Office PCs ({workers.length})
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700">
                        {onlineWorkerCount} Ready • {connectedCount} Connected
                      </span>
                    </div>

                    {workers.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                        <p className="font-bold text-slate-700">No PC registered yet</p>
                        <p>
                          Install and start <strong>Daily Helper</strong> on an office PC to see it
                          here with live remote controls.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {workers.map((w) => {
                          const isDefault = defaultTargetWorker === w.worker_id;
                          const isConnected = w.status !== 'offline';
                          const hasEngineUpdate =
                            Boolean(releaseInfo?.engine_bundle_path) &&
                            compareSemver(
                              releaseInfo?.latest_engine_version || '1.0.0',
                              w.engine_version || '1.0.0'
                            ) > 0;
                          const draftPath =
                            workerFolderDrafts[w.worker_id] ?? w.pdf_base_dir ?? '';
                          const isSavingThisFolder = savingWorkerFolderId === w.worker_id;

                          const badgeCls =
                            w.status === 'online'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : w.status === 'busy'
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : w.status === 'paused'
                              ? 'bg-purple-100 text-purple-800 border-purple-300'
                              : 'bg-slate-100 text-slate-500 border-slate-200';

                          return (
                            <div key={w.worker_id} className="p-4 space-y-3 hover:bg-slate-50/50">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${badgeCls}`}
                                    >
                                      {w.status}
                                    </span>
                                    <h4 className="text-sm font-extrabold text-slate-900">
                                      {w.worker_name}
                                    </h4>
                                    {isDefault && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                                        Default PC
                                      </span>
                                    )}
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                      App v{w.app_version} • Engine v{w.engine_version}
                                    </span>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                        w.browser_ready
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-amber-50 text-amber-800 border-amber-200'
                                      }`}
                                    >
                                      {w.browser_mode === 'edge' ? 'Edge' : 'Chromium'}:{' '}
                                      {w.browser_ready ? 'Ready' : 'Pending'}
                                    </span>
                                  </div>

                                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                                    <span>
                                      ID: <code className="text-slate-700">{w.worker_id}</code>
                                    </span>
                                    {w.hostname && <span>Host: {w.hostname}</span>}
                                    <span>Keep-Awake: {w.keep_awake ? 'ON' : 'OFF'}</span>
                                    <span>Auto-Start: {w.auto_start ? 'ON' : 'OFF'}</span>
                                  </div>
                                  <p className="text-[11px] text-slate-400">
                                    Last Heartbeat: {formatDhakaDateTime(w.last_heartbeat)}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!isDefault && (
                                    <button
                                      type="button"
                                      onClick={() => handleSaveDefaultTargetWorker(w.worker_id)}
                                      className="text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                                    >
                                      Set Default
                                    </button>
                                  )}
                                  {w.status === 'offline' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openConfirmModal({
                                          title: `Remove Offline PC: ${w.worker_name}`,
                                          description: `Remove "${w.worker_name}" from the Multi-PC list? It will re-register automatically if opened again later.`,
                                          confirmLabel: 'Remove PC Record',
                                          tone: 'danger',
                                          action: 'delete_worker',
                                          payload: { worker_id: w.worker_id },
                                        })
                                      }
                                      className="text-xs font-bold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* DEDICATED SAVING FOLDER + LIVE FILE/ZIP BROWSER BAR */}
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                                  <span className="font-black uppercase text-slate-600 inline-flex items-center gap-1">
                                    <FolderOpen size={12} className="text-indigo-600" />
                                    <span>Dedicated Saving Folder (This PC)</span>
                                  </span>
                                  <span
                                    className={`px-2 py-0.2 rounded-full font-bold text-[9.5px] ${
                                      w.pdf_base_dir
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {w.pdf_base_dir ? 'Custom PC Path' : 'Using Global Fallback'}
                                  </span>
                                </div>

                                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={draftPath}
                                    onChange={(e) =>
                                      setWorkerFolderDrafts((prev) => ({
                                        ...prev,
                                        [w.worker_id]: e.target.value,
                                      }))
                                    }
                                    placeholder={`Global fallback: ${pdfBaseDir}`}
                                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px] font-bold text-slate-900 outline-none focus:border-indigo-500"
                                  />
                                  <button
                                    type="button"
                                    disabled={isSavingThisFolder}
                                    onClick={() => handleSaveWorkerFolder(w.worker_id, draftPath)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-[11px] font-black disabled:opacity-45 cursor-pointer shrink-0"
                                  >
                                    <Save size={11} />
                                    <span>{isSavingThisFolder ? 'Saving...' : 'Save'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setFolderBrowserWorker(w)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black cursor-pointer shrink-0"
                                    title="Remotely browse drives, create folders, set path & download files or ZIP from this PC"
                                  >
                                    <FolderSearch size={12} />
                                    <span>Browse / Download</span>
                                  </button>
                                </div>
                              </div>

                              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {w.status === 'paused' ? (
                                    <button
                                      type="button"
                                      disabled={
                                        !isConnected ||
                                        sendingCmdKey === `${w.worker_id}:resume_worker`
                                      }
                                      onClick={() => handleQuickWorkerCommand(w, 'resume_worker')}
                                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                                    >
                                      ▶ Resume
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={
                                        !isConnected ||
                                        w.status === 'busy' ||
                                        sendingCmdKey === `${w.worker_id}:pause_worker`
                                      }
                                      onClick={() => handleQuickWorkerCommand(w, 'pause_worker')}
                                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 disabled:opacity-40 cursor-pointer"
                                    >
                                      ⏸ Pause
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={
                                      !isConnected ||
                                      w.status === 'busy' ||
                                      sendingCmdKey === `${w.worker_id}:restart_worker`
                                    }
                                    onClick={() => handleQuickWorkerCommand(w, 'restart_worker')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                                  >
                                    ↻ Restart Service
                                  </button>

                                  <button
                                    type="button"
                                    disabled={
                                      !isConnected ||
                                      w.status === 'busy' ||
                                      sendingCmdKey === `${w.worker_id}:update_engine`
                                    }
                                    onClick={() => handleQuickWorkerCommand(w, 'update_engine')}
                                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border disabled:opacity-40 cursor-pointer ${
                                      hasEngineUpdate
                                        ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                                        : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                                    }`}
                                  >
                                    ⚡{' '}
                                    {hasEngineUpdate
                                      ? `Update to v${releaseInfo?.latest_engine_version}`
                                      : 'Push Update'}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={
                                      !isConnected ||
                                      sendingCmdKey === `${w.worker_id}:set_keep_awake`
                                    }
                                    onClick={() =>
                                      handleQuickWorkerCommand(w, 'set_keep_awake', {
                                        keep_awake: !w.keep_awake,
                                      })
                                    }
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                  >
                                    Keep-Awake: {w.keep_awake ? 'ON' : 'OFF'}
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'lock_pc')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                                    title="Lock Windows screen"
                                  >
                                    🔒 Lock
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'sleep_pc')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 disabled:opacity-35 cursor-pointer"
                                  >
                                    Sleep
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'restart_pc')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-35 cursor-pointer"
                                  >
                                    Restart PC
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'shutdown_pc')}
                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-35 cursor-pointer"
                                  >
                                    Shutdown
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="xl:col-span-4 space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                      <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-800">
                          Remote Command Log ({recentCommands.length})
                        </span>
                        {recentCommands.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearCommandHistory}
                            className="text-[11px] font-bold text-slate-600 hover:text-rose-700 cursor-pointer"
                          >
                            Clear Done
                          </button>
                        )}
                      </div>

                      {recentCommands.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-400">
                          No remote commands sent yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                          {recentCommands.map((cmd) => {
                            const stCls =
                              cmd.status === 'done'
                                ? 'bg-emerald-100 text-emerald-800'
                                : cmd.status === 'error'
                                ? 'bg-rose-100 text-rose-800'
                                : cmd.status === 'running'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-indigo-100 text-indigo-800';
                            return (
                              <div key={cmd.id} className="p-3 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-slate-900">
                                    {COMMAND_LABELS[cmd.command] || cmd.command}
                                  </span>
                                  <span
                                    className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${stCls}`}
                                  >
                                    {cmd.status}
                                  </span>
                                </div>
                                <div className="text-[11px] text-indigo-700 font-semibold">
                                  PC: {workerNameById(cmd.worker_id)}
                                </div>
                                {cmd.result_message && (
                                  <p className="text-[11px] text-slate-600 [overflow-wrap:anywhere]">
                                    {cmd.result_message}
                                  </p>
                                )}
                                <p className="text-[10px] text-slate-400">
                                  {formatDhakaDateTime(cmd.executed_at || cmd.created_at)}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
                      <h3 className="text-sm font-black text-slate-900">
                        Connect Another Office PC (Zero-Config)
                      </h3>
                      <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-600">
                        <li>
                          Run <code>Daily-Helper-Setup.exe</code> on any Windows PC connected to the
                          office network.
                        </li>
                        <li>
                          Enter a display name for that PC (e.g., <code>Camp04-Desk</code>) and
                          click <strong>Connect</strong>.
                        </li>
                        <li>
                          Click <strong>Browse / Download</strong> on any online PC to pick a
                          folder, create new folders, or download saved files &amp; ZIPs directly.
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* TAB 4: PER-PC DOWNLOAD FOLDERS, CLOUD BACKUP & SECURITY       */}
            {/* ============================================================= */}
            {activeTab === 'security' && (
              <div className="space-y-4">
                {/* Per-PC Dedicated Saving Folder Table */}
                <div className="bg-white border border-indigo-200 rounded-2xl overflow-hidden shadow-sm">
                  <div className="px-5 py-3.5 bg-gradient-to-r from-slate-900 via-indigo-950 to-cyan-950 text-white flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black">
                        Per-PC Dedicated Download Folders ({workers.length} PC
                        {workers.length === 1 ? '' : 's'})
                      </h3>
                      <p className="text-[11px] text-cyan-200/85 font-semibold mt-0.5">
                        Configure a separate folder for each office PC — browse drives remotely,
                        create new folders, download PC files/ZIPs, or type any path directly.
                      </p>
                    </div>
                  </div>

                  {workers.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No office PC registered yet. Start Daily Helper on any PC to assign its
                      dedicated folder here.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {workers.map((w) => {
                        const draftPath = workerFolderDrafts[w.worker_id] ?? w.pdf_base_dir ?? '';
                        const isSavingThis = savingWorkerFolderId === w.worker_id;

                        return (
                          <div
                            key={w.worker_id}
                            className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70"
                          >
                            <div className="min-w-[200px]">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    w.status === 'online'
                                      ? 'bg-emerald-500'
                                      : w.status === 'busy'
                                      ? 'bg-amber-500'
                                      : w.status === 'paused'
                                      ? 'bg-purple-500'
                                      : 'bg-slate-400'
                                  }`}
                                />
                                <span className="text-sm font-black text-slate-900">
                                  {w.worker_name}
                                </span>
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                  {w.status}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {w.hostname || w.worker_id} •{' '}
                                {w.pdf_base_dir ? (
                                  <span className="text-emerald-700 font-bold">
                                    Custom PC Folder Active
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Using Global Fallback</span>
                                )}
                              </p>
                            </div>

                            <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2">
                              <input
                                type="text"
                                value={draftPath}
                                onChange={(e) =>
                                  setWorkerFolderDrafts((prev) => ({
                                    ...prev,
                                    [w.worker_id]: e.target.value,
                                  }))
                                }
                                placeholder={`Leave blank to use Global Fallback (${pdfBaseDir})`}
                                className="flex-1 min-w-[220px] px-3 py-2 border-2 border-slate-200 rounded-xl font-mono text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 bg-white"
                              />
                              <button
                                type="button"
                                disabled={isSavingThis}
                                onClick={() => handleSaveWorkerFolder(w.worker_id, draftPath)}
                                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-black disabled:opacity-45 cursor-pointer shrink-0"
                              >
                                <Save size={13} />
                                <span>{isSavingThis ? 'Saving...' : 'Save'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setFolderBrowserWorker(w)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black cursor-pointer shrink-0"
                              >
                                <FolderSearch size={13} />
                                <span>Browse / ZIP</span>
                              </button>
                              {w.pdf_base_dir && (
                                <button
                                  type="button"
                                  disabled={isSavingThis}
                                  onClick={() => handleSaveWorkerFolder(w.worker_id, '')}
                                  title="Clear custom folder and fall back to Global Default"
                                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 border border-slate-200 text-xs font-bold cursor-pointer shrink-0"
                                >
                                  <RotateCcw size={12} />
                                  <span>Reset</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Global Fallback Folder + Cloud Auto-Backup + Centralized Security */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 mb-1.5">
                        Global Fallback Download Folder (PDF, Excel &amp; Word)
                      </h3>
                      <p className="text-xs text-slate-500 mb-3">
                        Used by any PC without a custom path above. 1-day reports save into{' '}
                        <code>YYYY-MM-DD\Portal\</code> and range summaries save into{' '}
                        <code>FROM_to_TO\Portal\</code>.
                      </p>
                      <form onSubmit={handleSaveFolderPath} className="space-y-2.5">
                        <input
                          type="text"
                          value={pdfBaseDir}
                          onChange={(e) => setPdfBaseDir(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono font-bold"
                        />
                        <button
                          type="submit"
                          className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-black hover:bg-black cursor-pointer"
                        >
                          Save Global Fallback Path
                        </button>
                      </form>
                    </div>

                    <div className="pt-3.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-black text-slate-900">
                          ☁️ Cloud Server Auto-Backup (Dual Save)
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Mirror downloaded files to Cloud Archive for offline-PC access.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={savingCloudToggle}
                          onClick={() => handleToggleCloudBackup(!cloudBackupEnabled)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                            cloudBackupEnabled
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                          }`}
                        >
                          {savingCloudToggle
                            ? 'Saving...'
                            : cloudBackupEnabled
                            ? 'ON (Active)'
                            : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('cloud')}
                          className="px-3 py-2 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 text-xs font-black cursor-pointer"
                        >
                          Open Cloud Archive →
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="bg-gradient-to-br from-indigo-50 to-slate-50 border border-indigo-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider">
                        <ShieldAlert size={12} /> Centralized Security
                      </div>
                      <h3 className="text-sm font-black text-slate-900">
                        Common Master Password Management
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        This vault is synchronized with your system-wide{' '}
                        <strong>Common Master Password</strong> stored in Supabase. To change or
                        rotate the Master Password, use the centralized{' '}
                        <strong>Database Management</strong> console.
                      </p>
                    </div>
                    <div>
                      <Link
                        href="/settings/database"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition"
                      >
                        <KeyRound size={14} /> Open Database Management →
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* TAB 5: CLOUD REPORT ARCHIVE (PC-OFFLINE DOWNLOADS & CLEANUP)  */}
            {/* ============================================================= */}
            {activeTab === 'cloud' && (
              <CloudArchivePanel
                masterPassword={masterPassword}
                cloudBackupEnabled={cloudBackupEnabled}
                onToggleCloudBackup={handleToggleCloudBackup}
                onNotice={showNotice}
              />
            )}
          </>
        )}
      </div>

      {/* REMOTE PC FILE & FOLDER EXPLORER MODAL */}
      <RemoteFolderBrowserModal
        open={Boolean(folderBrowserWorker)}
        worker={folderBrowserWorker}
        masterPassword={masterPassword}
        fallbackPath={pdfBaseDir}
        onClose={() => setFolderBrowserWorker(null)}
        onSelectFolder={async (folderPath) => {
          if (!folderBrowserWorker) return;
          await handleSaveWorkerFolder(folderBrowserWorker.worker_id, folderPath);
        }}
      />

      {/* Interactive Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !modalSubmitting && setConfirmModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b flex items-start justify-between gap-2 ${
                confirmModal.tone === 'warn'
                  ? 'bg-amber-50 border-amber-100'
                  : 'bg-rose-50 border-rose-100'
              }`}
            >
              <div>
                <h3
                  className={`text-base font-bold ${
                    confirmModal.tone === 'warn' ? 'text-amber-950' : 'text-rose-950'
                  }`}
                >
                  {confirmModal.title}
                </h3>
                <p
                  className={`text-xs mt-1 ${
                    confirmModal.tone === 'warn' ? 'text-amber-800' : 'text-rose-800'
                  }`}
                >
                  {confirmModal.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !modalSubmitting && setConfirmModal(null)}
                className="text-slate-600 font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {confirmModal.requireTypedWord && (
              <div className="p-5 space-y-2 text-xs">
                <label className="block font-semibold text-rose-900">
                  Type{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-rose-300">
                    {confirmModal.requireTypedWord}
                  </code>{' '}
                  below to confirm:
                </label>
                <input
                  type="text"
                  value={modalTypedWord}
                  onChange={(e) => setModalTypedWord(e.target.value)}
                  placeholder={`Type ${confirmModal.requireTypedWord}...`}
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-rose-300 rounded-xl"
                />
              </div>
            )}

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                disabled={modalSubmitting}
                className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                disabled={
                  modalSubmitting ||
                  (Boolean(confirmModal.requireTypedWord) &&
                    modalTypedWord.trim().toUpperCase() !==
                      confirmModal.requireTypedWord?.toUpperCase())
                }
                className={`text-xs font-bold px-4 py-2 rounded-xl text-white disabled:opacity-40 cursor-pointer ${
                  confirmModal.tone === 'warn'
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {modalSubmitting ? 'Sending...' : confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}