require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const cron = require('node-cron');
const os = require('os');

const app = express();
app.use(cors());
app.use(express.json());

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const CLOUD_ID = 'cloud-gcp-vm';
const RUNNER_LABEL = 'Google Cloud VM';
const HOSTNAME = os.hostname();
const JOB_CANCELLED_ERR = '__JOB_CANCELLED__';

const BROWSER_OPTIONS = {
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
};

let isBusy = false;
let lastCronKey = '';
let lastSyncMeta = {
  last_sync_date: null,
  last_sync_status: null,
  last_sync_count: 0,
  last_error: null,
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

function formatDhakaNow() {
  return (
    new Date().toLocaleString('en-GB', {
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

async function sendHeartbeat(overrideStatus) {
  const effectiveStatus = overrideStatus || (isBusy ? 'busy' : 'online');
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

    await supabase.from('cuboid_server_status').upsert(payload, { onConflict: 'id' });
  } catch (err) {
    console.error('Heartbeat error:', err.message);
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
              if (col0.toLowerCase().includes('no data') || col0.toLowerCase().includes('no matching')) {
                return;
              }
              const pCode = (cols[1].innerText || cols[1].textContent || '').trim();
              const pName = (cols[2].innerText || cols[2].textContent || '').trim();
              const qtyRaw = (cols[4].innerText || cols[4].textContent || '0').replace(/,/g, '').trim();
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

    // Manual fetch waits for user review popup before saving to DB
    if (isManualReview) {
      await log(
        `Extraction complete! ${allExtractedData.length} items across ${warehousesProcessed} WH ready for Review & Save.`,
        'ok'
      );
      return { count: allExtractedData.length, data: allExtractedData, warehousesProcessed };
    }

    // Scheduled auto-sync saves directly to DB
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
    console.log(`[${entry.time}] [${level.toUpperCase()}] ${message}`);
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

  try {
    await log(`Claimed by ${RUNNER_LABEL} (${job.job_type}).`);

    const [{ data: settings, error: setErr }, { data: mappings, error: mapErr }] = await Promise.all([
      supabase.from('automation_settings').select('*').limit(1).maybeSingle(),
      supabase.from('warehouse_mappings').select('*').order('donor_wh_code', { ascending: true }),
    ]);

    if (setErr || !settings || !settings.donor_url) {
      throw new Error('CUBOID automation settings or donor_url not configured.');
    }
    if (mapErr) throw new Error(`Mappings error: ${mapErr.message}`);

    const targetDate =
      job.target_date || getDhakaDateStr(settings.is_previous_day_stock ? -1 : 0);
    const maxAttempts = isTest ? 1 : Math.min(5, Math.max(1, Number(settings.retry_count) || 3));

    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (await isJobCancelled(job.id)) {
          throw new Error(JOB_CANCELLED_ERR);
        }
        if (attempt > 1) {
          await log(`Retrying CUBOID scrape (Attempt ${attempt}/${maxAttempts})...`, 'warn');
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
          if (settings.whatsapp_enabled && settings.notify_on_success) {
            const msg = [
              `✅ CUBOID Stock Sync Successful`,
              `Date: ${targetDate}`,
              `Records Saved: ${res.count} (${res.warehousesProcessed} WH)`,
              `Runner: ${RUNNER_LABEL}`,
              `Time: ${formatDhakaNow()}`,
            ].join('\n');
            await sendFreeWhatsAppAlert(settings, msg, log);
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
              logs: jobLogs,
              is_critical_alert: false,
              updated_at: new Date().toISOString(),
            })
            .eq('id', job.id);
          return;
        }
        lastError = err;
        await log(`Attempt ${attempt}/${maxAttempts} failed: ${err.message}`, 'err');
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
        logs: [
          {
            time: getDhakaTimeHMS(),
            level: 'warn',
            message: `Auto-Failover from Google Cloud (${finalErr.slice(0, 100)}). Waiting for online office PC...`,
          },
        ],
      });
    }

    await supabase
      .from('cuboid_jobs')
      .update({
        status: 'error',
        error_message: finalErr,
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

      if (!canFallback && settings.whatsapp_enabled && settings.notify_on_error) {
        const alertMsg = [
          `🚨 CRITICAL: CUBOID Stock Sync FAILED`,
          `Date: ${targetDate}`,
          `Runner: ${RUNNER_LABEL}`,
          `Error: ${finalErr.slice(0, 220)}`,
          `Time: ${formatDhakaNow()}`,
        ].join('\n');
        await sendFreeWhatsAppAlert(settings, alertMsg, log);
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
    await sendHeartbeat('online');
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

cron.schedule('* * * * *', async () => {
  if (isBusy) return;
  try {
    const { data: settings } = await supabase
      .from('automation_settings')
      .select('is_active, fetch_time, is_previous_day_stock, default_runner')
      .limit(1)
      .maybeSingle();

    if (!settings || !settings.is_active || !settings.fetch_time) return;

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
    status: isBusy ? 'busy' : 'online',
    dhakaTime: formatDhakaNow(),
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, async () => {
  console.log(`🤖 CUBOID Cloud Server running on port ${PORT} (${formatDhakaNow()})`);
  await sendHeartbeat('online');
  setInterval(() => sendHeartbeat(), 30000);
  setInterval(() => pollPendingCloudJobs(), 4000);
});

process.on('SIGINT', async () => {
  await sendHeartbeat('offline');
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await sendHeartbeat('offline');
  process.exit(0);
});