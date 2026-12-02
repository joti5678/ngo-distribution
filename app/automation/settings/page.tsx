'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

interface CuboidSettings {
  id: string;
  is_active: boolean;
  fetch_time: string;
  timezone: string;
  is_previous_day_stock: boolean;
  donor_url: string;
  has_credentials: boolean;
  masked_user: string;
  default_runner: string;
  retry_count: number;
  fallback_to_pc_on_error: boolean;
  whatsapp_enabled: boolean;
  whatsapp_provider: string;
  whatsapp_phone: string;
  has_whatsapp_api_key: boolean;
  whatsapp_webhook_url: string;
  notify_on_success: boolean;
  notify_on_error: boolean;
  updated_at: string | null;
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string | null;
}

interface MappingRow {
  id: string;
  donor_wh_code: string;
  donor_wh_name: string;
  system_wh_id: string;
}

interface CloudServerStatus {
  id: string;
  runner_name: string;
  status: 'online' | 'busy' | 'offline';
  hostname: string | null;
  ip_address: string | null;
  last_heartbeat: string | null;
  last_sync_date: string | null;
  last_sync_status: string | null;
  last_sync_count: number;
  last_error: string | null;
}

interface PcWorkerItem {
  worker_id: string;
  worker_name: string;
  hostname: string | null;
  status: 'online' | 'busy' | 'paused' | 'offline';
  browser_ready: boolean;
  last_heartbeat: string | null;
}

interface CuboidLogEntry {
  time: string;
  level?: 'info' | 'ok' | 'warn' | 'err';
  message: string;
}

interface CuboidJob {
  id: string;
  job_type: 'scheduled_scrape' | 'manual_scrape' | 'test_scrape';
  trigger_source: string;
  target_runner: string;
  claimed_by: string | null;
  status: 'pending' | 'running' | 'done' | 'error';
  target_date: string | null;
  wh_code: string | null;
  show_browser: boolean;
  records_count: number;
  result_data: any[] | null;
  logs: CuboidLogEntry[];
  error_message: string | null;
  is_critical_alert: boolean;
  alert_acknowledged: boolean;
  created_at: string;
  updated_at: string;
}

interface DailyCoverageItem {
  date: string;
  rows: number;
  warehouses: number;
}

interface MissingDateAlert {
  date: string;
  scheduled_time: string;
  message: string;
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

export default function CuboidAutomationPage() {
  const logsEndRef = useRef<HTMLDivElement | null>(null);
  const runnerInitialized = useRef(false);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'monitor' | 'setup'>('monitor');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live Status & History Data
  const [todayDhaka, setTodayDhaka] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [cloudServer, setCloudServer] = useState<CloudServerStatus | null>(null);
  const [pcWorkers, setPcWorkers] = useState<PcWorkerItem[]>([]);
  const [jobs, setJobs] = useState<CuboidJob[]>([]);
  const [dailyCoverage, setDailyCoverage] = useState<DailyCoverageItem[]>([]);
  const [missingDateAlert, setMissingDateAlert] = useState<MissingDateAlert | null>(null);
  const [criticalAlerts, setCriticalAlerts] = useState<CuboidJob[]>([]);

  // Active & Selected Job for Live Log Viewer
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [selectedLogJobId, setSelectedLogJobId] = useState<string | null>(null);
  const [testPreviewData, setTestPreviewData] = useState<any[] | null>(null);
  const [testPreviewTitle, setTestPreviewTitle] = useState<string>('');

  // Manual Fetch & Test Controls
  const [selectedRunner, setSelectedRunner] = useState<string>('AUTO');
  const [manualDate, setManualDate] = useState<string>('');
  const [testWhCode, setTestWhCode] = useState<string>('');
  const [showBrowser, setShowBrowser] = useState<boolean>(false);
  const [submittingJob, setSubmittingJob] = useState<boolean>(false);

  // Setup Form State
  const [isActive, setIsActive] = useState<boolean>(true);
  const [fetchTime, setFetchTime] = useState<string>('00:45');
  const [timezone, setTimezone] = useState<string>('Asia/Dhaka');
  const [isPrevDay, setIsPrevDay] = useState<boolean>(true);
  const [defaultRunner, setDefaultRunner] = useState<string>('AUTO');
  const [retryCount, setRetryCount] = useState<number>(3);
  const [fallbackToPc, setFallbackToPc] = useState<boolean>(true);

  // Free WhatsApp Alert Config
  const [waEnabled, setWaEnabled] = useState<boolean>(false);
  const [waProvider, setWaProvider] = useState<string>('callmebot');
  const [waPhone, setWaPhone] = useState<string>('');
  const [waApiKeyInput, setWaApiKeyInput] = useState<string>('');
  const [hasWaApiKey, setHasWaApiKey] = useState<boolean>(false);
  const [waWebhookUrl, setWaWebhookUrl] = useState<string>('');
  const [notifySuccess, setNotifySuccess] = useState<boolean>(true);
  const [notifyError, setNotifyError] = useState<boolean>(true);
  const [testingWa, setTestingWa] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);

