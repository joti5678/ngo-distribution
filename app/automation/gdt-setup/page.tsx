'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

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
};

export default function DpSetupPage() {
  const [masterPassword, setMasterPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'sites' | 'camps' | 'workers' | 'security'>('sites');
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [onlineWorkerCount, setOnlineWorkerCount] = useState<number>(0);
  const [workers, setWorkers] = useState<WorkerPcItem[]>([]);
  const [recentCommands, setRecentCommands] = useState<WorkerCommandItem[]>([]);
  const [releaseInfo, setReleaseInfo] = useState<ReleaseInfoItem | null>(null);
  const [sendingCmdKey, setSendingCmdKey] = useState<string | null>(null);

  const [sites, setSites] = useState<SiteItem[]>([]);
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [pdfBaseDir, setPdfBaseDir] = useState('E:\\Distribution\\DP_Reports');
  const [defaultTargetWorker, setDefaultTargetWorker] = useState<string>('AUTO');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Portal form state
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [siteName, setSiteName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [defaultManifest, setDefaultManifest] = useState('');
  const [revealBlur, setRevealBlur] = useState<Record<string, boolean>>({});

  // Camp form state
  const [editingCampId, setEditingCampId] = useState<string | null>(null);
  const [campName, setCampName] = useState('');
  const [keywordsText, setKeywordsText] = useState('');

  // Drag-and-drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Master password change state
  const [newMasterPass, setNewMasterPass] = useState('');
  const [confirmMasterPass, setConfirmMasterPass] = useState('');

  // Test login & Multi-PC target state
  const [testTargetWorker, setTestTargetWorker] = useState<string>('AUTO');
  const [showBrowser, setShowBrowser] = useState(true);
  const [recordVideo, setRecordVideo] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobStatus, setActiveJobStatus] = useState<string>('');
  const [activeJobClaimedBy, setActiveJobClaimedBy] = useState<string | null>(null);
  const [activeJobLogs, setActiveJobLogs] = useState<JobLog[]>([]);

  // Interactive confirmation modal (no browser popups)
  const [confirmModal, setConfirmModal] = useState<ConfirmActionState | null>(null);
  const [modalTypedWord, setModalTypedWord] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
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
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  const reloadVault = async (passOverride?: string) => {
    const data = await callVault('unlock', {}, passOverride);
    setSites(data.sites || []);
    setCamps(data.camps || []);
    setWorkers(data.workers || []);
    setRecentCommands(data.recent_commands || []);
    setReleaseInfo(data.release_info || null);
    setPdfBaseDir(data.settings?.pdf_base_dir || 'E:\\Distribution\\DP_Reports');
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
        const data = await res.json();
        if (data.worker?.status) setWorkerStatus(data.worker.status);
        if (typeof data.worker?.online_count === 'number') {
          setOnlineWorkerCount(data.worker.online_count);
        }
        if (Array.isArray(data.workers)) setWorkers(data.workers);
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
      await reloadVault(masterPassword);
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

  // Remote Worker Command Handler (Quick Service Commands)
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
    setEmailInput('');
    setPasswordInput('');
    setDefaultManifest('');
  };

  const startEditSite = (site: SiteItem) => {
    setEditingSiteId(site.id);
    setSiteName(site.site_name);
    setBaseUrl(site.base_url);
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

  // Test Login Handler (with Multi-PC Target Routing)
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
      showNotice('ok', 'PC download folder path updated.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleChangeMasterPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newMasterPass !== confirmMasterPass) {
      showNotice('err', 'New master passwords do not match.');
      return;
    }
    try {
      await callVault('change_master_password', { newPassword: newMasterPass });
      setMasterPassword(newMasterPass);
      setNewMasterPass('');
      setConfirmMasterPass('');
      showNotice('ok', 'Master password updated successfully.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const workerNameById = (workerId: string) =>
    workers.find((w) => w.worker_id === workerId)?.worker_name || workerId;

  const connectedCount = workers.filter((w) => w.status !== 'offline').length;

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : workerStatus === 'busy'
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-rose-100 text-rose-800 border-rose-300';

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 text-slate-800">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Top Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              DP Automation Setup &amp; Secure Vault
            </h1>
            <p className="text-xs text-slate-500">
              Encrypted portal credentials, login testing, Multi-PC remote control, camps, and folder security
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${workerStatus === 'busy' ? ' (Busy)' : ''}`
                : 'Workers: Offline'}
            </span>
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Master Manifests &amp; Sync
            </Link>
            <Link
              href="/automation/gdt-live"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              DP Live Reports
            </Link>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-700"
            >
              Daily Report Generator
            </Link>
            {unlocked && (
              <button
                type="button"
                onClick={() => {
                  setUnlocked(false);
                  setMasterPassword('');
                }}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100"
              >
                Lock Vault
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div
            className={`px-4 py-2.5 rounded-xl text-sm font-medium border flex items-center justify-between gap-2 ${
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

        {/* Lock Screen */}
        {!unlocked ? (
          <div className="max-w-md mx-auto mt-12 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 mb-1">Unlock with Master Password</h2>
            <p className="text-xs text-slate-500 mb-4">
              All DP portal credentials and Multi-PC remote controls are protected.
            </p>
            <form onSubmit={handleUnlock} className="space-y-3">
              <input
                type="password"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder="Enter master password..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
              {authError && <p className="text-xs text-rose-600 font-medium">{authError}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Unlock Vault'}
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* Focused 4-Tab Navigation */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                onClick={() => setActiveTab('sites')}
                className={`px-4 py-2 text-sm font-semibold rounded-lg ${
                  activeTab === 'sites'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                1. Portals &amp; Login Vault ({sites.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('camps')}
                className={`px-4 py-2 text-sm font-semibold rounded-lg ${
                  activeTab === 'camps'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                2. Dynamic Camps &amp; Keywords ({camps.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('workers')}
                className={`px-4 py-2 text-sm font-semibold rounded-lg ${
                  activeTab === 'workers'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                3. Multi-PC Workers &amp; Remote Control ({connectedCount}/{workers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`px-4 py-2 text-sm font-semibold rounded-lg ${
                  activeTab === 'security'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                4. Master Password &amp; Folder
              </button>
            </div>

            {/* ============================================================= */}
            {/* TAB 1: PORTALS & LOGIN VAULT                                  */}
            {/* ============================================================= */}
            {activeTab === 'sites' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-3">
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-900">
                      Need to run <strong>Smart Sync</strong>, update manifests, or map products?
                    </span>
                    <Link
                      href="/automation/dp-manifests"
                      className="font-bold text-emerald-800 hover:underline"
                    >
                      Open Master Manifests &amp; Sync Hub →
                    </Link>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-600">Test PC:</span>
                      <select
                        value={testTargetWorker}
                        onChange={(e) => setTestTargetWorker(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50/40 font-semibold text-slate-900 text-xs"
                      >
                        <option value="AUTO">Auto (Any Free Online PC)</option>
                        {workers.map((w) => (
                          <option key={w.worker_id} value={w.worker_id}>
                            {w.worker_name} ({w.status.toUpperCase()})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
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
                      className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-indigo-300 cursor-move"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              ☰ #{idx + 1}
                            </span>
                            <h3 className="text-base font-bold text-slate-900">{site.site_name}</h3>
                            <span className="text-xs text-slate-400">({site.site_code})</span>
                          </div>
                          <p className="text-xs text-indigo-600 break-all mt-1">{site.base_url}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditSite(site)}
                            className="text-xs px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 font-medium"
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
                            className="text-xs px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-slate-400 block">User Email</span>
                          <span
                            onClick={() =>
                              setRevealBlur((p) => ({ ...p, [site.id]: !p[site.id] }))
                            }
                            title="Click to reveal or hide"
                            className={`font-mono cursor-pointer select-none ${
                              revealBlur[site.id] ? '' : 'blur-[3px] hover:blur-none'
                            }`}
                          >
                            {revealBlur[site.id]
                              ? site.plain_email_for_edit || 'Not set'
                              : site.masked_email}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Password</span>
                          <span className="font-mono blur-[2px] select-none">
                            {site.has_password ? '••••••••••••' : 'Not set'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Default Login Manifest</span>
                          <span className="text-slate-700 truncate block">
                            {site.default_login_manifest || 'Auto (1st option)'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleTriggerTestLogin(site.id)}
                          disabled={Boolean(activeJobId)}
                          className="text-xs font-bold px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Test Login Connection
                        </button>
                        <span className="text-[11px] text-slate-400">
                          Last Catalog Sync: {formatDhakaDateTime(site.last_catalog_synced_at)}
                        </span>
                      </div>
                    </div>
                  ))}

                  {(activeJobLogs.length > 0 || activeJobStatus) && (
                    <div className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs font-mono">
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
                            className="text-slate-400 hover:text-white"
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

                {/* Add / Edit Portal Form */}
                <div className="lg:col-span-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm sticky top-4">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      {editingSiteId ? 'Update DP Portal & Credentials' : '+ Add Dynamic DP Portal'}
                    </h3>
                    <form onSubmit={handleSaveSite} className="space-y-3 text-sm">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Portal Name (e.g., LPG, NFI)
                        </label>
                        <input
                          type="text"
                          value={siteName}
                          onChange={(e) => setSiteName(e.target.value)}
                          placeholder="LPG"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          DP Portal URL
                        </label>
                        <input
                          type="text"
                          value={baseUrl}
                          onChange={(e) => setBaseUrl(e.target.value)}
                          placeholder="https://10.208.149.127/..."
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          DP Login Email (stored encrypted)
                        </label>
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="user@organization.org"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          DP Login Password {editingSiteId ? '(leave blank to keep current)' : ''}
                        </label>
                        <input
                          type="password"
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="••••••••••••"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Default Login Manifest Keyword (optional)
                        </label>
                        <input
                          type="text"
                          value={defaultManifest}
                          onChange={(e) => setDefaultManifest(e.target.value)}
                          placeholder="e.g., Camp 04Ext (blank = auto 1st option)"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="submit"
                          className="flex-1 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                        >
                          {editingSiteId ? 'Save Updates' : 'Save Portal'}
                        </button>
                        {editingSiteId && (
                          <button
                            type="button"
                            onClick={resetSiteForm}
                            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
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
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="p-3 bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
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
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-move"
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
                            className="text-xs px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200"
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
                            className="text-xs px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      {editingCampId ? 'Edit Camp & Keywords' : '+ Add New Camp / DP'}
                    </h3>
                    <form onSubmit={handleSaveCamp} className="space-y-3 text-sm">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Camp / DP Name
                        </label>
                        <input
                          type="text"
                          value={campName}
                          onChange={(e) => setCampName(e.target.value)}
                          placeholder="e.g., Camp 04Ext or Camp 05"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Matching Keywords (comma-separated)
                        </label>
                        <textarea
                          rows={3}
                          value={keywordsText}
                          onChange={(e) => setKeywordsText(e.target.value)}
                          placeholder="e.g., Camp 04Ext, Camp-4X, 04Ext, 4X"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                        />
                        <p className="text-[11px] text-slate-500 mt-1">
                          To link each camp to a Distribution Point universally, use Tab 2 inside Master Manifests.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                        >
                          {editingCampId ? 'Update Camp' : 'Add Camp'}
                        </button>
                        {editingCampId && (
                          <button
                            type="button"
                            onClick={resetCampForm}
                            className="px-4 py-2 rounded-lg border border-slate-300"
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
            {/* TAB 3: MULTI-PC WORKERS & REMOTE PC CONTROL                   */}
            {/* ============================================================= */}
            {activeTab === 'workers' && (
              <div className="space-y-4">
                {/* Top Summary: Default PC Routing + Cloud Engine Release Info */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 bg-white border border-indigo-200 rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Global Default Target PC
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Auto lets any free online PC handle sync &amp; live fetch jobs, or pin a specific PC.
                      </p>
                    </div>
                    <select
                      value={defaultTargetWorker}
                      onChange={(e) => handleSaveDefaultTargetWorker(e.target.value)}
                      className="text-xs font-bold px-3 py-2 rounded-lg border-2 border-indigo-300 bg-indigo-50/40 text-slate-900 min-w-[230px]"
                    >
                      <option value="AUTO">Auto — Any Free Online PC</option>
                      {workers.map((w) => (
                        <option key={w.worker_id} value={w.worker_id}>
                          {w.worker_name} ({w.status.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-5 bg-white border border-emerald-200 rounded-xl p-4 shadow-sm flex flex-col justify-center">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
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
                  {/* Registered PC Fleet + Remote Controls */}
                  <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Connected Office PCs ({workers.length})
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700">
                        {onlineWorkerCount} Ready • {connectedCount} Connected
                      </span>
                    </div>

                    {workers.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                        <p className="font-bold text-slate-700">No PC registered yet</p>
                        <p>
                          Install and start <strong>Daily Helper</strong> on an office PC to see it here with live remote controls.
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
                              {/* Top Identity Row */}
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
                                      className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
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
                                      className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Remote Control Action Bar */}
                              <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                {/* Service Controls */}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {w.status === 'paused' ? (
                                    <button
                                      type="button"
                                      disabled={!isConnected || sendingCmdKey === `${w.worker_id}:resume_worker`}
                                      onClick={() => handleQuickWorkerCommand(w, 'resume_worker')}
                                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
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
                                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 disabled:opacity-40"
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
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 disabled:opacity-40"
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
                                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border disabled:opacity-40 ${
                                      hasEngineUpdate
                                        ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                                        : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                                    }`}
                                  >
                                    ⚡ {hasEngineUpdate ? `Update to v${releaseInfo?.latest_engine_version}` : 'Push Update'}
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
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 disabled:opacity-40"
                                  >
                                    Keep-Awake: {w.keep_awake ? 'ON' : 'OFF'}
                                  </button>
                                </div>

                                {/* OS Power Controls */}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'lock_pc')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-35"
                                    title="Lock Windows screen"
                                  >
                                    🔒 Lock
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'sleep_pc')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 disabled:opacity-35"
                                  >
                                    Sleep
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'restart_pc')}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-35"
                                  >
                                    Restart PC
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!isConnected}
                                    onClick={() => handlePowerCommandPrompt(w, 'shutdown_pc')}
                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-35"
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

                  {/* Right Sidebar: Live Command History + Daily Helper Install Guide */}
                  <div className="xl:col-span-4 space-y-4">
                    {/* Live Command History */}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                      <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Remote Command Log ({recentCommands.length})
                        </span>
                        {recentCommands.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearCommandHistory}
                            className="text-[11px] font-semibold text-slate-600 hover:text-rose-700"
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

                    {/* Zero-Config Daily Helper Guide */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2.5">
                      <h3 className="text-sm font-bold text-slate-900">
                        Connect Another Office PC (Zero-Config)
                      </h3>
                      <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-600">
                        <li>
                          Run <code>Daily-Helper-Setup-1.0.0.exe</code> on any Windows PC connected to the office network.
                        </li>
                        <li>
                          Enter a display name for that PC (e.g., <code>Camp04-Desk</code>) and click <strong>Connect</strong>.
                        </li>
                        <li>
                          Daily Helper automatically downloads Chromium, enables Auto-Start &amp; Keep-Awake, and appears here as <strong>ONLINE</strong>.
                        </li>
                      </ol>
                      <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                        Tip: Lock the office PC screen (<code>Win + L</code>) instead of shutting down — background sync continues normally while locked.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* TAB 4: MASTER PASSWORD & DOWNLOAD FOLDER                      */}
            {/* ============================================================= */}
            {activeTab === 'security' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    PC Download Folder (PDF &amp; Excel)
                  </h3>
                  <form onSubmit={handleSaveFolderPath} className="space-y-3">
                    <input
                      type="text"
                      value={pdfBaseDir}
                      onChange={(e) => setPdfBaseDir(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                    />
                    <p className="text-xs text-slate-500">
                      Daily reports will be stored inside date-based subfolders (e.g.,{' '}
                      <code>2026-12-01\LPG\</code>) on whichever PC runs the job.
                    </p>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                    >
                      Save Folder Path
                    </button>
                  </form>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Change Master Password</h3>
                  <form onSubmit={handleChangeMasterPassword} className="space-y-3">
                    <input
                      type="password"
                      value={newMasterPass}
                      onChange={(e) => setNewMasterPass(e.target.value)}
                      placeholder="New master password (min 6 characters)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      required
                    />
                    <input
                      type="password"
                      value={confirmMasterPass}
                      onChange={(e) => setConfirmMasterPass(e.target.value)}
                      placeholder="Confirm new master password"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      required
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
                    >
                      Update Master Password
                    </button>
                  </form>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Interactive Confirmation Modal (Deletes & Power Commands) */}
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
                className="text-slate-600 font-bold px-2 py-1"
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
                  className="w-full px-3 py-2 text-sm border border-rose-300 rounded-lg"
                />
              </div>
            )}

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                disabled={modalSubmitting}
                className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300 bg-white"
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
                className={`text-xs font-bold px-4 py-2 rounded-lg text-white disabled:opacity-40 ${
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