'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import SportyDatePicker from '@/app/components/SportyDatePicker';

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
  job_type: 'scheduled_scrape' | 'manual_scrape' | 'test_scrape' | 'excel_upload';
  trigger_source: string;
  target_runner: string;
  claimed_by: string | null;
  status:
    | 'pending'
    | 'running'
    | 'awaiting_review'
    | 'done'
    | 'error'
    | 'cancelled'
    | 'discarded';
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

interface ParsedExcelRow {
  stock_date: string;
  warehouse_code: string;
  warehouse_name: string;
  product_code: string;
  product_name: string;
  quantity: number;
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

function normalizeExcelDate(raw: any): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);

  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    const year = dmy[3];
    const day = p2 > 12 ? p2 : p1;
    const month = p2 > 12 ? p1 : p2;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return str;
}

function groupWarehouseSummary(rows: any[]) {
  const byWh = new Map<
    string,
    { code: string; name: string; itemCount: number; totalQty: number }
  >();
  for (const r of rows || []) {
    const code = String(r.warehouse_code || r.donor_warehouse_code || 'UNKNOWN').trim();
    const name = String(r.warehouse_name || code).trim();
    const qty = Number(r.quantity) || 0;
    if (!byWh.has(code)) {
      byWh.set(code, { code, name, itemCount: 0, totalQty: 0 });
    }
    const entry = byWh.get(code)!;
    entry.itemCount += 1;
    entry.totalQty += qty;
  }
  return Array.from(byWh.values()).sort((a, b) => a.code.localeCompare(b.code));
}