  // Credentials Vault State (Locked by default)
  const [hasCreds, setHasCreds] = useState<boolean>(false);
  const [maskedUser, setMaskedUser] = useState<string>('Not set');
  const [credUnlocked, setCredUnlocked] = useState<boolean>(false);
  const [mgmtPassSession, setMgmtPassSession] = useState<string>('');
  const [unlockModalOpen, setUnlockModalOpen] = useState<boolean>(false);
  const [unlockPassInput, setUnlockPassInput] = useState<string>('');
  const [unlockError, setUnlockError] = useState<string>('');
  const [donorUrl, setDonorUrl] = useState<string>('');
  const [donorUser, setDonorUser] = useState<string>('');
  const [donorPass, setDonorPass] = useState<string>('');
  const [newMgmtPass, setNewMgmtPass] = useState<string>('');

  // Warehouse Mappings State
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [removedMappingIds, setRemovedMappingIds] = useState<string[]>([]);
  const [savingMappings, setSavingMappings] = useState<boolean>(false);
  const mappingsDirty = useRef(false);

  // Protected Delete Stock Data Modal
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [deleteDate, setDeleteDate] = useState<string>('');
  const [deleteWhCode, setDeleteWhCode] = useState<string>('ALL');
  const [deletePassInput, setDeletePassInput] = useState<string>('');
  const [deletingStock, setDeletingStock] = useState<boolean>(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  };

  const lockCredentials = () => {
    setCredUnlocked(false);
    setMgmtPassSession('');
    setDonorPass('');
    setNewMgmtPass('');
  };

