require('dotenv').config();
const express = require('express');
const cors = require('cors');
const zlib = require('zlib');
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const cron = require('node-cron');
const os = require('os');

const app = express();
app.use(cors());
app.use(express.json());

const SUPABASE_URL = process.env.SUPABASE_URL;
const HAS_SERVICE_ROLE_KEY = Boolean(
  process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim()
);
const SUPABASE_KEY =
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim() ||
  (process.env.SUPABASE_ANON_KEY || '').trim();

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

if (!HAS_SERVICE_ROLE_KEY) {
  console.warn(
    '⚠️ WARNING: SUPABASE_SERVICE_ROLE_KEY is NOT set in .env! After RLS Lockdown, SUPABASE_ANON_KEY will be blocked.'
  );
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

const CLOUD_ID = 'cloud-gcp-vm';
const RUNNER_LABEL = 'Google Cloud VM';
const HOSTNAME = os.hostname();
const JOB_CANCELLED_ERR = '__JOB_CANCELLED__';
const BACKUP_BUCKET = 'system-backups';
const ONE_HOUR_MS = 60 * 60 * 1000;

const CORE_BACKUP_TABLES = [
  'app_settings',
  'app_menus',
  'app_routes',
  'system_roles',
  'system_pages',
  'page_access',
  'user_roles',
  'role_route_access',
  'profiles',
  'categories',
  'warehouses',
  'distribution_points',
  'partners',
  'products',
  'product_groups',
  'product_group_items',
  'user_warehouses',
  'user_dps',
  'warehouse_mappings',
  'manifest_types',
  'manifest_type_default_products',
  'manifest_product_keyword_rules',
  'dp_dashboard_settings',
  'dp_name_mapping',
  'report_builder_settings',
  'report_configurations',
  'automation_settings',
  'gdt_system_settings',
  'gdt_sites',
  'gdt_camps',
  'gdt_report_catalog',
  'gdt_query_presets',
  'manifests',
  'manifest_items',
  'holiday_calendar',
  'lpg_refill_targets',
  'lpg_monthly_backlogs',
  'inventory',
  'warehouse_stocks',
  'stock_transfers',
  'stock_transfer_items',
  'distributions',
  'distribution_items',
  'inventory_transactions',
  'stock_transactions',
  'donor_warehouse_stock',
];

const OPTIONAL_LOG_TABLES = [
  'product_audit_logs',
  'automation_logs',
  'gdt_live_results',
  'gdt_report_manifests',
  'cuboid_jobs',
  'gdt_jobs',
  'backup_jobs',
  'system_alerts',
];

const BROWSER_OPTIONS = {
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
};

let isBusy = false;
let isBackupRunning = false;
let lastCronKey = '';
let lastSyncMeta = {
  last_sync_date: null,
  last_sync_status: null,
  last_sync_count: 0,
  last_error: null,
};
let lastBackupMeta = {
  last_backup_date: null,
  last_backup_name: null,
  last_backup_rows: 0,
  last_backup_status: null,
  last_backup_error: null,
};

function getDhakaDateStr(offsetDays = 0) {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function getDhakaTimeHHMM() {
  const raw = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
  return raw.startsWith('24:') ? `00:${raw.slice(3)}` : raw;
}

function getDhakaTimeHMS() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
}

function getDhakaTimestampSlug() {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh = String(nowGmt6.getUTCHours()).padStart(2, '0');
  const mi = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ss = String(nowGmt6.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}_${hh}-${mi}-${ss}`;
}

function formatDhakaDateTime(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  return (
    d.toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' (GMT+6)'
  );
}

function formatDhakaNow() {
  return formatDhakaDateTime(new Date());
}

// ============================================================================
// UNIFIED SYSTEM ALERTS (FOR CUBOID, BACKUP & FUTURE COMBINED DASHBOARD)
// ============================================================================

async function upsertSystemAlert({
  alertKey,
  moduleName,
  alertDate,
  severity = 'warning',
  title,
  message,
  details = {},
}) {
  try {
    const nowIso = new Date().toISOString();
    await supabase.from('system_alerts').upsert(
      [
        {
          alert_key: alertKey,
          module: moduleName,
          alert_date: alertDate,
          severity,
          title,
          message,
          details,
          is_resolved: false,
          resolved_at: null,
          is_acknowledged: false,
          updated_at: nowIso,
        },
      ],
      { onConflict: 'alert_key' }
    );
  } catch (err) {
    console.error(`system_alerts upsert error (${alertKey}):`, err.message);
  }
}

async function resolveSystemAlert(alertKey, resolutionDetails = {}) {
  try {
    const nowIso = new Date().toISOString();
    await supabase
      .from('system_alerts')
      .update({
        is_resolved: true,
        resolved_at: nowIso,
        updated_at: nowIso,
        details: resolutionDetails,
      })
      .eq('alert_key', alertKey)
      .eq('is_resolved', false);
  } catch (err) {
    console.error(`system_alerts resolve error (${alertKey}):`, err.message);
  }
}

// ============================================================================
// HEARTBEAT & UNIFIED NOTIFICATIONS (WHATSAPP + TELEGRAM READY)
// ============================================================================

async function sendHeartbeat(overrideStatus) {
  const effectiveStatus = overrideStatus || (isBusy || isBackupRunning ? 'busy' : 'online');
  const nowIso = new Date().toISOString();
  try {
    const payload = {
      id: CLOUD_ID,
      runner_name: 'Google Cloud VM (Auto Server)',
      status: effectiveStatus,
      hostname: HOSTNAME,
      last_heartbeat: nowIso,
      updated_at: nowIso,
    };
    if (lastSyncMeta.last_sync_date) payload.last_sync_date = lastSyncMeta.last_sync_date;
    if (lastSyncMeta.last_sync_status) payload.last_sync_status = lastSyncMeta.last_sync_status;
    if (typeof lastSyncMeta.last_sync_count === 'number') {
      payload.last_sync_count = lastSyncMeta.last_sync_count;
    }
    if (lastSyncMeta.last_error !== undefined) {
      payload.last_error = lastSyncMeta.last_error;
    }

    const { error } = await supabase
      .from('cuboid_server_status')
      .upsert(payload, { onConflict: 'id' });
    if (error) console.error('Heartbeat DB error:', error.message);
  } catch (err) {
    console.error('Heartbeat error:', err.message);
  }
}

async function sendTelegramAlert(botToken, chatId, message, logFn) {
  const token = String(botToken || '').trim();
  const chat = String(chatId || '').trim();
  if (!token || !chat) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text: message.slice(0, 4000),
      }),
    });
    if (res.ok) {
      if (logFn) await logFn('Telegram alert delivered.', 'ok');
    } else {
      const txt = (await res.text()).slice(0, 140);
      if (logFn) await logFn(`Telegram alert warning: HTTP ${res.status} (${txt})`, 'warn');
    }
  } catch (err) {
    if (logFn) await logFn(`Telegram notification error: ${err.message}`, 'warn');
  }
}

async function sendFreeWhatsAppAlert(settings, message, logFn) {
  if (!settings || !settings.whatsapp_enabled) return;

  const provider = String(settings.whatsapp_provider || 'callmebot').toLowerCase();
  try {
    if (provider === 'callmebot') {
      const phone = String(settings.whatsapp_phone || '').replace(/[^\d+]/g, '');
      const apiKey = String(settings.whatsapp_api_key || '').trim();
      if (!phone || !apiKey) {
        if (logFn) await logFn('WhatsApp alert skipped: Phone or CallMeBot API key missing.', 'warn');
        return;
      }
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        phone
      )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, { method: 'GET' });
      const text = (await res.text()).trim();
      if (!res.ok || /error|invalid|wrong/i.test(text)) {
        if (logFn) await logFn(`WhatsApp alert warning: ${text.slice(0, 140)}`, 'warn');
      } else if (logFn) {
        await logFn('Free WhatsApp alert delivered via CallMeBot.', 'ok');
      }
      return;
    }

    const webhookUrl = String(settings.whatsapp_webhook_url || '').trim();
    if (!webhookUrl) return;

    if (webhookUrl.includes('{message}') || webhookUrl.includes('{text}')) {
      const filled = webhookUrl
        .replace(/\{message\}|\{text\}/g, encodeURIComponent(message))
        .replace(/\{phone\}/g, encodeURIComponent(String(settings.whatsapp_phone || '')));
      const res = await fetch(filled, { method: 'GET' });
      if (logFn) {
        await logFn(
          res.ok ? 'Webhook notification delivered.' : `Webhook HTTP ${res.status}`,
          res.ok ? 'ok' : 'warn'
        );
      }
    } else {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: settings.whatsapp_phone || '',
          message,
          text: message,
        }),
      });
      if (logFn) {
        await logFn(
          res.ok ? 'Webhook notification delivered.' : `Webhook HTTP ${res.status}`,
          res.ok ? 'ok' : 'warn'
        );
      }
    }
  } catch (err) {
    if (logFn) await logFn(`WhatsApp notification error: ${err.message}`, 'warn');
  }
}

async function sendSystemNotification(primarySettings, fallbackAutoSettings, message, logFn) {
  // ১. WhatsApp (যদি সক্রিয় থাকে)
  const waEnabled =
    primarySettings?.whatsapp_enabled !== undefined
      ? Boolean(primarySettings.whatsapp_enabled)
      : Boolean(fallbackAutoSettings?.whatsapp_enabled);

  if (waEnabled && fallbackAutoSettings) {
    await sendFreeWhatsAppAlert({ ...fallbackAutoSettings, whatsapp_enabled: true }, message, logFn);
  }

  // ২. Telegram (যদি সক্রিয় থাকে)
  const tgEnabled = Boolean(
    primarySettings?.telegram_enabled || fallbackAutoSettings?.telegram_enabled
  );
  const tgToken =
    primarySettings?.telegram_bot_token ||
    fallbackAutoSettings?.telegram_bot_token ||
    process.env.TELEGRAM_BOT_TOKEN ||
    '';
  const tgChat =
    primarySettings?.telegram_chat_id ||
    fallbackAutoSettings?.telegram_chat_id ||
    process.env.TELEGRAM_CHAT_ID ||
    '';

  if (tgEnabled && tgToken && tgChat) {
    await sendTelegramAlert(tgToken, tgChat, message, logFn);
  }
}

// ============================================================================
// AUTOMATED DATABASE BACKUP ENGINE (LIVE LOGS + INSTANT & 3x HOURLY RETRIES)
// ============================================================================

async function isBackupJobCancelled(jobId) {
  try {
    const { data } = await supabase
      .from('backup_jobs')
      .select('status')
      .eq('id', jobId)
      .maybeSingle();
    return data?.status === 'cancelled';
  } catch {
    return false;
  }
}

async function fetchAllRowsForBackup(tableName) {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;

  while (offset < 50000) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .range(offset, offset + pageSize - 1);

    if (error) break;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}

async function pruneExpiredBackupsOnCloud(retentionDays) {
  const days = Number(retentionDays) || 0;
  if (days <= 0) return 0;

  const cutoffIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data: oldRows, error } = await supabase
    .from('database_backups')
    .select('id, storage_path')
    .lt('created_at', cutoffIso);

  if (error || !oldRows || oldRows.length === 0) return 0;

  const paths = oldRows.map((r) => r.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await supabase.storage.from(BACKUP_BUCKET).remove(paths);
  }

  const ids = oldRows.map((r) => r.id);
  await supabase.from('database_backups').delete().in('id', ids);
  return ids.length;
}

async function runSingleBackupAttempt({ job, settings, log }) {
  const ensureNotCancelled = async () => {
    if (await isBackupJobCancelled(job.id)) {
      throw new Error(JOB_CANCELLED_ERR);
    }
  };

  await ensureNotCancelled();

  const targetDate = String(job.target_date || getDhakaDateStr(0)).split('T')[0];
  const isManual = job.job_type === 'manual_cloud';
  const includeLogs =
    job.include_logs !== undefined ? Boolean(job.include_logs) : Boolean(settings?.include_logs_tables);
  const retentionDays = Number(settings?.retention_days) || 14;
  const tablesToBackup = includeLogs
    ? [...CORE_BACKUP_TABLES, ...OPTIONAL_LOG_TABLES]
    : [...CORE_BACKUP_TABLES];

  await log(
    `Scanning ${tablesToBackup.length} database tables (includeLogs=${includeLogs}) for ${targetDate}...`
  );

  const tablesData = {};
  const tablesSummary = {};
  let totalRows = 0;
  let tableCount = 0;

  for (let i = 0; i < tablesToBackup.length; i += 4) {
    await ensureNotCancelled();
    const batch = tablesToBackup.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(async (tbl) => ({
        tbl,
        rows: await fetchAllRowsForBackup(tbl),
      }))
    );
    for (const r of results) {
      tablesData[r.tbl] = r.rows;
      tablesSummary[r.tbl] = r.rows.length;
      totalRows += r.rows.length;
      tableCount += 1;
    }

    if ((i + 4) % 12 === 0 || i + 4 >= tablesToBackup.length) {
      await log(
        `Extracted ${Math.min(i + 4, tablesToBackup.length)}/${tablesToBackup.length} tables (${totalRows.toLocaleString()} rows so far)...`
      );
    }
  }

  await ensureNotCancelled();

  const backupType = isManual ? 'manual' : 'auto';
  const slug = getDhakaTimestampSlug();
  const backupName = `DB_Backup_${backupType.toUpperCase()}_${slug}.json.gz`;
  const storagePath = `backups/${backupName}`;

  const snapshotPayload = {
    version: '1.0',
    created_at_iso: new Date().toISOString(),
    created_date_gmt6: targetDate,
    backup_type: backupType,
    table_order: tablesToBackup,
    tables_summary: tablesSummary,
    tables: tablesData,
  };

  await log('Compressing JSON snapshot with gzip (level 6)...');
  const jsonBuffer = Buffer.from(JSON.stringify(snapshotPayload), 'utf8');
  const gzBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
  const sizeKb = (gzBuffer.length / 1024).toFixed(1);

  await log(`Uploading ${backupName} (${sizeKb} KB) to "${BACKUP_BUCKET}" storage bucket...`);
  const { error: uploadErr } = await supabase.storage
    .from(BACKUP_BUCKET)
    .upload(storagePath, gzBuffer, {
      contentType: 'application/gzip',
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  await log('Saving backup metadata to database_backups...');
  const { data: savedRow, error: dbErr } = await supabase
    .from('database_backups')
    .insert([
      {
        backup_name: backupName,
        backup_type: backupType,
        storage_path: storagePath,
        file_size_bytes: gzBuffer.length,
        table_count: tableCount,
        total_rows: totalRows,
        tables_summary: tablesSummary,
        status: 'completed',
        notes: isManual
          ? `Live Cloud VM manual backup (${targetDate} GMT+6)`
          : `Scheduled auto-backup (${targetDate} GMT+6, Round #${job.retry_round || 0}) via ${RUNNER_LABEL}`,
        created_by_id: null,
        created_by_name: isManual
          ? `${job.created_by_name || 'Admin'} (Cloud VM)`
          : 'Auto Scheduler (Cloud VM)',
        created_by_email: null,
      },
    ])
    .select('*')
    .single();

  if (dbErr) throw new Error(`DB metadata insert failed: ${dbErr.message}`);

  if (!isManual) {
    await supabase
      .from('backup_settings')
      .update({
        last_auto_backup_date: targetDate,
        last_auto_backup_at: new Date().toISOString(),
      })
      .eq('id', 1);
  }

  const pruned = await pruneExpiredBackupsOnCloud(retentionDays);
  await log(
    `Backup complete! ${backupName} | ${totalRows.toLocaleString()} rows | ${sizeKb} KB | Expired pruned: ${pruned}`,
    'ok'
  );

  return { savedRow, pruned, sizeKb, totalRows, tableCount, targetDate };
}