export default function CuboidAutomationPage() {
  const logsEndRef = useRef<HTMLDivElement | null>(null);
  const runnerInitialized = useRef(false);
  const mappingsDirty = useRef(false);
  const openedReviewIds = useRef<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'monitor' | 'setup'>('monitor');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [popupModal, setPopupModal] = useState<{
    title: string;
    text: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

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
  const [stoppingJob, setStoppingJob] = useState<boolean>(false);
  const [testPreviewData, setTestPreviewData] = useState<any[] | null>(null);
  const [testPreviewTitle, setTestPreviewTitle] = useState<string>('');

  // Manual Fetch Review & Save Popup State
  const [reviewJob, setReviewJob] = useState<CuboidJob | null>(null);
  const [reviewSaveDate, setReviewSaveDate] = useState<string>('');
  const [reviewFilterWh, setReviewFilterWh] = useState<string>('ALL');
  const [savingReviewJob, setSavingReviewJob] = useState<boolean>(false);
  const [discardingReviewJob, setDiscardingReviewJob] = useState<boolean>(false);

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

  // Portal Access Vault State (Aligned to Common Master Password)
  const [hasCreds, setHasCreds] = useState<boolean>(false);
  const [maskedUser, setMaskedUser] = useState<string>('Not set');
  const [credUnlocked, setCredUnlocked] = useState<boolean>(false);
  const [masterPassSession, setMasterPassSession] = useState<string>('');
  const [unlockModalOpen, setUnlockModalOpen] = useState<boolean>(false);
  const [unlockPassInput, setUnlockPassInput] = useState<string>('');
  const [unlockError, setUnlockError] = useState<string>('');
  const [donorUrl, setDonorUrl] = useState<string>('');
  const [donorUser, setDonorUser] = useState<string>('');
  const [donorPass, setDonorPass] = useState<string>('');

  // Warehouse Mappings State
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [removedMappingIds, setRemovedMappingIds] = useState<string[]>([]);
  const [savingMappings, setSavingMappings] = useState<boolean>(false);

  // 2-Step Protected Delete Stock Data Modal (Common Master Password)
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteDate, setDeleteDate] = useState<string>('');
  const [deleteWhCode, setDeleteWhCode] = useState<string>('ALL');
  const [deletePassInput, setDeletePassInput] = useState<string>('');
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string>('');
  const [deletePreviewCount, setDeletePreviewCount] = useState<number>(0);
  const [deletePreviewWh, setDeletePreviewWh] = useState<
    { code: string; name: string; count: number }[]
  >([]);
  const [deletingStock, setDeletingStock] = useState<boolean>(false);

  // Excel / CSV Upload Modal
  const [excelModalOpen, setExcelModalOpen] = useState<boolean>(false);
  const [excelFileName, setExcelFileName] = useState<string>('');
  const [excelParsedRows, setExcelParsedRows] = useState<ParsedExcelRow[]>([]);
  const [excelParseError, setExcelParseError] = useState<string>('');
  const [excelOverwriteScope, setExcelOverwriteScope] = useState<'uploaded_wh_only' | 'full_date'>(
    'uploaded_wh_only'
  );
  const [uploadingExcel, setUploadingExcel] = useState<boolean>(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6500);
  };

  const showPopup = (title: string, text: string, type: 'success' | 'error' | 'info' = 'info') => {
    setPopupModal({ title, text, type });
  };

  const lockPortalAccess = () => {
    setCredUnlocked(false);
    setMasterPassSession('');
    setDonorPass('');
  };

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/cuboid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  const openReviewPopupForJob = (job: CuboidJob) => {
    openedReviewIds.current.add(job.id);
    setReviewJob(job);
    setReviewSaveDate(job.target_date || manualDate || expectedDate);
    setReviewFilterWh('ALL');
  };

  const loadData = async (silent = false, jobIdOverride?: string | null) => {
    if (!silent) setLoading(true);
    try {
      const targetJobId = jobIdOverride !== undefined ? jobIdOverride : activeJobId;
      const url = targetJobId
        ? `/api/cuboid?jobId=${encodeURIComponent(targetJobId)}`
        : '/api/cuboid';
      const res = await fetch(url, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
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
      const fetchedJobs: CuboidJob[] = data.jobs || [];
      setJobs(fetchedJobs);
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

      if (!selectedLogJobId && fetchedJobs.length > 0) {
        setSelectedLogJobId(fetchedJobs[0].id);
      }

      if (data.active_job && targetJobId) {
        const aj: CuboidJob = data.active_job;
        setSelectedLogJobId(aj.id);

        if (aj.status === 'awaiting_review') {
          setActiveJobId(null);
          if (!openedReviewIds.current.has(aj.id)) {
            openReviewPopupForJob(aj);
          }
        } else if (
          aj.status === 'done' ||
          aj.status === 'error' ||
          aj.status === 'cancelled' ||
          aj.status === 'discarded'
        ) {
          setActiveJobId(null);
          if (aj.status === 'done') {
            if (aj.job_type === 'test_scrape' && Array.isArray(aj.result_data)) {
              setTestPreviewData(aj.result_data);
              setTestPreviewTitle(
                `WH [${aj.wh_code}] — ${aj.result_data.length} items extracted via ${
                  aj.claimed_by || 'Runner'
                }`
              );
              showPopup(
                'Live Test Complete',
                `Fetched ${aj.result_data.length} items from WH [${aj.wh_code}] via ${
                  aj.claimed_by || 'Runner'
                }. Scroll down to inspect the preview table.`,
                'success'
              );
            } else {
              showPopup(
                'CUBOID Sync Completed',
                `Saved ${aj.records_count} records for ${aj.target_date}.`,
                'success'
              );
            }
          } else if (aj.status === 'cancelled') {
            showPopup('Process Stopped', 'CUBOID extraction was stopped manually.', 'info');
          } else if (aj.status === 'error') {
            showPopup(
              'CUBOID Job Failed',
              aj.error_message || 'Extraction failed. Check Live Execution Console for details.',
              'error'
            );
          }
        }
      }
    } catch (err: any) {
      if (!silent) showPopup('Load Failed', err.message || 'Failed to load CUBOID monitor.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  const runningJobObj =
    jobs.find((j) => j.id === activeJobId && (j.status === 'pending' || j.status === 'running')) ||
    jobs.find((j) => j.status === 'pending' || j.status === 'running') ||
    null;

  const hasRunningJob = Boolean(runningJobObj) || Boolean(activeJobId);
  const pendingReviewJobs = jobs.filter((j) => j.status === 'awaiting_review');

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

  const handleTriggerJob = async (
    jobType: 'manual_scrape' | 'test_scrape',
    overrideDate?: string
  ) => {
    const targetDate = overrideDate || manualDate;
    if (jobType === 'manual_scrape' && !targetDate) {
      showPopup('Date Required', 'Please select a target stock date first.', 'info');
      return;
    }
    if (jobType === 'test_scrape' && !testWhCode) {
      showPopup('Warehouse Required', 'Please select a warehouse to test.', 'info');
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
      showNotice('ok', res.message || 'Job started.');
    } catch (err: any) {
      showPopup('Cannot Start Job', err.message || 'Failed to start job.', 'error');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleStopRunningJob = async () => {
    setStoppingJob(true);
    try {
      const targetId = runningJobObj?.id || activeJobId || '';
      const res = await callApi('stop_job', { job_id: targetId });
      setActiveJobId(null);
      await loadData(true, null);
      showPopup('Stop Signal Sent', res.message || 'Process stopped.', 'info');
    } catch (err: any) {
      showPopup('Stop Failed', err.message || 'Could not stop process.', 'error');
    } finally {
      setStoppingJob(false);
    }
  };

  const handleConfirmSaveReview = async () => {
    if (!reviewJob) return;
    if (!reviewSaveDate) {
      showPopup('Date Required', 'Please select a valid target stock date before saving.', 'error');
      return;
    }
    setSavingReviewJob(true);
    try {
      const res = await callApi('commit_manual_job', {
        job_id: reviewJob.id,
        target_date: reviewSaveDate,
      });
      setReviewJob(null);
      await loadData(true);
      showPopup(
        'Data Saved Successfully!',
        res.message || `Saved ${res.count} records for ${reviewSaveDate}.`,
        'success'
      );
    } catch (err: any) {
      showPopup('Save Failed', err.message || 'Failed to save extracted data.', 'error');
    } finally {
      setSavingReviewJob(false);
    }
  };

  const handleDiscardReview = async () => {
    if (!reviewJob) return;
    setDiscardingReviewJob(true);
    try {
      const res = await callApi('discard_manual_job', { job_id: reviewJob.id });
      setReviewJob(null);
      await loadData(true);
      showNotice('ok', res.message || 'Preview discarded.');
    } catch (err: any) {
      showPopup('Error', err.message || 'Failed to discard.', 'error');
    } finally {
      setDiscardingReviewJob(false);
    }
  };

  const handleAcknowledgeAlerts = async (jobId?: string) => {
    try {
      await callApi('acknowledge_alerts', jobId ? { job_id: jobId } : {});
      await loadData(true);
      showNotice('ok', 'Alert acknowledged.');
    } catch (err: any) {
      showPopup('Error', err.message, 'error');
    }
  };

  const handleUnlockPortalAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    try {
      const res = await callApi('unlock_credentials', {}, unlockPassInput);
      setDonorUrl(res.credentials?.donor_url || '');
      setDonorUser(res.credentials?.donor_username || '');
      setDonorPass(res.credentials?.donor_password || '');
      setMasterPassSession(unlockPassInput);
      setCredUnlocked(true);
      setUnlockModalOpen(false);
      setUnlockPassInput('');
      showNotice('ok', 'Portal access unlocked for editing.');
    } catch (err: any) {
      setUnlockError(err.message || 'Incorrect Common Master Password.');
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
        },
        credUnlocked ? masterPassSession : undefined
      );
      setWaApiKeyInput('');
      lockPortalAccess();
      await loadData(false);
      showPopup('Settings Saved', res.message || 'Automation settings updated.', 'success');
    } catch (err: any) {
      showPopup('Save Error', err.message || 'Failed to save settings.', 'error');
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
      showPopup('WhatsApp Test Sent', res.message || 'Test notification delivered!', 'success');
    } catch (err: any) {
      showPopup('WhatsApp Test Failed', err.message || 'Notification test failed.', 'error');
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
      showPopup('Mappings Saved', res.message || 'Warehouse mappings updated.', 'success');
    } catch (err: any) {
      showPopup('Save Failed', err.message || 'Failed to save mappings.', 'error');
    } finally {
      setSavingMappings(false);
    }
  };

  // 2-Step Protected Delete Handlers (Common Master Password)
  const openDeleteModal = () => {
    setDeleteStep(1);
    setDeletePassInput('');
    setDeleteConfirmText('');
    setDeleteError('');
    setDeletePreviewCount(0);
    setDeletePreviewWh([]);
    setDeleteDate((prev) => prev || manualDate || expectedDate);
    setDeleteModalOpen(true);
  };

  const handleDeleteStep1Verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    setDeletingStock(true);
    try {
      const res = await callApi(
        'verify_delete_step1',
        { stock_date: deleteDate, wh_code: deleteWhCode },
        deletePassInput
      );
      setDeletePreviewCount(res.total_rows || 0);
      setDeletePreviewWh(res.warehouse_breakdown || []);
      setDeleteStep(2);
    } catch (err: any) {
      const msg = err.message || 'Incorrect Common Master Password!';
      setDeleteError(msg);
      showPopup('Verification Failed', msg, 'error');
    } finally {
      setDeletingStock(false);
    }
  };

  const handleDeleteStep2Execute = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE in uppercase to confirm.');
      return;
    }
    setDeletingStock(true);
    try {
      const res = await callApi(
        'delete_stock_data',
        {
          stock_date: deleteDate,
          wh_code: deleteWhCode,
          confirm_text: deleteConfirmText,
        },
        deletePassInput
      );
      setDeleteModalOpen(false);
      setDeletePassInput('');
      setDeleteConfirmText('');
      await loadData(true);
      showPopup('Deleted Successfully', res.message || 'Records permanently deleted.', 'success');
    } catch (err: any) {
      const msg = err.message || 'Delete failed.';
      setDeleteError(msg);
      showPopup('Delete Failed', msg, 'error');
    } finally {
      setDeletingStock(false);
    }
  };

  // Excel / CSV Template Download & Parser
  const handleDownloadDemoExcel = () => {
    const sampleDate = manualDate || expectedDate || '2026-12-01';
    const sampleWhs =
      mappings.length > 0
        ? mappings.slice(0, 3)
        : [
            { donor_wh_code: '117', donor_wh_name: 'Acted WH _ RC, Kutupalong' },
            { donor_wh_code: '118', donor_wh_name: 'Acted WH _ Camp 4' },
          ];

    const demoRows = sampleWhs.map((m, idx) => ({
      Date: sampleDate,
      'Warehouse Code': m.donor_wh_code,
      'Warehouse Name': m.donor_wh_name || m.donor_wh_code,
      'Product Code': idx === 0 ? 'NFI-001' : idx === 1 ? 'NFI-002' : 'LPG-012',
      'Product Name':
        idx === 0 ? 'Tarpaulin Sheet' : idx === 1 ? 'Sleeping Mat' : 'LPG Cylinder 12KG',
      Quantity: idx === 0 ? 150 : idx === 1 ? 85 : 240,
    }));

    const ws = XLSX.utils.json_to_sheet(demoRows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 16 },
      { wch: 30 },
      { wch: 16 },
      { wch: 32 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CUBOID_Stock');
    XLSX.writeFile(wb, `CUBOID_Stock_Template_${sampleDate}.xlsx`);
    showNotice('ok', 'Demo Excel template downloaded!');
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setExcelParseError('');
    setExcelParsedRows([]);
    if (!file) {
      setExcelFileName('');
      return;
    }

    setExcelFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheetName = wb.SheetNames[0];
      if (!firstSheetName) throw new Error('Uploaded workbook has no sheets.');

      const ws = wb.Sheets[firstSheetName];
      const jsonRows: Record<string, any>[] = XLSX.utils.sheet_to_json(ws, { defval: '' });
      if (jsonRows.length === 0) {
        throw new Error('The Excel/CSV file is empty.');
      }

      const pickCol = (row: Record<string, any>, candidates: string[]) => {
        for (const key of Object.keys(row)) {
          const norm = key.toLowerCase().replace(/[^a-z0-9]+/g, '');
          if (candidates.includes(norm)) return row[key];
        }
        return '';
      };

      const parsed: ParsedExcelRow[] = [];
      let skipped = 0;

      for (const row of jsonRows) {
        const rawDate = pickCol(row, ['date', 'stockdate', 'recorddate', 'dt']);
        const whCode = String(
          pickCol(row, ['warehousecode', 'donorwhcode', 'whcode', 'warehouseid', 'wh'])
        ).trim();
        const whName = String(
          pickCol(row, ['warehousename', 'donorwhname', 'whname'])
        ).trim();
        const prodCode = String(
          pickCol(row, ['productcode', 'itemcode', 'code', 'pcode', 'sku'])
        ).trim();
        const prodName = String(
          pickCol(row, ['productname', 'itemname', 'product', 'description', 'pname'])
        ).trim();
        const rawQty = pickCol(row, [
          'quantity',
          'productquantity',
          'qty',
          'regularqty',
          'stock',
          'balance',
        ]);

        const stockDate = normalizeExcelDate(rawDate) || manualDate || expectedDate;
        const qtyNum = parseFloat(String(rawQty).replace(/,/g, '').trim());

        if (
          !stockDate ||
          !/^\d{4}-\d{2}-\d{2}$/.test(stockDate) ||
          !whCode ||
          !prodCode ||
          !Number.isFinite(qtyNum)
        ) {
          skipped++;
          continue;
        }

        parsed.push({
          stock_date: stockDate,
          warehouse_code: whCode,
          warehouse_name: whName || whCode,
          product_code: prodCode,
          product_name: prodName || prodCode,
          quantity: qtyNum,
        });
      }

      if (parsed.length === 0) {
        throw new Error(
          'Could not read valid rows. Ensure columns are: Date, Warehouse Code, Product Code, Product Name, Quantity.'
        );
      }

      setExcelParsedRows(parsed);
      if (skipped > 0) {
        setExcelParseError(
          `Parsed ${parsed.length} valid row(s). (${skipped} incomplete row(s) skipped.)`
        );
      }
    } catch (err: any) {
      setExcelParseError(err.message || 'Failed to parse Excel/CSV file.');
    }
  };

  const handleConfirmExcelUpload = async () => {
    if (excelParsedRows.length === 0) return;
    setUploadingExcel(true);
    try {
      const res = await callApi('upload_excel_stock', {
        rows: excelParsedRows,
        overwrite_scope: excelOverwriteScope,
      });
      setExcelModalOpen(false);
      setExcelFileName('');
      setExcelParsedRows([]);
      setExcelParseError('');
      await loadData(true);
      showPopup('Excel Upload Successful!', res.message || 'Stock data uploaded.', 'success');
    } catch (err: any) {
      showPopup('Upload Failed', err.message || 'Failed to save uploaded data.', 'error');
    } finally {
      setUploadingExcel(false);
    }
  };

  const onlinePcs = pcWorkers.filter((w) => w.status === 'online' || w.status === 'busy');
  const cloudIsOnline = cloudServer?.status === 'online' || cloudServer?.status === 'busy';

  const reviewRows = Array.isArray(reviewJob?.result_data) ? reviewJob!.result_data : [];
  const reviewWhSummary = groupWarehouseSummary(reviewRows);
  const filteredReviewRows =
    reviewFilterWh === 'ALL'
      ? reviewRows
      : reviewRows.filter(
          (r) => String(r.warehouse_code || r.donor_warehouse_code) === reviewFilterWh
        );

  const excelWhSummary = groupWarehouseSummary(excelParsedRows);
  const excelDatesFound = Array.from(new Set(excelParsedRows.map((r) => r.stock_date))).sort();

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base md:text-xl font-black tracking-tight truncate">
              CUBOID Warehouse Automation &amp; Live Monitor
            </h1>
            <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
              Hybrid Google Cloud + Daily Helper PC sync, live logs, Excel backup upload &amp; free
              WhatsApp alerts
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${
                cloudIsOnline
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                  : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
              }`}
            >
              Cloud VM: {cloudServer?.status?.toUpperCase() || 'OFFLINE'}
            </span>
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${
                onlinePcs.length > 0
                  ? 'bg-indigo-500/25 text-indigo-100 border-indigo-400/40'
                  : 'bg-white/10 text-slate-300 border-white/20'
              }`}
            >
              Office PCs: {onlinePcs.length} Online
            </span>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25 transition"
            >
              DP Setup &amp; Workers
            </Link>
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

        {/* PENDING REVIEW & SAVE BANNER */}
        {pendingReviewJobs.length > 0 && (
          <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-emerald-950">
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-600 text-white mr-2">
                READY TO SAVE
              </span>
              <strong>
                Extracted {pendingReviewJobs[0].records_count} items for{' '}
                {pendingReviewJobs[0].target_date}
              </strong>{' '}
              ({pendingReviewJobs[0].claimed_by || 'Runner'}) — waiting for your review &amp; Save
              confirmation.
            </div>
            <button
              type="button"
              onClick={() => openReviewPopupForJob(pendingReviewJobs[0])}
              className="text-xs font-extrabold px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
            >
              Open Review &amp; Save Popup
            </button>
          </div>
        )}

        {/* CRITICAL ALERT BANNER */}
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
                  className="text-xs font-semibold px-3 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 cursor-pointer"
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
                    Fetch live from CUBOID or upload an Excel/CSV sheet to fill{' '}
                    {missingDateAlert.date}.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={submittingJob || hasRunningJob}
                    onClick={() => {
                      setActiveTab('monitor');
                      setManualDate(missingDateAlert.date);
                      handleTriggerJob('manual_scrape', missingDateAlert.date);
                    }}
                    className="text-xs font-extrabold px-3.5 py-2 rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                  >
                    ⚡ Fetch {missingDateAlert.date}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualDate(missingDateAlert.date);
                      setExcelModalOpen(true);
                    }}
                    className="text-xs font-bold px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                  >
                    📤 Upload Excel
                  </button>
                </div>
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
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                  >
                    View Log
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAcknowledgeAlerts(alertJob.id)}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Acknowledge
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 2-Tab Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (credUnlocked) lockPortalAccess();
                setActiveTab('monitor');
              }}
              className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                activeTab === 'monitor'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              1. Live Status, Fetch &amp; Logs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
                activeTab === 'setup'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              2. Setup, Mappings &amp; WhatsApp Alerts ({mappings.length} WH)
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadData(false)}
            className="text-xs font-bold px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
          >
            ↻ Refresh Status
          </button>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm font-bold text-slate-500">
            Loading CUBOID Automation Status...
          </div>
        ) : activeTab === 'monitor' ? (
          /* ============================================================= */
          /* TAB 1: LIVE STATUS, FETCH, EXCEL UPLOAD & LOGS                */
          /* ============================================================= */
          <div className="space-y-4">
            {/* Runner Health Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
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
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5 break-words">
                    Last Error: {cloudServer.last_error}
                  </p>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      Daily Helper Office PCs (Backup &amp; Local Runner)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Run CUBOID manually anytime or act as automatic backup if Cloud fails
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
                <h3 className="text-xs font-black uppercase text-slate-600">
                  Last 7 Days Stock Data Coverage (Click any date to select)
                </h3>
                <span className="text-[11px] text-slate-400">
                  Expected latest stock date:{' '}
                  <strong className="text-slate-700">{expectedDate || '-'}</strong>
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
                      onClick={() => {
                        setManualDate(day.date);
                        setDeleteDate(day.date);
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        manualDate === day.date ? 'ring-2 ring-indigo-500 border-indigo-400' : ''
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
                      <p className="text-[11px] font-bold text-slate-700 mt-1">{day.rows} items</p>
                      <p className="text-[10px] text-slate-500">
                        {day.warehouses} WH{isExpected ? ' • Expected' : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Unified Fetch, Stop, Excel Upload & Delete Controls */}
            <div className="bg-white border border-indigo-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-black text-slate-700">Run On:</span>
                  <select
                    value={selectedRunner}
                    onChange={(e) => setSelectedRunner(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border-2 border-indigo-300 bg-indigo-50/40 font-bold text-slate-900 text-xs cursor-pointer"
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
                    <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer ml-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={showBrowser}
                        onChange={(e) => setShowBrowser(e.target.checked)}
                      />
                      Show Browser on PC
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setExcelParseError('');
                      setExcelModalOpen(true);
                    }}
                    className="text-xs font-bold px-3.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                  >
                    📤 Upload Missing Data (Excel / CSV)
                  </button>
                  <button
                    type="button"
                    onClick={openDeleteModal}
                    className="text-xs font-bold px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                  >
                    🗑 Delete Saved Stock Data...
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Manual Fetch All (Dedicated Spacious Row for SportyDatePicker) */}
                <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-col justify-between gap-3.5">
                  <div>
                    <h3 className="text-sm font-black">
                      Fetch All Mapped Warehouses (Review &amp; Save)
                    </h3>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Extracts all {mappings.length} mapped CUBOID warehouse(s) and opens a
                      confirmation popup with warehouse breakdown before saving to database.
                    </p>
                  </div>

                  {/* Full-width SportyDatePicker + Full-width Action Button */}
                  <div className="space-y-2.5 text-slate-900">
                    <SportyDatePicker
                      value={manualDate}
                      onChange={setManualDate}
                      compact
                    />
                    {hasRunningJob ? (
                      <button
                        type="button"
                        disabled={stoppingJob}
                        onClick={handleStopRunningJob}
                        className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                      >
                        {stoppingJob ? 'Stopping...' : '⏹ Stop Extraction'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submittingJob || mappings.length === 0 || !hasCreds}
                        onClick={() => handleTriggerJob('manual_scrape')}
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black disabled:opacity-45 cursor-pointer"
                      >
                        {submittingJob ? 'Starting...' : '⚡ Fetch All & Review'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Single Warehouse Test */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3.5">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      Test Single Warehouse Connection
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Verifies login and table scraping for one warehouse without modifying
                      database stock.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    <select
                      value={testWhCode}
                      onChange={(e) => setTestWhCode(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border-2 border-slate-300 text-xs font-bold text-slate-900 cursor-pointer"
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
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-black disabled:opacity-45 cursor-pointer"
                    >
                      {hasRunningJob ? 'Running...' : 'Test Connection'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Logs & Recent Run History */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className="xl:col-span-8 bg-[#0b101b] border border-slate-700 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-[#151c2c] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
                      Live Execution Console
                    </h3>
                    {viewedJob && (
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {viewedJob.job_type.replace('_', ' ')} • Date: {viewedJob.target_date || '-'}{' '}
                        • Runner:{' '}
                        <strong className="text-slate-200">
                          {viewedJob.claimed_by || viewedJob.target_runner}
                        </strong>{' '}
                        • Status:{' '}
                        <strong className="uppercase text-slate-200">{viewedJob.status}</strong>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {hasRunningJob && (
                      <button
                        type="button"
                        disabled={stoppingJob}
                        onClick={handleStopRunningJob}
                        className="text-[10px] font-extrabold px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                      >
                        ⏹ Stop
                      </button>
                    )}
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                      {hasRunningJob ? '● Live Streaming (2.5s)' : 'Idle'}
                    </span>
                  </div>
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
                          : entry.level === 'warn' ||
                            /warn|retry|stop|discard|⚠️/i.test(entry.message)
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

              <div className="xl:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Recent Runs ({jobs.length})
                  </span>
                  <span className="text-[10px] text-slate-500">Click to inspect logs</span>
                </div>
                {jobs.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No runs recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {jobs.map((j) => {
                      const isSelected = viewedJob?.id === j.id;
                      const badgeCls =
                        j.status === 'done'
                          ? 'bg-emerald-100 text-emerald-800'
                          : j.status === 'awaiting_review'
                          ? 'bg-sky-100 text-sky-800'
                          : j.status === 'error'
                          ? 'bg-rose-100 text-rose-800'
                          : j.status === 'cancelled' || j.status === 'discarded'
                          ? 'bg-slate-200 text-slate-700'
                          : j.status === 'running'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-indigo-100 text-indigo-800';
                      return (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => {
                            setSelectedLogJobId(j.id);
                            if (j.status === 'awaiting_review') {
                              openReviewPopupForJob(j);
                            } else if (
                              j.job_type === 'test_scrape' &&
                              Array.isArray(j.result_data)
                            ) {
                              setTestPreviewData(j.result_data);
                              setTestPreviewTitle(
                                `WH [${j.wh_code}] — ${j.result_data.length} items (${formatDhakaDateTime(
                                  j.created_at
                                )})`
                              );
                            }
                          }}
                          className={`w-full text-left p-3 text-xs transition cursor-pointer ${
                            isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {j.job_type === 'test_scrape'
                                ? `Test WH [${j.wh_code}]`
                                : j.job_type === 'excel_upload'
                                ? `Excel Upload (${j.target_date})`
                                : j.job_type === 'scheduled_scrape'
                                ? `Auto Sync (${j.target_date})`
                                : `Manual Fetch (${j.target_date})`}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${badgeCls}`}
                            >
                              {j.status === 'awaiting_review' ? 'REVIEW' : j.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5 flex items-center justify-between">
                            <span>{j.claimed_by || j.target_runner}</span>
                            {(j.status === 'done' || j.status === 'awaiting_review') && (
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
                    className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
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
              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h3 className="text-sm font-black text-slate-900">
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
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Timezone</label>
                      <select
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white cursor-pointer"
                      >
                        <option value="Asia/Dhaka">Asia/Dhaka (GMT+6)</option>
                        <option value="UTC">UTC</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Default Runner</label>
                      <select
                        value={defaultRunner}
                        onChange={(e) => setDefaultRunner(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white cursor-pointer"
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
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold"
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
                        If Google Cloud fails after retries, automatically hand off to an online
                        Daily Helper PC
                      </span>
                    </label>
                  </div>
                </div>

                {/* Locked Portal Access Settings (No "CUBOID Portal Credentials" title & No Master Password Change) */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        🔒 Portal Access Configuration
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
                        className="text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                      >
                        Unlock to Edit
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={lockPortalAccess}
                        className="text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Lock
                      </button>
                    )}
                  </div>

                  {!credUnlocked ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                      Portal URL, username and password are hidden for security. Click{' '}
                      <strong>Unlock to Edit</strong> with your{' '}
                      <strong>Common Master Password</strong>.
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">
                          Portal Login URL
                        </label>
                        <input
                          type="url"
                          value={donorUrl}
                          onChange={(e) => setDonorUrl(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-600 mb-1">
                            Username / Email
                          </label>
                          <input
                            type="text"
                            value={donorUser}
                            onChange={(e) => setDonorUser(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                            required
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-600 mb-1">Password</label>
                          <input
                            type="password"
                            value={donorPass}
                            onChange={(e) => setDonorPass(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                        Note: To change the centralized <strong>Common Master Password</strong>,
                        visit{' '}
                        <Link
                          href="/settings/database"
                          className="font-bold text-indigo-700 hover:underline"
                        >
                          Database Management
                        </Link>
                        .
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Free WhatsApp Alerts */}
              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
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
                      <label className="block font-bold text-slate-600 mb-1">
                        Free Bot Provider
                      </label>
                      <select
                        value={waProvider}
                        onChange={(e) => setWaProvider(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold cursor-pointer"
                      >
                        <option value="callmebot">
                          CallMeBot (100% Free Personal WhatsApp API)
                        </option>
                        <option value="webhook">
                          Custom Free Webhook (Telegram / Self-Hosted Bot)
                        </option>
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
                              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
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
                              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                            />
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950 space-y-1">
                          <p className="font-bold">
                            How to get your Free CallMeBot API Key (30 seconds):
                          </p>
                          <ol className="list-decimal pl-4 space-y-0.5">
                            <li>
                              Save <code>+34 644 71 98 38</code> in your phone contacts as
                              CallMeBot.
                            </li>
                            <li>
                              Send this exact WhatsApp message to that number:{' '}
                              <code>I allow callmebot to send me messages</code>
                            </li>
                            <li>Copy the API key it replies with and paste it above.</li>
                          </ol>
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">
                          Custom Webhook URL (use <code>{'{message}'}</code> for GET or plain URL
                          for JSON POST)
                        </label>
                        <input
                          type="url"
                          value={waWebhookUrl}
                          onChange={(e) => setWaWebhookUrl(e.target.value)}
                          placeholder="https://api.telegram.org/bot.../sendMessage?chat_id=...&text={message}"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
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
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                      >
                        {testingWa ? 'Sending Test...' : 'Send Test WhatsApp Alert'}
                      </button>
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="flex-1 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black disabled:opacity-50 cursor-pointer"
                      >
                        {savingSettings ? 'Saving...' : 'Save All Configuration'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </form>

            {/* Dynamic Warehouse Mappings */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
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
                    className="text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                  >
                    + Add Mapping
                  </button>
                  <button
                    type="button"
                    disabled={savingMappings}
                    onClick={handleSaveMappings}
                    className="text-xs font-bold px-4 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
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
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold cursor-pointer"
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
                              className="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold cursor-pointer"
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

      {/* ================================================================= */}
      {/* MODAL 1: EXTRACTION COMPLETE — REVIEW & SAVE POPUP                */}
      {/* ================================================================= */}
      {reviewJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => !savingReviewJob && !discardingReviewJob && setReviewJob(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-200 flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-600 text-white">
                  EXTRACTION SUCCESSFUL • REVIEW BEFORE SAVING
                </span>
                <h3 className="text-base font-extrabold text-emerald-950 mt-1">
                  Extracted {reviewRows.length} Stock Record(s) Across {reviewWhSummary.length}{' '}
                  Warehouse(s)
                </h3>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Extracted via <strong>{reviewJob.claimed_by || 'Runner'}</strong>. Review the
                  warehouse summary below and click <strong>Save to Database</strong> to commit.
                </p>
              </div>
              <button
                type="button"
                disabled={savingReviewJob || discardingReviewJob}
                onClick={() => setReviewJob(null)}
                className="text-emerald-800 font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="max-w-sm">
                  <SportyDatePicker
                    label="Save Under Stock Date (GMT+6)"
                    value={reviewSaveDate}
                    onChange={setReviewSaveDate}
                    compact
                  />
                </div>
                <p className="text-[11px] text-amber-800 font-semibold">
                  Existing records for {reviewSaveDate || 'this date'} will be overwritten on save.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-slate-800 uppercase text-[11px]">
                    Extracted Warehouse Breakdown (Click any warehouse to filter items)
                  </h4>
                  {reviewFilterWh !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setReviewFilterWh('ALL')}
                      className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Show All Warehouses
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {reviewWhSummary.map((wh) => (
                    <button
                      key={wh.code}
                      type="button"
                      onClick={() =>
                        setReviewFilterWh((prev) => (prev === wh.code ? 'ALL' : wh.code))
                      }
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        reviewFilterWh === wh.code
                          ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-400'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-extrabold text-indigo-700">
                          WH [{wh.code}]
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          {wh.itemCount} items
                        </span>
                      </div>
                      <p className="font-bold text-slate-900 truncate mt-0.5">{wh.name}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Total Qty: <strong>{wh.totalQty.toLocaleString()}</strong>
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 font-bold text-slate-700 flex items-center justify-between">
                  <span>
                    Extracted Items ({filteredReviewRows.length}
                    {reviewFilterWh !== 'ALL' ? ` in WH ${reviewFilterWh}` : ' total'})
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-50 sticky top-0 border-b border-slate-200">
                      <tr>
                        <th className="p-2 w-10 text-center">#</th>
                        <th className="p-2">WH</th>
                        <th className="p-2">Product Code</th>
                        <th className="p-2">Product Name</th>
                        <th className="p-2 text-right">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredReviewRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-2 text-center text-slate-400">{idx + 1}</td>
                          <td className="p-2 font-mono font-bold">
                            {row.warehouse_code || row.donor_warehouse_code}
                          </td>
                          <td className="p-2 font-mono">{row.product_code}</td>
                          <td className="p-2 font-semibold text-slate-900">{row.product_name}</td>
                          <td className="p-2 text-right font-extrabold text-indigo-700">
                            {row.quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={savingReviewJob || discardingReviewJob}
                onClick={handleDiscardReview}
                className="text-xs font-bold px-4 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
              >
                {discardingReviewJob ? 'Discarding...' : 'Discard (Do Not Save)'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingReviewJob || discardingReviewJob}
                  onClick={() => setReviewJob(null)}
                  className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                >
                  Close for Now
                </button>
                <button
                  type="button"
                  disabled={savingReviewJob || discardingReviewJob || !reviewSaveDate}
                  onClick={handleConfirmSaveReview}
                  className="text-xs font-extrabold px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {savingReviewJob
                    ? 'Saving to Database...'
                    : `✅ Save ${reviewRows.length} Records (${reviewSaveDate})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: EXCEL / CSV MISSING DATE UPLOAD + DEMO TEMPLATE          */}
      {/* ================================================================= */}
      {excelModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => !uploadingExcel && setExcelModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-indigo-50 border-b border-indigo-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-indigo-950">
                  Upload Missing Date Stock via Excel / CSV
                </h3>
                <p className="text-xs text-indigo-800 mt-0.5">
                  Download the simple demo Excel sheet, fill in Date, Warehouse Code, Product Code,
                  Product Name &amp; Quantity, then upload here.
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingExcel}
                onClick={() => setExcelModalOpen(false)}
                className="text-indigo-800 font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <p className="font-bold text-slate-900">Step 1: Download Demo Excel Sheet</p>
                  <p className="text-[11px] text-slate-500">
                    Columns: <code>Date</code>, <code>Warehouse Code</code>,{' '}
                    <code>Warehouse Name</code>, <code>Product Code</code>,{' '}
                    <code>Product Name</code>, <code>Quantity</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadDemoExcel}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0 cursor-pointer"
                >
                  ⬇ Download Demo Excel (.xlsx)
                </button>
              </div>

              <div className="space-y-2">
                <label className="block font-bold text-slate-800">
                  Step 2: Choose Filled Excel (.xlsx, .xls) or CSV File
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileSelected}
                  className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 border border-slate-300 rounded-xl p-2 bg-white"
                />
                {excelFileName && (
                  <p className="text-[11px] text-slate-500">Selected file: {excelFileName}</p>
                )}
                {excelParseError && (
                  <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    {excelParseError}
                  </p>
                )}
              </div>

              {excelParsedRows.length > 0 && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
                    <p className="font-extrabold">
                      Ready to Upload: {excelParsedRows.length} row(s) • Dates:{' '}
                      {excelDatesFound.join(', ')} • {excelWhSummary.length} Warehouse(s)
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {excelWhSummary.map((w) => (
                        <span
                          key={w.code}
                          className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-emerald-200"
                        >
                          WH [{w.code}]: {w.itemCount} items
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <span className="font-bold text-slate-700">If date already has data:</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="excelScope"
                        checked={excelOverwriteScope === 'uploaded_wh_only'}
                        onChange={() => setExcelOverwriteScope('uploaded_wh_only')}
                      />
                      Replace only uploaded warehouses (Safe)
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="excelScope"
                        checked={excelOverwriteScope === 'full_date'}
                        onChange={() => setExcelOverwriteScope('full_date')}
                      />
                      Replace entire date
                    </label>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100 sticky top-0 border-b border-slate-200">
                        <tr>
                          <th className="p-2">Date</th>
                          <th className="p-2">WH Code</th>
                          <th className="p-2">Product Code</th>
                          <th className="p-2">Product Name</th>
                          <th className="p-2 text-right">Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {excelParsedRows.slice(0, 100).map((r, i) => (
                          <tr key={i}>
                            <td className="p-2 font-mono">{r.stock_date}</td>
                            <td className="p-2 font-mono font-bold">{r.warehouse_code}</td>
                            <td className="p-2 font-mono">{r.product_code}</td>
                            <td className="p-2">{r.product_name}</td>
                            <td className="p-2 text-right font-bold text-indigo-700">
                              {r.quantity}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={uploadingExcel}
                onClick={() => setExcelModalOpen(false)}
                className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploadingExcel || excelParsedRows.length === 0}
                onClick={handleConfirmExcelUpload}
                className="text-xs font-extrabold px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-45 cursor-pointer"
              >
                {uploadingExcel
                  ? 'Uploading...'
                  : `Upload & Save ${excelParsedRows.length} Records`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: 2-STEP PROTECTED DELETE STOCK DATA (COMMON MASTER PASS)  */}
      {/* ================================================================= */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => !deletingStock && setDeleteModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-visible"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 rounded-t-2xl flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                  {deleteStep === 1
                    ? 'Step 1 of 2: Common Master Password'
                    : 'Step 2 of 2: Final Confirmation'}
                </span>
                <h3 className="text-base font-extrabold text-rose-950 mt-1">
                  Delete Saved CUBOID Stock Data
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingStock}
                onClick={() => setDeleteModalOpen(false)}
                className="text-rose-800 font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {deleteStep === 1 ? (
              <form onSubmit={handleDeleteStep1Verify} className="p-5 space-y-3.5 text-xs">
                <SportyDatePicker
                  label="Stock Date (GMT+6)"
                  value={deleteDate}
                  onChange={setDeleteDate}
                  compact
                />
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Warehouse</label>
                  <select
                    value={deleteWhCode}
                    onChange={(e) => setDeleteWhCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold cursor-pointer"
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
                  <label className="block font-bold text-rose-700 mb-1">
                    Common Master Password *
                  </label>
                  <input
                    type="password"
                    value={deletePassInput}
                    onChange={(e) => setDeletePassInput(e.target.value)}
                    placeholder="Enter Common Master Password..."
                    autoFocus
                    required
                    className="w-full px-3 py-2 border border-rose-300 rounded-xl"
                  />
                </div>

                {deleteError && (
                  <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2">
                    {deleteError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={deletingStock}
                    onClick={() => setDeleteModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deletingStock || !deleteDate || !deletePassInput}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {deletingStock ? 'Checking...' : 'Verify & Preview →'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleDeleteStep2Execute} className="p-5 space-y-3 text-xs">
                {deletePreviewCount === 0 ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-semibold">
                    No records found in database for <strong>{deleteDate}</strong> (
                    {deleteWhCode === 'ALL' ? 'All Warehouses' : `WH ${deleteWhCode}`}). Nothing to
                    delete.
                  </div>
                ) : (
                  <>
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 space-y-2">
                      <p className="font-extrabold">
                        You are about to permanently delete {deletePreviewCount} record(s) for{' '}
                        {deleteDate}:
                      </p>
                      <div className="max-h-32 overflow-y-auto space-y-1 bg-white p-2 rounded-lg border border-rose-200">
                        {deletePreviewWh.map((w) => (
                          <div key={w.code} className="flex justify-between text-[11px]">
                            <span className="font-semibold">
                              [{w.code}] {w.name}
                            </span>
                            <strong className="text-rose-700">{w.count} rows</strong>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-rose-800 mb-1">
                        Type <code className="px-1.5 py-0.5 bg-rose-100 rounded">DELETE</code> to
                        confirm permanent removal:
                      </label>
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="Type DELETE..."
                        autoFocus
                        className="w-full px-3 py-2 border border-rose-300 rounded-xl font-bold"
                      />
                    </div>
                  </>
                )}

                {deleteError && (
                  <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2">
                    {deleteError}
                  </p>
                )}

                <div className="flex justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={deletingStock}
                    onClick={() => {
                      setDeleteStep(1);
                      setDeleteConfirmText('');
                      setDeleteError('');
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-300 font-semibold cursor-pointer"
                  >
                    ← Back
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={deletingStock}
                      onClick={() => setDeleteModalOpen(false)}
                      className="px-4 py-2 rounded-xl border border-slate-300 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    {deletePreviewCount > 0 && (
                      <button
                        type="submit"
                        disabled={
                          deletingStock || deleteConfirmText.trim().toUpperCase() !== 'DELETE'
                        }
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold disabled:opacity-40 cursor-pointer"
                      >
                        {deletingStock ? 'Deleting...' : `Delete ${deletePreviewCount} Records`}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 4: UNLOCK PORTAL ACCESS (COMMON MASTER PASSWORD)            */}
      {/* ================================================================= */}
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
              <h3 className="text-base font-black text-slate-900">Unlock Portal Access</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your <strong>Common Master Password</strong> to view or update login details.
              </p>
            </div>
            <form onSubmit={handleUnlockPortalAccess} className="space-y-3">
              <input
                type="password"
                value={unlockPassInput}
                onChange={(e) => setUnlockPassInput(e.target.value)}
                placeholder="Common Master Password..."
                autoFocus
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
              {unlockError && (
                <p className="text-xs text-rose-600 font-bold">{unlockError}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="text-xs font-bold px-4 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 5: GLOBAL POPUP ALERT (SUCCESS / ERROR / INFO)              */}
      {/* ================================================================= */}
      {popupModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          onClick={() => setPopupModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center text-2xl ${
                popupModal.type === 'success'
                  ? 'bg-emerald-100 text-emerald-700'
                  : popupModal.type === 'error'
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              {popupModal.type === 'success' ? '✅' : popupModal.type === 'error' ? '❌' : 'ℹ️'}
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">{popupModal.title}</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed break-words">
                {popupModal.text}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPopupModal(null)}
              className={`w-full py-2.5 rounded-xl text-white text-xs font-extrabold cursor-pointer ${
                popupModal.type === 'success'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : popupModal.type === 'error'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              Okay, got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}