  const callApi = async (action: string, payload?: any, managementPassword?: string) => {
    const res = await fetch('/api/cuboid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, managementPassword }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  const loadData = async (silent = false, jobIdOverride?: string | null) => {
    if (!silent) setLoading(true);
    try {
      const targetJobId = jobIdOverride !== undefined ? jobIdOverride : activeJobId;
      const url = targetJobId
        ? `/api/cuboid?jobId=${encodeURIComponent(targetJobId)}`
        : '/api/cuboid';
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load CUBOID monitor');

      if (data.today_dhaka) setTodayDhaka(data.today_dhaka);
      if (data.expected_stock_date) {
        setExpectedDate(data.expected_stock_date);
        setManualDate((prev) => prev || data.expected_stock_date);
        setDeleteDate((prev) => prev || data.expected_stock_date);
      }

      setCloudServer(data.cloud_server || null);
      setPcWorkers(data.pc_workers || []);
      setJobs(data.jobs || []);
      setDailyCoverage(data.daily_coverage || []);
      setMissingDateAlert(data.missing_date_alert || null);
      setCriticalAlerts(data.critical_alerts || []);
      setWarehouses(data.warehouses || []);

      if (!mappingsDirty.current) {
        setMappings(
          (data.mappings || []).map((m: any) => ({
            id: m.id,
            donor_wh_code: m.donor_wh_code || '',
            donor_wh_name: m.donor_wh_name || '',
            system_wh_id: m.system_wh_id || '',
          }))
        );
      }

      if (!testWhCode && data.mappings && data.mappings.length > 0) {
        setTestWhCode(data.mappings[0].donor_wh_code);
      }

      const st: CuboidSettings | null = data.settings;
      if (st && !silent) {
        setIsActive(st.is_active);
        setFetchTime(st.fetch_time || '00:45');
        setTimezone(st.timezone || 'Asia/Dhaka');
        setIsPrevDay(st.is_previous_day_stock);
        setDefaultRunner(st.default_runner || 'AUTO');
        setRetryCount(st.retry_count || 3);
        setFallbackToPc(st.fallback_to_pc_on_error);
        setWaEnabled(st.whatsapp_enabled);
        setWaProvider(st.whatsapp_provider || 'callmebot');
        setWaPhone(st.whatsapp_phone || '');
        setHasWaApiKey(st.has_whatsapp_api_key);
        setWaWebhookUrl(st.whatsapp_webhook_url || '');
        setNotifySuccess(st.notify_on_success);
        setNotifyError(st.notify_on_error);
        setHasCreds(st.has_credentials);
        setMaskedUser(st.masked_user || 'Not set');
        setDonorUrl(st.donor_url || '');
      }

      if (st && !runnerInitialized.current) {
        runnerInitialized.current = true;
        setSelectedRunner(st.default_runner || 'AUTO');
      }

      if (!selectedLogJobId && data.jobs && data.jobs.length > 0) {
        setSelectedLogJobId(data.jobs[0].id);
      }

      if (data.active_job && targetJobId) {
        const aj: CuboidJob = data.active_job;
        setSelectedLogJobId(aj.id);
        if (aj.status === 'done' || aj.status === 'error') {
          setActiveJobId(null);
          if (aj.status === 'done') {
            if (aj.job_type === 'test_scrape' && Array.isArray(aj.result_data)) {
              setTestPreviewData(aj.result_data);
              setTestPreviewTitle(
                `WH [${aj.wh_code}] — ${aj.result_data.length} items extracted via ${
                  aj.claimed_by || 'Runner'
                }`
              );
              showNotice(
                'ok',
                `Live test complete! Fetched ${aj.result_data.length} items from WH [${aj.wh_code}].`
              );
            } else {
              showNotice(
                'ok',
                `CUBOID sync completed! Saved ${aj.records_count} records for ${aj.target_date}.`
              );
            }
          } else {
            showNotice('err', `CUBOID job failed: ${aj.error_message || 'Check live logs below.'}`);
          }
        }
      }
    } catch (err: any) {
      if (!silent) showNotice('err', err.message || 'Failed to load CUBOID monitor.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  const hasRunningJob =
    Boolean(activeJobId) || jobs.some((j) => j.status === 'pending' || j.status === 'running');

  useEffect(() => {
    const pollMs = hasRunningJob ? 2500 : 10000;
    const timer = setInterval(() => {
      loadData(true, activeJobId);
    }, pollMs);
    return () => clearInterval(timer);
  }, [activeJobId, hasRunningJob]);

  const viewedJob: CuboidJob | null =
    jobs.find((j) => j.id === selectedLogJobId) || jobs[0] || null;

  useEffect(() => {
    if (hasRunningJob && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [viewedJob?.logs?.length, hasRunningJob]);

  // Trigger Fetch All or Test Single WH
  const handleTriggerJob = async (
    jobType: 'manual_scrape' | 'test_scrape',
    overrideDate?: string
  ) => {
    const targetDate = overrideDate || manualDate;
    if (jobType === 'manual_scrape' && !targetDate) {
      showNotice('err', 'Please select a target stock date.');
      return;
    }
    if (jobType === 'test_scrape' && !testWhCode) {
      showNotice('err', 'Please select a warehouse to test.');
      return;
    }

    setSubmittingJob(true);
    if (jobType === 'test_scrape') setTestPreviewData(null);

    try {
      const res = await callApi('trigger_job', {
        job_type: jobType,
        target_runner: selectedRunner,
        target_date: targetDate,
        wh_code: jobType === 'test_scrape' ? testWhCode : null,
        show_browser: showBrowser,
      });
      if (res.job?.id) {
        setActiveJobId(res.job.id);
        setSelectedLogJobId(res.job.id);
        setJobs((prev) => [res.job, ...prev].slice(0, 25));
      }
      showNotice('ok', res.message || 'Job queued.');
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to start job.');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleAcknowledgeAlerts = async (jobId?: string) => {
    try {
      await callApi('acknowledge_alerts', jobId ? { job_id: jobId } : {});
      await loadData(true);
      showNotice('ok', 'Alert acknowledged.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleUnlockCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    try {
      const res = await callApi('unlock_credentials', {}, unlockPassInput);
      setDonorUrl(res.credentials?.donor_url || '');
      setDonorUser(res.credentials?.donor_username || '');
      setDonorPass(res.credentials?.donor_password || '');
      setMgmtPassSession(unlockPassInput);
      setCredUnlocked(true);
      setUnlockModalOpen(false);
      setUnlockPassInput('');
      showNotice('ok', 'Credentials unlocked for editing.');
    } catch (err: any) {
      setUnlockError(err.message || 'Incorrect management password.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await callApi(
        'save_settings',
        {
          is_active: isActive,
          fetch_time: fetchTime,
          timezone,
          is_previous_day_stock: isPrevDay,
          default_runner: defaultRunner,
          retry_count: retryCount,
          fallback_to_pc_on_error: fallbackToPc,
          whatsapp_enabled: waEnabled,
          whatsapp_provider: waProvider,
          whatsapp_phone: waPhone,
          whatsapp_api_key: waApiKeyInput,
          whatsapp_webhook_url: waWebhookUrl,
          notify_on_success: notifySuccess,
          notify_on_error: notifyError,
          credentials_unlocked: credUnlocked,
          donor_url: donorUrl,
          donor_username: donorUser,
          donor_password: donorPass,
          new_management_password: newMgmtPass,
        },
        credUnlocked ? mgmtPassSession : undefined
      );
      setWaApiKeyInput('');
      lockCredentials();
      await loadData(false);
      showNotice('ok', res.message || 'Settings saved.');
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setTestingWa(true);
    try {
      const res = await callApi('test_notification', {
        whatsapp_provider: waProvider,
        whatsapp_phone: waPhone,
        whatsapp_api_key: waApiKeyInput,
        whatsapp_webhook_url: waWebhookUrl,
      });
      showNotice('ok', res.message || 'Test notification sent!');
    } catch (err: any) {
      showNotice('err', err.message || 'Notification test failed.');
    } finally {
      setTestingWa(false);
    }
  };

  // Mappings Handlers
  const addMapping = () => {
    mappingsDirty.current = true;
    setMappings((prev) => [
      ...prev,
      { id: `temp-${Date.now()}`, donor_wh_code: '', donor_wh_name: '', system_wh_id: '' },
    ]);
  };

  const updateMapping = (id: string, field: keyof MappingRow, value: string) => {
    mappingsDirty.current = true;
    setMappings((prev) => prev.map((m) => (m.id === id ? { ...m, [field]: value } : m)));
  };

  const removeMapping = (id: string) => {
    mappingsDirty.current = true;
    if (!id.startsWith('temp-')) {
      setRemovedMappingIds((prev) => [...prev, id]);
    }
    setMappings((prev) => prev.filter((m) => m.id !== id));
  };

  const handleSaveMappings = async () => {
    setSavingMappings(true);
    try {
      const res = await callApi('save_mappings', {
        mappings,
        removed_ids: removedMappingIds,
      });
      mappingsDirty.current = false;
      setRemovedMappingIds([]);
      await loadData(false);
      showNotice('ok', res.message || 'Warehouse mappings saved.');
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to save mappings.');
    } finally {
      setSavingMappings(false);
    }
  };

  const handleDeleteStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletingStock(true);
    try {
      const res = await callApi(
        'delete_stock_data',
        { stock_date: deleteDate, wh_code: deleteWhCode },
        deletePassInput
      );
      setDeleteModalOpen(false);
      setDeletePassInput('');
      await loadData(true);
      showNotice('ok', res.message || 'Deleted successfully.');
    } catch (err: any) {
      showNotice('err', err.message || 'Delete failed.');
    } finally {
      setDeletingStock(false);
    }
  };

  const onlinePcs = pcWorkers.filter((w) => w.status === 'online' || w.status === 'busy');
  const cloudIsOnline = cloudServer?.status === 'online' || cloudServer?.status === 'busy';

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 text-slate-800">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Top Header */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              CUBOID Warehouse Automation &amp; Live Monitor
            </h1>
            <p className="text-xs text-slate-500">
              Hybrid Google Cloud + Daily Helper PC sync, live logs, missing-date critical alerts &amp; free WhatsApp notifications
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-bold px-3 py-1.5 rounded-full border ${
                cloudIsOnline
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-rose-100 text-rose-800 border-rose-300'
              }`}
            >
              Cloud VM: {cloudServer?.status?.toUpperCase() || 'OFFLINE'}
            </span>
            <span
              className={`text-xs font-bold px-3 py-1.5 rounded-full border ${
                onlinePcs.length > 0
                  ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
            >
              Office PCs: {onlinePcs.length} Online
            </span>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100"
            >
              DP Setup &amp; Workers
            </Link>
          </div>
        </div>

        {/* Notice Banner */}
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

        {/* CRITICAL ALERT BANNER (Missing Stock Date OR Unacknowledged Failed Sync) */}
        {(missingDateAlert || criticalAlerts.length > 0) && (
          <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase px-2.5 py-1 rounded-full bg-rose-600 text-white">
                  CRITICAL ALERT
                </span>
                <h2 className="text-sm font-extrabold text-rose-950">
                  CUBOID Data Collection Needs Attention
                </h2>
              </div>
              {criticalAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleAcknowledgeAlerts()}
                  className="text-xs font-semibold px-3 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 hover:bg-rose-100"
                >
                  Dismiss Error Alerts ({criticalAlerts.length})
                </button>
              )}
            </div>

            {missingDateAlert && (
              <div className="bg-white border border-rose-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-rose-900">
                  <p className="font-bold">{missingDateAlert.message}</p>
                  <p className="text-rose-700 mt-0.5">
                    Click the button to fetch {missingDateAlert.date} immediately using Google Cloud or an online office PC.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submittingJob || hasRunningJob}
                  onClick={() => {
                    setActiveTab('monitor');
                    setManualDate(missingDateAlert.date);
                    handleTriggerJob('manual_scrape', missingDateAlert.date);
                  }}
                  className="text-xs font-extrabold px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 shrink-0"
                >
                  ⚡ Fetch {missingDateAlert.date} Now
                </button>
              </div>
            )}

            {criticalAlerts.slice(0, 3).map((alertJob) => (
              <div
                key={alertJob.id}
                className="bg-white border border-rose-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-rose-900">
                    Failed {alertJob.job_type.replace('_', ' ')} for {alertJob.target_date || '-'} (
                    {alertJob.claimed_by || alertJob.target_runner})
                  </p>
                  <p className="text-rose-700 mt-0.5 break-words">
                    {alertJob.error_message || 'Unknown error'}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {formatDhakaDateTime(alertJob.updated_at)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('monitor');
                      setSelectedLogJobId(alertJob.id);
                    }}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800"
                  >
                    View Log
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAcknowledgeAlerts(alertJob.id)}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
                  >
                    Acknowledge
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Simplified 2-Tab Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (credUnlocked) lockCredentials();
                setActiveTab('monitor');
              }}
              className={`px-4 py-2 text-sm font-bold rounded-lg ${
                activeTab === 'monitor'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              1. Live Status, Fetch &amp; Logs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className={`px-4 py-2 text-sm font-bold rounded-lg ${
                activeTab === 'setup'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              2. Setup, Mappings &amp; WhatsApp Alerts ({mappings.length} WH)
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadData(false)}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100"
          >
            ↻ Refresh Status
          </button>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            Loading CUBOID Automation Status...
          </div>
        ) : activeTab === 'monitor' ? (
          /* ============================================================= */
          /* TAB 1: LIVE STATUS, MANUAL FETCH & REAL-TIME LOGS             */
          /* ============================================================= */
          <div className="space-y-4">
            {/* Runner Health Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Google Cloud VM Health Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Google Cloud VM (24/7 Auto-Schedule)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Runs automatically every night at <strong>{fetchTime} (GMT+6)</strong>
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full border ${
                      cloudServer?.status === 'online'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : cloudServer?.status === 'busy'
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-rose-100 text-rose-800 border-rose-300'
                    }`}
                  >
                    {cloudServer?.status || 'offline'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Last Heartbeat</span>
                    <strong className="text-slate-800">
                      {formatDhakaDateTime(cloudServer?.last_heartbeat || null)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Last Cloud Sync</span>
                    <strong className="text-slate-800">
                      {cloudServer?.last_sync_date
                        ? `${cloudServer.last_sync_date} (${cloudServer.last_sync_count || 0} rows)`
                        : 'No sync recorded yet'}
                    </strong>
                  </div>
                </div>
                {cloudServer?.last_error && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 break-words">
                    Last Error: {cloudServer.last_error}
                  </p>
                )}
              </div>

              {/* Daily Helper Office PCs Health Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Daily Helper Office PCs (Backup &amp; Local Runner)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Can run CUBOID manually anytime or act as automatic backup if Cloud fails
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full border ${
                      onlinePcs.length > 0
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {onlinePcs.length} / {pcWorkers.length} READY
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {pcWorkers.length === 0 ? (
                    <span className="text-xs text-slate-400">
                      No Daily Helper PC registered yet.
                    </span>
                  ) : (
                    pcWorkers.map((pc) => (
                      <span
                        key={pc.worker_id}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                          pc.status === 'online'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : pc.status === 'busy'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {pc.worker_name} ({pc.status.toUpperCase()})
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Last 7 Days Data Coverage Strip */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase text-slate-600">
                  Last 7 Days Stock Data Coverage (Click any date to fetch)
                </h3>
                <span className="text-[11px] text-slate-400">
                  Expected latest stock date: <strong className="text-slate-700">{expectedDate || '-'}</strong>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {dailyCoverage.map((day) => {
                  const hasData = day.rows > 0;
                  const isExpected = day.date === expectedDate;
                  const isToday = day.date === todayDhaka;
                  const isMissingPast = !hasData && (!isToday || !isPrevDay);

                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setManualDate(day.date)}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        manualDate === day.date
                          ? 'ring-2 ring-indigo-500 border-indigo-400'
                          : ''
                      } ${
                        hasData
                          ? 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-100/70'
                          : isMissingPast
                          ? 'bg-rose-50 border-rose-200 hover:bg-rose-100/70'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-extrabold text-slate-900">
                          {day.date.slice(5)}
                        </span>
                        <span
                          className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                            hasData
                              ? 'bg-emerald-600 text-white'
                              : isMissingPast
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-300 text-slate-700'
                          }`}
                        >
                          {hasData ? 'OK' : isMissingPast ? 'MISSING' : 'WAIT'}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-700 mt-1">
                        {day.rows} items
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {day.warehouses} WH{isExpected ? ' • Expected' : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Unified Fetch & Test Controls */}
            <div className="bg-white border border-indigo-200 rounded-2xl p-4 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-extrabold text-slate-700">Run On:</span>
                  <select
                    value={selectedRunner}
                    onChange={(e) => setSelectedRunner(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border-2 border-indigo-300 bg-indigo-50/40 font-bold text-slate-900 text-xs"
                  >
                    <option value="AUTO">Auto (Google Cloud → Backup Online PC)</option>
                    <option value="CLOUD">
                      Google Cloud VM Only ({cloudServer?.status?.toUpperCase() || 'OFFLINE'})
                    </option>
                    <option value="ANY_PC">
                      Any Online Office PC ({onlinePcs.length} Ready)
                    </option>
                    {pcWorkers.map((pc) => (
                      <option key={pc.worker_id} value={pc.worker_id}>
                        PC: {pc.worker_name} ({pc.status.toUpperCase()})
                      </option>
                    ))}
                  </select>

                  {selectedRunner !== 'CLOUD' && (
                    <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer ml-2">
                      <input
                        type="checkbox"
                        checked={showBrowser}
                        onChange={(e) => setShowBrowser(e.target.checked)}
                      />
                      Show Browser on PC
                    </label>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                >
                  Delete Saved Stock Data...
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Fetch & Save All Mapped Warehouses */}
                <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold">Fetch &amp; Save All Mapped Warehouses</h3>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Scrapes all {mappings.length} mapped CUBOID warehouse(s) and saves stock for the selected date (overwrites existing rows for that date).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      value={manualDate}
                      onChange={(e) => setManualDate(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-xs font-bold text-white"
                    />
                    <button
                      type="button"
                      disabled={submittingJob || hasRunningJob || mappings.length === 0 || !hasCreds}
                      onClick={() => handleTriggerJob('manual_scrape')}
                      className="flex-1 min-w-[160px] py-2 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold disabled:opacity-45"
                    >
                      {hasRunningJob ? 'Running...' : '⚡ Fetch & Save All Now'}
                    </button>
                  </div>
                </div>

                {/* Quick Single Warehouse Test */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Test Single Warehouse Connection
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Verifies CUBOID login and table scraping for one warehouse without modifying database stock.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={testWhCode}
                      onChange={(e) => setTestWhCode(e.target.value)}
                      className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900"
                    >
                      <option value="">-- Select Mapped WH --</option>
                      {mappings.map((m) => (
                        <option key={m.id} value={m.donor_wh_code}>
                          [{m.donor_wh_code}] {m.donor_wh_name || 'Warehouse'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={submittingJob || hasRunningJob || !testWhCode || !hasCreds}
                      onClick={() => handleTriggerJob('test_scrape')}
                      className="py-2 px-4 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-extrabold disabled:opacity-45"
                    >
                      {hasRunningJob ? 'Running...' : 'Test Connection'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Logs & Recent Run History */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              {/* Real-Time Terminal Console */}
              <div className="xl:col-span-8 bg-[#0b101b] border border-slate-700 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-[#151c2c] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
                      Live Execution Console
                    </h3>
                    {viewedJob && (
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {viewedJob.job_type.replace('_', ' ')} • Date: {viewedJob.target_date || '-'}{' '}
                        • Runner: <strong className="text-slate-200">{viewedJob.claimed_by || viewedJob.target_runner}</strong> • Status:{' '}
                        <strong className="uppercase text-slate-200">{viewedJob.status}</strong>
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                    {hasRunningJob ? '● Live Streaming (2.5s)' : 'Idle'}
                  </span>
                </div>

                <div className="p-4 h-72 overflow-y-auto font-mono text-xs space-y-1">
                  {!viewedJob || !Array.isArray(viewedJob.logs) || viewedJob.logs.length === 0 ? (
                    <p className="text-slate-500">
                      No logs yet. Trigger a Test or Fetch above, or select a past run on the right.
                    </p>
                  ) : (
                    viewedJob.logs.map((entry, idx) => {
                      const cls =
                        entry.level === 'err' || /error|failed|❌/i.test(entry.message)
                          ? 'text-rose-400'
                          : entry.level === 'ok' || /success|saved|completed|✅/i.test(entry.message)
                          ? 'text-emerald-400'
                          : entry.level === 'warn' || /warn|retry|⚠️/i.test(entry.message)
                          ? 'text-amber-300'
                          : 'text-slate-200';
                      return (
                        <div key={idx} className={`break-words ${cls}`}>
                          <span className="text-slate-500 mr-2">[{entry.time}]</span>
                          {entry.message}
                        </div>
                      );
                    })
                  )}
                  <div ref={logsEndRef} />
                </div>
              </div>

              {/* Recent Sync Runs History */}
              <div className="xl:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Recent Runs ({jobs.length})
                  </span>
                  <span className="text-[10px] text-slate-500">Click to inspect logs</span>
                </div>
                {jobs.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No runs recorded yet.</div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {jobs.map((j) => {
                      const isSelected = viewedJob?.id === j.id;
                      const badgeCls =
                        j.status === 'done'
                          ? 'bg-emerald-100 text-emerald-800'
                          : j.status === 'error'
                          ? 'bg-rose-100 text-rose-800'
                          : j.status === 'running'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-indigo-100 text-indigo-800';
                      return (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => {
                            setSelectedLogJobId(j.id);
                            if (j.job_type === 'test_scrape' && Array.isArray(j.result_data)) {
                              setTestPreviewData(j.result_data);
                              setTestPreviewTitle(
                                `WH [${j.wh_code}] — ${j.result_data.length} items (${formatDhakaDateTime(
                                  j.created_at
                                )})`
                              );
                            }
                          }}
                          className={`w-full text-left p-3 text-xs transition ${
                            isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {j.job_type === 'test_scrape'
                                ? `Test WH [${j.wh_code}]`
                                : j.job_type === 'scheduled_scrape'
                                ? `Auto Sync (${j.target_date})`
                                : `Manual Sync (${j.target_date})`}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${badgeCls}`}
                            >
                              {j.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5 flex items-center justify-between">
                            <span>{j.claimed_by || j.target_runner}</span>
                            {j.status === 'done' && (
                              <strong className="text-emerald-700">{j.records_count} items</strong>
                            )}
                          </div>
                          {j.error_message && (
                            <p className="text-[10px] text-rose-600 truncate mt-0.5">
                              {j.error_message}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {formatDhakaDateTime(j.created_at)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Live Test Preview Table */}
            {testPreviewData && (
              <div className="bg-white border border-emerald-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-emerald-900">
                    Live Test Preview: {testPreviewTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTestPreviewData(null)}
                    className="text-xs font-bold text-emerald-800 hover:underline"
                  >
                    Close Preview
                  </button>
                </div>
                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 sticky top-0 border-b border-slate-200">
                      <tr>
                        <th className="p-2.5 text-center w-12">#</th>
                        <th className="p-2.5">WH Code</th>
                        <th className="p-2.5">Product Code</th>
                        <th className="p-2.5">Product Name</th>
                        <th className="p-2.5 text-right">Quantity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {testPreviewData.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-2.5 text-center text-slate-400">{idx + 1}</td>
                          <td className="p-2.5 font-mono font-bold">
                            {row.donor_warehouse_code || row.warehouse_code}
                          </td>
                          <td className="p-2.5 font-mono">{row.product_code}</td>
                          <td className="p-2.5 font-semibold text-slate-900">{row.product_name}</td>
                          <td className="p-2.5 text-right font-extrabold text-indigo-700">
                            {row.quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ============================================================= */
          /* TAB 2: SETUP, MAPPINGS & FREE WHATSAPP ALERTS                 */
          /* ============================================================= */
          <div className="space-y-4">
            <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Column: Schedule, Failover & Locked Credentials */}
              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Schedule &amp; Auto-Failover Rules
                    </h3>
                    <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                      />
                      {isActive ? 'Auto-Sync Enabled' : 'Auto-Sync Paused'}
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">
                        Daily Sync Time (GMT+6)
                      </label>
                      <input
                        type="time"
                        value={fetchTime}
                        onChange={(e) => setFetchTime(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Timezone</label>
                      <select
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold bg-white"
                      >
                        <option value="Asia/Dhaka">Asia/Dhaka (GMT+6)</option>
                        <option value="UTC">UTC</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">
                        Default Runner
                      </label>
                      <select
                        value={defaultRunner}
                        onChange={(e) => setDefaultRunner(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold bg-white"
                      >
                        <option value="AUTO">Auto (Cloud VM → Backup PC)</option>
                        <option value="CLOUD">Google Cloud VM Only</option>
                        <option value="ANY_PC">Any Online Office PC</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">
                        Auto-Retries on Timeout
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={retryCount}
                        onChange={(e) => setRetryCount(Number(e.target.value) || 3)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-1 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isPrevDay}
                        onChange={(e) => setIsPrevDay(e.target.checked)}
                      />
                      <span>Save midnight fetch under Previous Day&apos;s stock date (GMT+6)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fallbackToPc}
                        onChange={(e) => setFallbackToPc(e.target.checked)}
                      />
                      <span>
                        If Google Cloud fails after retries, automatically hand off to an online Daily Helper PC
                      </span>
                    </label>
                  </div>
                </div>

                {/* Locked CUBOID Credentials */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        🔒 CUBOID Portal Credentials
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        User: {maskedUser} • {hasCreds ? 'Configured' : 'Not set'}
                      </p>
                    </div>
                    {!credUnlocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUnlockError('');
                          setUnlockPassInput('');
                          setUnlockModalOpen(true);
                        }}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                      >
                        Unlock to Edit
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={lockCredentials}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                      >
                        Lock
                      </button>
                    )}
                  </div>

                  {!credUnlocked ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                      Portal URL, username and password are hidden for security. Click <strong>Unlock to Edit</strong> with your management password.
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">CUBOID Login URL</label>
                        <input
                          type="url"
                          value={donorUrl}
                          onChange={(e) => setDonorUrl(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-600 mb-1">Username / Email</label>
                          <input
                            type="text"
                            value={donorUser}
                            onChange={(e) => setDonorUser(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            required
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-600 mb-1">Password</label>
                          <input
                            type="password"
                            value={donorPass}
                            onChange={(e) => setDonorPass(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-bold text-rose-700 mb-1">
                          Change Management Password (leave blank to keep current)
                        </label>
                        <input
                          type="password"
                          value={newMgmtPass}
                          onChange={(e) => setNewMgmtPass(e.target.value)}
                          placeholder="New management password..."
                          className="w-full px-3 py-2 border border-rose-200 bg-rose-50/40 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Free WhatsApp Alerts */}
              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Free WhatsApp Alert Bot (Success &amp; Error Reports)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Sends instant WhatsApp summary after daily sync or immediate alert on error
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={waEnabled}
                        onChange={(e) => setWaEnabled(e.target.checked)}
                      />
                      {waEnabled ? 'Enabled' : 'Disabled'}
                    </label>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Free Bot Provider</label>
                      <select
                        value={waProvider}
                        onChange={(e) => setWaProvider(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                      >
                        <option value="callmebot">CallMeBot (100% Free Personal WhatsApp API)</option>
                        <option value="webhook">Custom Free Webhook (Telegram / Self-Hosted Bot)</option>
                      </select>
                    </div>

                    {waProvider === 'callmebot' ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-bold text-slate-600 mb-1">
                              WhatsApp Phone (with country code)
                            </label>
                            <input
                              type="text"
                              value={waPhone}
                              onChange={(e) => setWaPhone(e.target.value)}
                              placeholder="e.g., +88017XXXXXXXX"
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-slate-600 mb-1">
                              CallMeBot API Key {hasWaApiKey ? '(leave blank to keep)' : ''}
                            </label>
                            <input
                              type="password"
                              value={waApiKeyInput}
                              onChange={(e) => setWaApiKeyInput(e.target.value)}
                              placeholder={hasWaApiKey ? '•••••••• (Configured)' : 'Paste API Key'}
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950 space-y-1">
                          <p className="font-bold">How to get your Free CallMeBot API Key (30 seconds):</p>
                          <ol className="list-decimal pl-4 space-y-0.5">
                            <li>Save <code>+34 644 71 98 38</code> in your phone contacts as CallMeBot.</li>
                            <li>Send this exact WhatsApp message to that number: <code>I allow callmebot to send me messages</code></li>
                            <li>Copy the API key it replies with and paste it above.</li>
                          </ol>
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">
                          Custom Webhook URL (use <code>{'{message}'}</code> for GET or leave plain for JSON POST)
                        </label>
                        <input
                          type="url"
                          value={waWebhookUrl}
                          onChange={(e) => setWaWebhookUrl(e.target.value)}
                          placeholder="https://api.telegram.org/bot.../sendMessage?chat_id=...&text={message}"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifySuccess}
                          onChange={(e) => setNotifySuccess(e.target.checked)}
                        />
                        Notify on Successful Sync
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifyError}
                          onChange={(e) => setNotifyError(e.target.checked)}
                        />
                        Immediate Alert on Error
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={testingWa}
                        onClick={handleTestWhatsApp}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                      >
                        {testingWa ? 'Sending Test...' : 'Send Test WhatsApp Alert'}
                      </button>
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="flex-1 py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold disabled:opacity-50"
                      >
                        {savingSettings ? 'Saving...' : 'Save All Configuration'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </form>

            {/* Dynamic Warehouse Mappings Table */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Dynamic CUBOID Warehouse Mapping ({mappings.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Link Donor CUBOID Warehouse Codes to your internal system warehouses
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addMapping}
                    className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                  >
                    + Add Mapping
                  </button>
                  <button
                    type="button"
                    disabled={savingMappings}
                    onClick={handleSaveMappings}
                    className="text-xs font-bold px-4 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {savingMappings ? 'Saving...' : 'Save Mappings'}
                  </button>
                </div>
              </div>

              <div className="p-4 overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[650px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <th className="pb-2 pr-3 w-36">Donor WH Code</th>
                      <th className="pb-2 pr-3">Donor WH Name</th>
                      <th className="pb-2 pr-3">Internal System Warehouse</th>
                      <th className="pb-2 w-16 text-center">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mappings.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-400">
                          No mappings configured. Click &ldquo;+ Add Mapping&rdquo; to add one.
                        </td>
                      </tr>
                    ) : (
                      mappings.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 pr-3">
                            <input
                              type="text"
                              value={m.donor_wh_code}
                              onChange={(e) => updateMapping(m.id, 'donor_wh_code', e.target.value)}
                              placeholder="e.g., 117"
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <input
                              type="text"
                              value={m.donor_wh_name}
                              onChange={(e) => updateMapping(m.id, 'donor_wh_name', e.target.value)}
                              placeholder="Warehouse display name"
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <select
                              value={m.system_wh_id}
                              onChange={(e) => updateMapping(m.id, 'system_wh_id', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                            >
                              <option value="">-- Select System WH --</option>
                              {warehouses.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.code ? `[${w.code}] ` : ''}
                                  {w.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeMapping(m.id)}
                              className="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold"
                            >
                              ✕
                            </button>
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
      </div>

      {/* Unlock Credentials Modal */}
      {unlockModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setUnlockModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Unlock CUBOID Credentials</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your management password to view or update login details.
              </p>
            </div>
            <form onSubmit={handleUnlockCredentials} className="space-y-3">
              <input
                type="password"
                value={unlockPassInput}
                onChange={(e) => setUnlockPassInput(e.target.value)}
                placeholder="Management password..."
                autoFocus
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              {unlockError && <p className="text-xs text-rose-600 font-semibold">{unlockError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="text-xs font-bold px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Protected Delete Stock Data Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !deletingStock && setDeleteModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-100">
              <h3 className="text-base font-bold text-rose-950">Delete Saved CUBOID Stock Data</h3>
              <p className="text-xs text-rose-800 mt-0.5">
                Permanently removes fetched rows for a specific date and warehouse.
              </p>
            </div>
            <form onSubmit={handleDeleteStock} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Stock Date</label>
                <input
                  type="date"
                  value={deleteDate}
                  onChange={(e) => setDeleteDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Warehouse</label>
                <select
                  value={deleteWhCode}
                  onChange={(e) => setDeleteWhCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="ALL">ALL Warehouses</option>
                  {mappings.map((m) => (
                    <option key={m.id} value={m.donor_wh_code}>
                      [{m.donor_wh_code}] {m.donor_wh_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-rose-700 mb-1">Management Password *</label>
                <input
                  type="password"
                  value={deletePassInput}
                  onChange={(e) => setDeletePassInput(e.target.value)}
                  placeholder="Enter management password..."
                  required
                  className="w-full px-3 py-2 border border-rose-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingStock}
                  onClick={() => setDeleteModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deletingStock}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                >
                  {deletingStock ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}