async function executeBackupJobOnCloud(job) {
  isBackupRunning = true;
  await sendHeartbeat('busy');

  const jobLogs = Array.isArray(job.logs) ? [...job.logs] : [];
  const log = async (message, level = 'info') => {
    const entry = { time: getDhakaTimeHMS(), level, message };
    jobLogs.push(entry);
    console.log(`[BACKUP ${entry.time}] [${level.toUpperCase()}] ${message}`);
    try {
      await supabase
        .from('backup_jobs')
        .update({ logs: jobLogs, updated_at: new Date().toISOString() })
        .eq('id', job.id);
    } catch {
      // ignore transient network error
    }
  };

  const targetDate = String(job.target_date || getDhakaDateStr(0)).split('T')[0];
  const isManual = job.job_type === 'manual_cloud';
  const currentRound = Number(job.retry_round) || 0;
  const alertKey = `BACKUP:${targetDate}`;

  try {
    await log(
      `Claimed by ${RUNNER_LABEL} (${job.job_type}, trigger=${job.trigger_source}, round=${currentRound}).`
    );

    const [{ data: backupSettings }, { data: autoSettings }] = await Promise.all([
      supabase.from('backup_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('automation_settings').select('*').limit(1).maybeSingle(),
    ]);

    const maxInstantAttempts = Math.min(
      5,
      Math.max(1, Number(backupSettings?.instant_retry_count) || 3)
    );
    const maxHourlyRetries = Math.min(
      6,
      Math.max(0, Number(backupSettings?.max_hourly_retries ?? 3))
    );

    let lastError = null;
    for (let attempt = 1; attempt <= maxInstantAttempts; attempt++) {
      try {
        if (await isBackupJobCancelled(job.id)) {
          throw new Error(JOB_CANCELLED_ERR);
        }
        if (attempt > 1) {
          await log(
            `Instant Retry (${attempt}/${maxInstantAttempts}) after 5s pause...`,
            'warn'
          );
          await new Promise((r) => setTimeout(r, 5000));
        }

        const res = await runSingleBackupAttempt({ job, settings: backupSettings, log });

        await supabase
          .from('backup_jobs')
          .update({
            status: 'done',
            backup_id: res.savedRow.id,
            backup_name: res.savedRow.backup_name,
            total_rows: res.totalRows,
            file_size_bytes: res.savedRow.file_size_bytes,
            logs: jobLogs,
            error_message: null,
            next_retry_at: null,
            is_critical_alert: false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', job.id);

        // ওই দিনের কোনো পুরোনো ব্যাকআপ অ্যালার্ট থাকলে অটো-রিজলভ করে দেওয়া
        await resolveSystemAlert(alertKey, {
          backup_id: res.savedRow.id,
          backup_name: res.savedRow.backup_name,
          total_rows: res.totalRows,
          resolved_by: RUNNER_LABEL,
        });

        // ওই দিনের আগের কোনো পেন্ডিং আওয়ারলি রিট্রাই টাইমার থাকলে ক্লিয়ার করা
        await supabase
          .from('backup_jobs')
          .update({ next_retry_at: null, is_critical_alert: false })
          .eq('target_date', targetDate)
          .eq('status', 'error');

        lastBackupMeta = {
          last_backup_date: targetDate,
          last_backup_name: res.savedRow.backup_name,
          last_backup_rows: res.totalRows,
          last_backup_status: 'done',
          last_backup_error: null,
        };

        if (!isManual && backupSettings?.notify_on_success) {
          const msg = [
            `✅ Daily Auto DB Backup Completed`,
            `Date: ${targetDate} (Round #${currentRound})`,
            `File: ${res.savedRow.backup_name}`,
            `Rows: ${res.totalRows.toLocaleString()} (${res.tableCount} tables, ${res.sizeKb} KB)`,
            `Pruned Expired: ${res.pruned}`,
            `Runner: ${RUNNER_LABEL}`,
            `Time: ${formatDhakaNow()}`,
          ].join('\n');
          await sendSystemNotification(backupSettings, autoSettings, msg, log);
        }

        return;
      } catch (err) {
        if (err && err.message === JOB_CANCELLED_ERR) {
          await log('Backup job cancelled manually by user.', 'warn');
          await supabase
            .from('backup_jobs')
            .update({
              status: 'cancelled',
              error_message: 'Cancelled manually by user.',
              next_retry_at: null,
              is_critical_alert: false,
              logs: jobLogs,
              updated_at: new Date().toISOString(),
            })
            .eq('id', job.id);
          return;
        }
        lastError = err;
        await log(`Instant attempt ${attempt}/${maxInstantAttempts} failed: ${err.message}`, 'err');
      }
    }

    // সব Instant Attempt ব্যর্থ হয়েছে — এখন ১ ঘণ্টা পরপর সর্বোচ্চ ৩ বার ফলো-আপ শিডিউল
    const finalErr = lastError ? lastError.message : 'Unknown database backup error';
    const hasMoreHourlyRetries = !isManual && currentRound < maxHourlyRetries;
    const nextRetryIso = hasMoreHourlyRetries
      ? new Date(Date.now() + ONE_HOUR_MS).toISOString()
      : null;

    if (hasMoreHourlyRetries) {
      await log(
        `All instant retries failed. Scheduled Hourly Retry ${currentRound + 1}/${maxHourlyRetries} at ${formatDhakaDateTime(
          nextRetryIso
        )}.`,
        'warn'
      );
    } else if (!isManual) {
      await log(
        `CRITICAL: All ${maxHourlyRetries} hourly retry rounds exhausted for ${targetDate}. Manual intervention required!`,
        'err'
      );
    }

    await supabase
      .from('backup_jobs')
      .update({
        status: 'error',
        error_message: finalErr,
        next_retry_at: nextRetryIso,
        is_critical_alert: true,
        alert_acknowledged: false,
        logs: jobLogs,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    lastBackupMeta = {
      ...lastBackupMeta,
      last_backup_date: targetDate,
      last_backup_status: 'error',
      last_backup_error: finalErr,
    };

    if (!isManual) {
      await upsertSystemAlert({
        alertKey,
        moduleName: 'BACKUP',
        alertDate: targetDate,
        severity: hasMoreHourlyRetries ? 'warning' : 'critical',
        title: hasMoreHourlyRetries
          ? `Auto Backup Failed (Retry ${currentRound + 1}/${maxHourlyRetries} in 1 Hour)`
          : `CRITICAL: Daily Database Backup Missing (${targetDate})`,
        message: hasMoreHourlyRetries
          ? `Backup failed on round #${currentRound} (${finalErr.slice(
              0,
              180
            )}). Next automatic retry scheduled at ${formatDhakaDateTime(nextRetryIso)}.`
          : `Backup did not store for ${targetDate} after instant retries + ${maxHourlyRetries} hourly retries. Last error: ${finalErr.slice(
              0,
              220
            )}`,
        details: {
          job_id: job.id,
          retry_round: currentRound,
          max_hourly_retries: maxHourlyRetries,
          next_retry_at: nextRetryIso,
          error_message: finalErr,
          runner: RUNNER_LABEL,
        },
      });

      if (backupSettings?.notify_on_error !== false) {
        const alertMsg = [
          hasMoreHourlyRetries
            ? `⚠️ Daily DB Backup Failed (Hourly Retry ${currentRound + 1}/${maxHourlyRetries} in 1h)`
            : `🚨 CRITICAL: Daily DB Backup FAILED (All Retries Exhausted)`,
          `Date: ${targetDate}`,
          `Runner: ${RUNNER_LABEL}`,
          `Error: ${finalErr.slice(0, 220)}`,
          nextRetryIso ? `Next Retry: ${formatDhakaDateTime(nextRetryIso)}` : `Action: Run manual backup now`,
          `Time: ${formatDhakaNow()}`,
        ].join('\n');
        await sendSystemNotification(backupSettings, autoSettings, alertMsg, log);
      }
    }
  } catch (fatalErr) {
    await log(`Fatal Backup Error: ${fatalErr.message}`, 'err');
    await supabase
      .from('backup_jobs')
      .update({
        status: 'error',
        error_message: fatalErr.message,
        is_critical_alert: true,
        alert_acknowledged: false,
        logs: jobLogs,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);
  } finally {
    isBackupRunning = false;
    await sendHeartbeat();
  }
}

async function pollPendingBackupJobs() {
  if (isBackupRunning) return;
  try {
    const { data: pendingJobs } = await supabase
      .from('backup_jobs')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(1);

    const candidate = pendingJobs && pendingJobs[0];
    if (!candidate) return;

    const { data: claimed } = await supabase
      .from('backup_jobs')
      .update({
        status: 'running',
        claimed_by: RUNNER_LABEL,
        updated_at: new Date().toISOString(),
      })
      .eq('id', candidate.id)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (claimed) {
      await executeBackupJobOnCloud(claimed);
    }
  } catch (err) {
    console.error('Backup job poll error:', err.message);
  }
}

async function checkAndRunScheduledDatabaseBackup() {
  if (isBackupRunning) return;

  try {
    const { data: settings, error } = await supabase
      .from('backup_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !settings || !settings.auto_backup_enabled) return;

    const todayDhaka = getDhakaDateStr(0);
    const currentHHMM = getDhakaTimeHHMM();
    const scheduledHHMM = String(settings.backup_time_gmt6 || '02:00')
      .trim()
      .substring(0, 5);
    const maxHourlyRetries = Math.min(6, Math.max(0, Number(settings.max_hourly_retries ?? 3)));
    const nowIso = new Date().toISOString();

    // ১. আজকের অটো-ব্যাকআপ ইতিমধ্যে সফল হলে আর চালানোর দরকার নেই
    if (settings.last_auto_backup_date === todayDhaka) return;

    // ২. আগে ফেইল করা কোনো জবের ১ ঘণ্টার রিট্রাই সময় হয়েছে কি না চেক করা
    const { data: dueRetryJobs } = await supabase
      .from('backup_jobs')
      .select('*')
      .eq('target_date', todayDhaka)
      .eq('job_type', 'scheduled_auto')
      .eq('status', 'error')
      .not('next_retry_at', 'is', null)
      .lte('next_retry_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1);

    const dueRetry = dueRetryJobs && dueRetryJobs[0];
    if (dueRetry && Number(dueRetry.retry_round || 0) < maxHourlyRetries) {
      const nextRound = Number(dueRetry.retry_round || 0) + 1;

      // পুরোনো ফেইল জবের next_retry_at ক্লিয়ার করা যাতে ডুপ্লিকেট ট্রিগার না হয়
      await supabase
        .from('backup_jobs')
        .update({ next_retry_at: null, updated_at: nowIso })
        .eq('id', dueRetry.id);

      const { data: createdRetry } = await supabase
        .from('backup_jobs')
        .insert([
          {
            job_type: 'scheduled_auto',
            trigger_source: `HOURLY_RETRY_${nextRound}`,
            target_date: todayDhaka,
            status: 'running',
            include_logs: Boolean(settings.include_logs_tables),
            retry_round: nextRound,
            claimed_by: RUNNER_LABEL,
            created_by_name: `Hourly Retry ${nextRound}/${maxHourlyRetries}`,
            logs: [
              {
                time: getDhakaTimeHMS(),
                level: 'warn',
                message: `Hourly Retry ${nextRound}/${maxHourlyRetries} started (1 hour after previous failure).`,
              },
            ],
          },
        ])
        .select('*')
        .single();

      if (createdRetry) {
        await executeBackupJobOnCloud(createdRetry);
      }
      return;
    }

    // ৩. মূল শিডিউল সময় হয়েছে কি না চেক করা (আজকের কোনো scheduled_auto জব আগে তৈরি না থাকলে)
    if (currentHHMM < scheduledHHMM) return;

    const { data: existingTodayJobs } = await supabase
      .from('backup_jobs')
      .select('id, status')
      .eq('target_date', todayDhaka)
      .eq('job_type', 'scheduled_auto')
      .limit(1);

    if (existingTodayJobs && existingTodayJobs.length > 0) return;

    const { data: createdJob } = await supabase
      .from('backup_jobs')
      .insert([
        {
          job_type: 'scheduled_auto',
          trigger_source: 'AUTO_CRON',
          target_date: todayDhaka,
          status: 'running',
          include_logs: Boolean(settings.include_logs_tables),
          retry_round: 0,
          claimed_by: RUNNER_LABEL,
          created_by_name: 'Auto Scheduler (Cloud VM)',
          logs: [
            {
              time: getDhakaTimeHMS(),
              level: 'info',
              message: `Scheduled daily auto-backup triggered at ${currentHHMM} GMT+6 for ${todayDhaka}.`,
            },
          ],
        },
      ])
      .select('*')
      .single();

    if (createdJob) {
      await executeBackupJobOnCloud(createdJob);
    }
  } catch (err) {
    console.error('Auto-backup schedule check error:', err.message);
  }
}

// ============================================================================
// CUBOID SCRAPING & JOB QUEUE ENGINE (WITH INSTANT + 3x HOURLY RETRIES)
// ============================================================================

async function hasOnlineOfficePc() {
  try {
    const { data: workers } = await supabase
      .from('gdt_workers')
      .select('worker_id, status, is_paused, last_heartbeat');
    const now = Date.now();
    return (workers || []).some((w) => {
      if (w.status === 'offline' || w.status === 'paused' || w.is_paused) return false;
      const hb = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
      return hb > 0 && Math.abs(now - hb) < 90000;
    });
  } catch {
    return false;
  }
}

async function isJobCancelled(jobId) {
  try {
    const { data } = await supabase
      .from('cuboid_jobs')
      .select('status')
      .eq('id', jobId)
      .maybeSingle();
    return data?.status === 'cancelled';
  } catch {
    return false;
  }
}

async function hasCuboidStockStoredForDate(targetDate) {
  try {
    const { count } = await supabase
      .from('donor_warehouse_stock')
      .select('id', { count: 'exact', head: true })
      .eq('stock_date', targetDate);
    return (count || 0) > 0;
  } catch {
    return false;
  }
}

async function runSingleScrapeAttempt({
  jobId,
  settings,
  mappings,
  targetDate,
  whCode,
  isTest,
  isManualReview,
  log,
}) {
  const ensureNotCancelled = async () => {
    if (await isJobCancelled(jobId)) {
      throw new Error(JOB_CANCELLED_ERR);
    }
  };

  await ensureNotCancelled();

  const browser = await chromium.launch(BROWSER_OPTIONS);
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.setDefaultNavigationTimeout(60000);

    const loginUrl = String(settings.donor_url || 'https://iwms.nanoit.biz/login').trim();
    let baseOrigin = 'https://iwms.nanoit.biz';
    try {
      baseOrigin = new URL(loginUrl).origin;
    } catch {
      // keep default origin
    }
    const stockReportUrl = `${baseOrigin}/current-total-goods-stock-report`;

    await log(`Opening CUBOID login page: ${loginUrl}`);
    await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await ensureNotCancelled();

    const emailSel = 'input[name="email"], #email, input[name="username"], #username';
    const passSel = 'input[name="password"], #password';

    await page.waitForSelector(emailSel, { timeout: 45000 });
    await page.fill(emailSel, String(settings.donor_username || ''));
    await page.fill(passSel, String(settings.donor_password || ''));

    await log('Submitting CUBOID credentials...');
    await Promise.all([
      page.click('button[type="submit"], #login-btn'),
      Promise.race([
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
        page.waitForSelector('.swal2-confirm', { timeout: 30000 }).catch(() => {}),
      ]),
    ]);

    if (await page.isVisible('.swal2-confirm').catch(() => false)) {
      await page.click('.swal2-confirm').catch(() => {});
      await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
    }

    await ensureNotCancelled();
    await log('Login successful. Opening Current Total Goods Stock Report...');
    await page.goto(stockReportUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('select[name="sector_id"]', { timeout: 45000 });

    await page.selectOption('select[name="sector_id"]', { label: 'NFI' });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);

    await page.selectOption('select[name="partner_id"]', { label: 'ACTED' });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1000);

    const targetList = isTest
      ? mappings.filter((m) => String(m.donor_wh_code) === String(whCode))
      : mappings;

    if (targetList.length === 0) {
      if (isTest && whCode) {
        targetList.push({ donor_wh_code: String(whCode), donor_wh_name: String(whCode) });
      } else {
        throw new Error('No warehouse mappings configured in database.');
      }
    }

    const allExtractedData = [];
    let warehousesProcessed = 0;

    for (const map of targetList) {
      await ensureNotCancelled();

      const code = String(map.donor_wh_code).trim();
      const name = String(map.donor_wh_name || code).trim();

      await log(`Processing Mapped WH [${code}] ${name !== code ? `(${name})` : ''}...`);
      try {
        await page.selectOption('select[name="warehouse_id"]', code);
      } catch {
        await log(`WH code [${code}] not found in dropdown. Skipping...`, 'warn');
        continue;
      }

      await page.click('button:has-text("Search")');
      await page.waitForTimeout(2000);
      await page
        .waitForSelector('#stock-data-table_processing', { state: 'hidden', timeout: 20000 })
        .catch(() => {});

      try {
        const lengthSelect = await page.$('select[name="stock-data-table_length"]');
        if (lengthSelect) {
          await page.selectOption('select[name="stock-data-table_length"]', '100');
          await page.waitForTimeout(1200);
          await page
            .waitForSelector('#stock-data-table_processing', { state: 'hidden', timeout: 15000 })
            .catch(() => {});
        }
      } catch {
        // ignore length selector error
      }

      let hasNextPage = true;
      let whCount = 0;
      let pageGuard = 0;

      while (hasNextPage && pageGuard < 40) {
        await ensureNotCancelled();
        pageGuard++;

        const pageData = await page.evaluate(() => {
          const data = [];
          const rows = document.querySelectorAll('table#stock-data-table tbody tr');
          rows.forEach((row) => {
            const cols = row.querySelectorAll('td');
            if (cols.length >= 5) {
              const col0 = (cols[0].innerText || cols[0].textContent || '').trim();
              if (
                col0.toLowerCase().includes('no data') ||
                col0.toLowerCase().includes('no matching')
              ) {
                return;
              }
              const pCode = (cols[1].innerText || cols[1].textContent || '').trim();
              const pName = (cols[2].innerText || cols[2].textContent || '').trim();
              const qtyRaw = (cols[4].innerText || cols[4].textContent || '0')
                .replace(/,/g, '')
                .trim();
              const qty = parseFloat(qtyRaw) || 0;
              if (pCode) {
                data.push({ product_code: pCode, product_name: pName, quantity: qty });
              }
            }
          });
          return data;
        });

        for (const item of pageData) {
          allExtractedData.push({
            warehouse_code: code,
            donor_warehouse_code: code,
            warehouse_name: name,
            product_code: item.product_code,
            product_name: item.product_name,
            quantity: item.quantity,
          });
          whCount++;
        }

        const isNextDisabled = await page
          .$eval('#stock-data-table_next', (el) => el.classList.contains('disabled'))
          .catch(() => true);

        if (!isNextDisabled) {
          await page.click('#stock-data-table_next a');
          await page.waitForTimeout(1500);
          await page
            .waitForSelector('#stock-data-table_processing', { state: 'hidden', timeout: 15000 })
            .catch(() => {});
        } else {
          hasNextPage = false;
        }
      }

      warehousesProcessed++;
      await log(`WH [${code}]: ${whCount} product(s) extracted.`);
    }

    if (isTest) {
      await log(`Live test complete: ${allExtractedData.length} items extracted.`, 'ok');
      return { count: allExtractedData.length, data: allExtractedData, warehousesProcessed };
    }

    if (allExtractedData.length === 0) {
      throw new Error('No stock records extracted from CUBOID.');
    }

    if (isManualReview) {
      await log(
        `Extraction complete! ${allExtractedData.length} items across ${warehousesProcessed} WH ready for Review & Save.`,
        'ok'
      );
      return { count: allExtractedData.length, data: allExtractedData, warehousesProcessed };
    }

    await log(`Saving ${allExtractedData.length} records to DB for date ${targetDate}...`);
    const { error: delErr } = await supabase
      .from('donor_warehouse_stock')
      .delete()
      .eq('stock_date', targetDate);
    if (delErr) throw new Error(`DB Delete Error: ${delErr.message}`);

    const nowIso = new Date().toISOString();
    const dbPayload = allExtractedData.map((item) => ({
      warehouse_code: item.warehouse_code,
      warehouse_name: item.warehouse_name,
      product_code: item.product_code,
      product_name: item.product_name,
      quantity: item.quantity,
      stock_date: targetDate,
      fetch_date: nowIso,
    }));

    const { error: insErr } = await supabase.from('donor_warehouse_stock').insert(dbPayload);
    if (insErr) throw new Error(`DB Insert Error: ${insErr.message}`);

    await log(
      `Saved ${dbPayload.length} records across ${warehousesProcessed} WH for ${targetDate}!`,
      'ok'
    );

    return { count: allExtractedData.length, data: allExtractedData, warehousesProcessed };
  } finally {
    await browser.close().catch(() => {});
  }
}

async function executeCuboidJobOnCloud(job) {
  isBusy = true;
  await sendHeartbeat('busy');

  const jobLogs = Array.isArray(job.logs) ? [...job.logs] : [];
  const log = async (message, level = 'info') => {
    const entry = { time: getDhakaTimeHMS(), level, message };
    jobLogs.push(entry);
    console.log(`[CUBOID ${entry.time}] [${level.toUpperCase()}] ${message}`);
    try {
      await supabase
        .from('cuboid_jobs')
        .update({ logs: jobLogs, updated_at: new Date().toISOString() })
        .eq('id', job.id);
    } catch {
      // ignore transient network error
    }
  };

  const isTest = job.job_type === 'test_scrape';
  const isManualReview = job.job_type === 'manual_scrape';
  const isScheduled = job.job_type === 'scheduled_scrape';
  const currentRound = Number(job.retry_round) || 0;

  try {
    await log(`Claimed by ${RUNNER_LABEL} (${job.job_type}, round=${currentRound}).`);

    const [{ data: settings, error: setErr }, { data: mappings, error: mapErr }] =
      await Promise.all([
        supabase.from('automation_settings').select('*').limit(1).maybeSingle(),
        supabase
          .from('warehouse_mappings')
          .select('*')
          .order('donor_wh_code', { ascending: true }),
      ]);

    if (setErr || !settings || !settings.donor_url) {
      throw new Error('CUBOID automation settings or donor_url not configured.');
    }
    if (mapErr) throw new Error(`Mappings error: ${mapErr.message}`);

    const targetDate =
      job.target_date || getDhakaDateStr(settings.is_previous_day_stock ? -1 : 0);
    const alertKey = `CUBOID:${targetDate}`;
    const maxInstantAttempts = isTest
      ? 1
      : Math.min(5, Math.max(1, Number(settings.retry_count) || 3));
    const maxHourlyRetries = Math.min(6, Math.max(0, Number(settings.max_hourly_retries ?? 3)));

    let lastError = null;
    for (let attempt = 1; attempt <= maxInstantAttempts; attempt++) {
      try {
        if (await isJobCancelled(job.id)) {
          throw new Error(JOB_CANCELLED_ERR);
        }
        if (attempt > 1) {
          await log(
            `Instant Retry (${attempt}/${maxInstantAttempts}) after 5s pause...`,
            'warn'
          );
          await new Promise((r) => setTimeout(r, 5000));
        }

        const res = await runSingleScrapeAttempt({
          jobId: job.id,
          settings,
          mappings: mappings || [],
          targetDate,
          whCode: job.wh_code,
          isTest,
          isManualReview,
          log,
        });

        const nextStatus = isManualReview ? 'awaiting_review' : 'done';
        const storeResultData = isTest || isManualReview;

        await supabase
          .from('cuboid_jobs')
          .update({
            status: nextStatus,
            records_count: res.count,
            result_data: storeResultData ? res.data : null,
            logs: jobLogs,
            error_message: null,
            next_retry_at: null,
            is_critical_alert: false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', job.id);

        if (!isTest && !isManualReview) {
          lastSyncMeta = {
            last_sync_date: targetDate,
            last_sync_status: 'done',
            last_sync_count: res.count,
            last_error: null,
          };

          // CUBOID ডেটা সেভ হলে ওই দিনের অ্যালার্ট ও পুরোনো রিট্রাই টাইমার অটো-রিজলভ
          await resolveSystemAlert(alertKey, {
            job_id: job.id,
            records_count: res.count,
            warehouses_processed: res.warehousesProcessed,
            resolved_by: RUNNER_LABEL,
          });
          await supabase
            .from('cuboid_jobs')
            .update({ next_retry_at: null, is_critical_alert: false })
            .eq('target_date', targetDate)
            .eq('status', 'error');

          if (settings.notify_on_success) {
            const msg = [
              `✅ CUBOID Stock Sync Successful`,
              `Date: ${targetDate} (Round #${currentRound})`,
              `Records Saved: ${res.count} (${res.warehousesProcessed} WH)`,
              `Runner: ${RUNNER_LABEL}`,
              `Time: ${formatDhakaNow()}`,
            ].join('\n');
            await sendSystemNotification(settings, settings, msg, log);
          }
        }
        return;
      } catch (err) {
        if (err && err.message === JOB_CANCELLED_ERR) {
          await log('Extraction stopped manually by user.', 'warn');
          await supabase
            .from('cuboid_jobs')
            .update({
              status: 'cancelled',
              error_message: 'Stopped manually by user.',
              next_retry_at: null,
              logs: jobLogs,
              is_critical_alert: false,
              updated_at: new Date().toISOString(),
            })
            .eq('id', job.id);
          return;
        }
        lastError = err;
        await log(`Instant attempt ${attempt}/${maxInstantAttempts} failed: ${err.message}`, 'err');
      }
    }

    const finalErr = lastError ? lastError.message : 'Unknown scraping error';

    const canFallback =
      !isTest &&
      Boolean(settings.fallback_to_pc_on_error) &&
      job.target_runner !== 'CLOUD' &&
      (await hasOnlineOfficePc());

    if (canFallback) {
      await log(
        'Cloud attempts exhausted. Online office PC detected — handing off job to Daily Helper PC...',
        'warn'
      );
      await supabase.from('cuboid_jobs').insert({
        job_type: job.job_type,
        trigger_source: 'FALLBACK_PC',
        target_runner: 'ANY_PC',
        status: 'pending',
        target_date: targetDate,
        retry_round: currentRound,
        logs: [
          {
            time: getDhakaTimeHMS(),
            level: 'warn',
            message: `Auto-Failover from Google Cloud (${finalErr.slice(0, 100)}). Waiting for online office PC...`,
          },
        ],
      });
    }

    // Scheduled CUBOID ফেইল করলে ১ ঘণ্টা পরপর সর্বোচ্চ ৩ বার ফলো-আপ রিট্রাই শিডিউল
    const hasMoreHourlyRetries = isScheduled && currentRound < maxHourlyRetries;
    const nextRetryIso = hasMoreHourlyRetries
      ? new Date(Date.now() + ONE_HOUR_MS).toISOString()
      : null;

    if (hasMoreHourlyRetries) {
      await log(
        `Scheduled CUBOID Hourly Retry ${currentRound + 1}/${maxHourlyRetries} at ${formatDhakaDateTime(
          nextRetryIso
        )}.`,
        'warn'
      );
    } else if (isScheduled) {
      await log(
        `CRITICAL: All ${maxHourlyRetries} CUBOID hourly retry rounds exhausted for ${targetDate}!`,
        'err'
      );
    }

    await supabase
      .from('cuboid_jobs')
      .update({
        status: 'error',
        error_message: finalErr,
        next_retry_at: nextRetryIso,
        logs: jobLogs,
        is_critical_alert: !isTest && !canFallback,
        alert_acknowledged: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    if (!isTest) {
      lastSyncMeta = {
        ...lastSyncMeta,
        last_sync_date: targetDate,
        last_sync_status: 'error',
        last_error: finalErr,
      };

      if (isScheduled) {
        await upsertSystemAlert({
          alertKey,
          moduleName: 'CUBOID',
          alertDate: targetDate,
          severity: hasMoreHourlyRetries ? 'warning' : 'critical',
          title: hasMoreHourlyRetries
            ? `CUBOID Stock Sync Failed (Retry ${currentRound + 1}/${maxHourlyRetries} in 1 Hour)`
            : `CRITICAL: CUBOID Stock Missing for ${targetDate}`,
          message: hasMoreHourlyRetries
            ? `CUBOID scrape failed on round #${currentRound} (${finalErr.slice(
                0,
                180
              )}). Next automatic retry scheduled at ${formatDhakaDateTime(nextRetryIso)}.`
            : `CUBOID data did not store for ${targetDate} after instant retries + ${maxHourlyRetries} hourly retries. Last error: ${finalErr.slice(
                0,
                220
              )}`,
          details: {
            job_id: job.id,
            retry_round: currentRound,
            max_hourly_retries: maxHourlyRetries,
            next_retry_at: nextRetryIso,
            error_message: finalErr,
            runner: RUNNER_LABEL,
          },
        });
      }

      if (!canFallback && settings.notify_on_error) {
        const alertMsg = [
          hasMoreHourlyRetries
            ? `⚠️ CUBOID Stock Sync Failed (Hourly Retry ${currentRound + 1}/${maxHourlyRetries} in 1h)`
            : `🚨 CRITICAL: CUBOID Stock Sync FAILED`,
          `Date: ${targetDate}`,
          `Runner: ${RUNNER_LABEL}`,
          `Error: ${finalErr.slice(0, 220)}`,
          nextRetryIso ? `Next Retry: ${formatDhakaDateTime(nextRetryIso)}` : `Action: Run manual fetch now`,
          `Time: ${formatDhakaNow()}`,
        ].join('\n');
        await sendSystemNotification(settings, settings, alertMsg, log);
      }
    }
  } catch (fatalErr) {
    await log(`Fatal Error: ${fatalErr.message}`, 'err');
    await supabase
      .from('cuboid_jobs')
      .update({
        status: 'error',
        error_message: fatalErr.message,
        logs: jobLogs,
        is_critical_alert: !isTest,
        alert_acknowledged: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);
  } finally {
    isBusy = false;
    await sendHeartbeat();
  }
}

async function pollPendingCloudJobs() {
  if (isBusy) return;
  try {
    const { data: pendingJobs } = await supabase
      .from('cuboid_jobs')
      .select('*')
      .eq('status', 'pending')
      .in('target_runner', ['CLOUD', 'AUTO'])
      .order('created_at', { ascending: true })
      .limit(1);

    const candidate = pendingJobs && pendingJobs[0];
    if (!candidate) return;

    const { data: claimed } = await supabase
      .from('cuboid_jobs')
      .update({
        status: 'running',
        claimed_by: RUNNER_LABEL,
        updated_at: new Date().toISOString(),
      })
      .eq('id', candidate.id)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (claimed) {
      await executeCuboidJobOnCloud(claimed);
    }
  } catch (err) {
    console.error('Job poll error:', err.message);
  }
}

async function checkAndRunDueCuboidHourlyRetry(settings) {
  if (isBusy) return false;
  try {
    const maxHourlyRetries = Math.min(6, Math.max(0, Number(settings?.max_hourly_retries ?? 3)));
    if (maxHourlyRetries <= 0) return false;

    const nowIso = new Date().toISOString();
    const { data: dueJobs } = await supabase
      .from('cuboid_jobs')
      .select('*')
      .eq('job_type', 'scheduled_scrape')
      .eq('status', 'error')
      .not('next_retry_at', 'is', null)
      .lte('next_retry_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1);

    const due = dueJobs && dueJobs[0];
    if (!due) return false;

    const targetDate = String(due.target_date || getDhakaDateStr(0)).split('T')[0];

    // পুরোনো জবের next_retry_at ক্লিয়ার করা
    await supabase
      .from('cuboid_jobs')
      .update({ next_retry_at: null, updated_at: nowIso })
      .eq('id', due.id);

    // ইতিমধ্যে ওই তারিখের CUBOID ডেটা সেভ হয়ে গিয়ে থাকলে রিট্রাই স্কিপ ও অ্যালার্ট রিজলভ
    if (await hasCuboidStockStoredForDate(targetDate)) {
      await resolveSystemAlert(`CUBOID:${targetDate}`, {
        note: 'Stock data already stored before scheduled hourly retry.',
      });
      return true;
    }

    const nextRound = Number(due.retry_round || 0) + 1;
    if (nextRound > maxHourlyRetries) return false;

    const runnerPref = settings.default_runner || 'AUTO';
    const { data: createdRetry } = await supabase
      .from('cuboid_jobs')
      .insert({
        job_type: 'scheduled_scrape',
        trigger_source: `HOURLY_RETRY_${nextRound}`,
        target_runner: runnerPref,
        status: 'pending',
        target_date: targetDate,
        retry_round: nextRound,
        logs: [
          {
            time: getDhakaTimeHMS(),
            level: 'warn',
            message: `CUBOID Hourly Retry ${nextRound}/${maxHourlyRetries} started (1 hour after previous failure) for ${targetDate}.`,
          },
        ],
      })
      .select('*')
      .single();

    if (createdRetry && (runnerPref === 'CLOUD' || runnerPref === 'AUTO')) {
      const { data: claimed } = await supabase
        .from('cuboid_jobs')
        .update({
          status: 'running',
          claimed_by: RUNNER_LABEL,
          updated_at: new Date().toISOString(),
        })
        .eq('id', createdRetry.id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();

      if (claimed) {
        await executeCuboidJobOnCloud(claimed);
      }
    }
    return true;
  } catch (err) {
    console.error('CUBOID hourly retry check error:', err.message);
    return false;
  }
}

// ============================================================================
// MASTER 1-MINUTE CRON SCHEDULER (AUTO BACKUP + CUBOID + HOURLY RETRIES)
// ============================================================================

cron.schedule('* * * * *', async () => {
  // ১. ডাইনামিক Auto Database Backup ও তার ১ ঘণ্টা পরপর ৩ বার রিট্রাই
  checkAndRunScheduledDatabaseBackup().catch((err) => {
    console.error('Backup cron error:', err.message);
  });

  // ২. CUBOID অটো-সিঙ্ক ও তার ১ ঘণ্টা পরপর ৩ বার রিট্রাই
  if (isBusy) return;
  try {
    const { data: settings } = await supabase
      .from('automation_settings')
      .select(
        'is_active, fetch_time, is_previous_day_stock, default_runner, max_hourly_retries'
      )
      .limit(1)
      .maybeSingle();

    if (!settings || !settings.is_active) return;

    // আগে কোনো ফেইল করা CUBOID জবের ১ ঘণ্টা পরের রিট্রাই বাকি থাকলে আগে সেটি চালানো
    const ranHourlyRetry = await checkAndRunDueCuboidHourlyRetry(settings);
    if (ranHourlyRetry || !settings.fetch_time) return;

    const currentHHMM = getDhakaTimeHHMM();
    const targetHHMM = String(settings.fetch_time).substring(0, 5);
    const todayDhaka = getDhakaDateStr(0);
    const cronKey = `${todayDhaka} ${currentHHMM}`;

    if (currentHHMM === targetHHMM && lastCronKey !== cronKey) {
      lastCronKey = cronKey;
      const targetDate = getDhakaDateStr(settings.is_previous_day_stock ? -1 : 0);
      const runnerPref = settings.default_runner || 'AUTO';

      console.log(`⏰ Scheduled Match (${currentHHMM} GMT+6). Target stock date: ${targetDate}`);

      const { data: createdJob, error } = await supabase
        .from('cuboid_jobs')
        .insert({
          job_type: 'scheduled_scrape',
          trigger_source: 'AUTO_CRON',
          target_runner: runnerPref,
          status: 'pending',
          target_date: targetDate,
          retry_round: 0,
          logs: [
            {
              time: getDhakaTimeHMS(),
              level: 'info',
              message: `Scheduled auto-sync triggered at ${currentHHMM} GMT+6 for stock date ${targetDate}.`,
            },
          ],
        })
        .select('*')
        .single();

      if (error) {
        console.error('Failed to queue scheduled job:', error.message);
        return;
      }

      if (createdJob && (runnerPref === 'CLOUD' || runnerPref === 'AUTO')) {
        const { data: claimed } = await supabase
          .from('cuboid_jobs')
          .update({
            status: 'running',
            claimed_by: RUNNER_LABEL,
            updated_at: new Date().toISOString(),
          })
          .eq('id', createdJob.id)
          .eq('status', 'pending')
          .select('*')
          .maybeSingle();

        if (claimed) {
          await executeCuboidJobOnCloud(claimed);
        }
      }
    }
  } catch (err) {
    console.error('Cron Error:', err.message);
  }
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    runner: RUNNER_LABEL,
    usingServiceRole: HAS_SERVICE_ROLE_KEY,
    status: isBusy || isBackupRunning ? 'busy' : 'online',
    cuboidBusy: isBusy,
    backupRunning: isBackupRunning,
    lastSyncMeta,
    lastBackupMeta,
    dhakaTime: formatDhakaNow(),
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, async () => {
  console.log(
    `🤖 CUBOID & Auto-Backup Cloud Server running on port ${PORT} (${formatDhakaNow()}) | service_role=${HAS_SERVICE_ROLE_KEY}`
  );
  await sendHeartbeat('online');
  setInterval(() => sendHeartbeat(), 30000);
  setInterval(() => pollPendingCloudJobs(), 4000);
  setInterval(() => pollPendingBackupJobs(), 4000);
});

process.on('SIGINT', async () => {
  await sendHeartbeat('offline');
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await sendHeartbeat('offline');
  process.exit(0);
});