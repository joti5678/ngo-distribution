import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

function getDhakaDateStr(offsetDays = 0): string {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function getDhakaHHMM(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
}

function getDhakaHMS(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
}

function formatDhakaNow(): string {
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

function normalizeWorkers(rows: any[]) {
  const now = Date.now();
  return (rows || []).map((w) => {
    const hbTime = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
    const isFresh = hbTime > 0 && Math.abs(now - hbTime) < 90000;
    let status: 'online' | 'busy' | 'paused' | 'offline' = 'offline';
    if (isFresh && w.status !== 'offline') {
      if (w.status === 'busy') status = 'busy';
      else if (w.status === 'paused' || w.is_paused) status = 'paused';
      else status = 'online';
    }
    return {
      worker_id: w.worker_id,
      worker_name: w.worker_name,
      hostname: w.hostname || null,
      status,
      browser_ready: Boolean(w.browser_ready),
      last_heartbeat: w.last_heartbeat || null,
    };
  });
}

function normalizeCloudServer(row: any) {
  if (!row) {
    return {
      id: 'cloud-gcp-vm',
      runner_name: 'Google Cloud VM (Auto Server)',
      status: 'offline' as const,
      hostname: null,
      ip_address: null,
      last_heartbeat: null,
      last_sync_date: null,
      last_sync_status: null,
      last_sync_count: 0,
      last_error: null,
    };
  }
  const hbTime = row.last_heartbeat ? new Date(row.last_heartbeat).getTime() : 0;
  const isFresh = hbTime > 0 && Math.abs(Date.now() - hbTime) < 90000;
  const effectiveStatus: 'online' | 'busy' | 'offline' = !isFresh
    ? 'offline'
    : row.status === 'busy'
    ? 'busy'
    : 'online';

  return {
    ...row,
    status: effectiveStatus,
  };
}

async function sendFreeWhatsAppMessage(params: {
  provider: string;
  phone?: string | null;
  apiKey?: string | null;
  webhookUrl?: string | null;
  message: string;
}): Promise<{ ok: boolean; detail: string }> {
  const provider = (params.provider || 'callmebot').toLowerCase();

  if (provider === 'callmebot') {
    const cleanPhone = String(params.phone || '').replace(/[^\d+]/g, '');
    const apiKey = String(params.apiKey || '').trim();
    if (!cleanPhone || !apiKey) {
      return { ok: false, detail: 'WhatsApp phone number and CallMeBot API Key are required.' };
    }
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
      cleanPhone
    )}&text=${encodeURIComponent(params.message)}&apikey=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const bodyText = (await res.text()).trim();
    if (!res.ok || /error|invalid|wrong/i.test(bodyText)) {
      return {
        ok: false,
        detail: `CallMeBot rejected request (${res.status}): ${bodyText.slice(0, 180)}`,
      };
    }
    return { ok: true, detail: 'WhatsApp notification sent via CallMeBot.' };
  }

  const webhookUrl = String(params.webhookUrl || '').trim();
  if (!webhookUrl) {
    return { ok: false, detail: 'Custom Webhook URL is required.' };
  }

  if (webhookUrl.includes('{message}') || webhookUrl.includes('{text}')) {
    const filledUrl = webhookUrl
      .replace(/\{message\}|\{text\}/g, encodeURIComponent(params.message))
      .replace(/\{phone\}/g, encodeURIComponent(String(params.phone || '')));
    const res = await fetch(filledUrl, { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, detail: `Webhook returned HTTP ${res.status}` };
    }
    return { ok: true, detail: 'Notification sent via Custom Webhook (GET).' };
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: params.phone || '',
      message: params.message,
      text: params.message,
    }),
  });
  if (!res.ok) {
    const errTxt = (await res.text()).slice(0, 160);
    return { ok: false, detail: `Webhook failed (${res.status}): ${errTxt}` };
  }
  return { ok: true, detail: 'Notification sent via Custom Webhook (POST).' };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const jobId = req.nextUrl.searchParams.get('jobId');

    const todayDhaka = getDhakaDateStr(0);
    const yesterdayDhaka = getDhakaDateStr(-1);
    const weekAgoDhaka = getDhakaDateStr(-6);

    const [
      { data: settingsRow },
      { data: warehouses },
      { data: mappings },
      { data: cloudRow },
      { data: workerRows },
      { data: recentJobs },
      { data: recentStockRows },
    ] = await Promise.all([
      supabase.from('automation_settings').select('*').limit(1).maybeSingle(),
      supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
      supabase
        .from('warehouse_mappings')
        .select('*')
        .order('donor_wh_code', { ascending: true }),
      supabase.from('cuboid_server_status').select('*').eq('id', 'cloud-gcp-vm').maybeSingle(),
      supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true }),
      supabase
        .from('cuboid_jobs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(25),
      supabase
        .from('donor_warehouse_stock')
        .select('stock_date, warehouse_code')
        .gte('stock_date', weekAgoDhaka)
        .lte('stock_date', todayDhaka),
    ]);

    const cloudServer = normalizeCloudServer(cloudRow);
    const pcWorkers = normalizeWorkers(workerRows || []);

    const countByDate = new Map<string, { rows: number; warehouses: Set<string> }>();
    for (const r of recentStockRows || []) {
      const d = String(r.stock_date || '').slice(0, 10);
      if (!d) continue;
      if (!countByDate.has(d)) countByDate.set(d, { rows: 0, warehouses: new Set() });
      const entry = countByDate.get(d)!;
      entry.rows += 1;
      if (r.warehouse_code) entry.warehouses.add(String(r.warehouse_code));
    }

    const dailyCoverage = Array.from({ length: 7 }, (_, idx) => {
      const dateStr = getDhakaDateStr(-idx);
      const hit = countByDate.get(dateStr);
      return {
        date: dateStr,
        rows: hit ? hit.rows : 0,
        warehouses: hit ? hit.warehouses.size : 0,
      };
    });

    const isPrevDay = settingsRow?.is_previous_day_stock ?? true;
    const expectedStockDate = isPrevDay ? yesterdayDhaka : todayDhaka;
    const scheduledHHMM = settingsRow?.fetch_time
      ? String(settingsRow.fetch_time).substring(0, 5)
      : '00:45';
    const currentHHMM = getDhakaHHMM();
    const expectedCoverage = countByDate.get(expectedStockDate);
    const isMissingExpectedDate =
      Boolean(settingsRow?.is_active) &&
      currentHHMM > scheduledHHMM &&
      (!expectedCoverage || expectedCoverage.rows === 0);

    const unackedErrorJobs = (recentJobs || []).filter(
      (j: any) => j.is_critical_alert && !j.alert_acknowledged
    );

    let activeJob = null;
    if (jobId) {
      activeJob = (recentJobs || []).find((j: any) => j.id === jobId) || null;
      if (!activeJob) {
        const { data: fetchedJob } = await supabase
          .from('cuboid_jobs')
          .select('*')
          .eq('id', jobId)
          .maybeSingle();
        activeJob = fetchedJob || null;
      }
    }

    const safeSettings = settingsRow
      ? {
          id: settingsRow.id,
          is_active: Boolean(settingsRow.is_active),
          fetch_time: settingsRow.fetch_time
            ? String(settingsRow.fetch_time).substring(0, 5)
            : '00:45',
          timezone: settingsRow.timezone || 'Asia/Dhaka',
          is_previous_day_stock: settingsRow.is_previous_day_stock ?? true,
          donor_url: settingsRow.donor_url || '',
          has_credentials: Boolean(
            settingsRow.donor_url && settingsRow.donor_username && settingsRow.donor_password
          ),
          masked_user: settingsRow.donor_username
            ? `${String(settingsRow.donor_username).slice(0, 3)}***`
            : 'Not set',
          default_runner: settingsRow.default_runner || 'AUTO',
          retry_count: Number(settingsRow.retry_count) || 3,
          fallback_to_pc_on_error: settingsRow.fallback_to_pc_on_error ?? true,
          whatsapp_enabled: Boolean(settingsRow.whatsapp_enabled),
          whatsapp_provider: settingsRow.whatsapp_provider || 'callmebot',
          whatsapp_phone: settingsRow.whatsapp_phone || '',
          has_whatsapp_api_key: Boolean(settingsRow.whatsapp_api_key),
          whatsapp_webhook_url: settingsRow.whatsapp_webhook_url || '',
          notify_on_success: settingsRow.notify_on_success ?? true,
          notify_on_error: settingsRow.notify_on_error ?? true,
          updated_at: settingsRow.updated_at || null,
        }
      : null;

    return NextResponse.json(
      {
        today_dhaka: todayDhaka,
        yesterday_dhaka: yesterdayDhaka,
        expected_stock_date: expectedStockDate,
        settings: safeSettings,
        warehouses: warehouses || [],
        mappings: mappings || [],
        cloud_server: cloudServer,
        pc_workers: pcWorkers,
        jobs: recentJobs || [],
        active_job: activeJob,
        daily_coverage: dailyCoverage,
        missing_date_alert: isMissingExpectedDate
          ? {
              date: expectedStockDate,
              scheduled_time: scheduledHHMM,
              message: `No CUBOID stock records found for ${expectedStockDate} (scheduled at ${scheduledHHMM} GMT+6).`,
            }
          : null,
        critical_alerts: unackedErrorJobs,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { action, payload, managementPassword, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    const { data: settingsRow } = await supabase
      .from('automation_settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    // কেন্দ্রীয় Supabase Common Master Password যাচাই (managementPassword বা masterPassword দুটোই গ্রহণ করবে)
    const suppliedPassword = String(masterPassword ?? managementPassword ?? '');
    const verifyCommonMaster = async () => verifyGlobalMasterPassword(suppliedPassword);

    // 1. Unlock Portal Login Access
    if (action === 'unlock_credentials') {
      if (!(await verifyCommonMaster())) {
        return NextResponse.json({ error: 'Incorrect Common Master Password.' }, { status: 403 });
      }
      return NextResponse.json({
        ok: true,
        credentials: {
          donor_url: settingsRow?.donor_url || '',
          donor_username: settingsRow?.donor_username || '',
          donor_password: settingsRow?.donor_password || '',
        },
      });
    }

    // 2. Save Settings
    if (action === 'save_settings') {
      const updateObj: Record<string, any> = {
        is_active: Boolean(payload?.is_active),
        fetch_time: `${String(payload?.fetch_time || '00:45').substring(0, 5)}:00`,
        timezone: payload?.timezone || 'Asia/Dhaka',
        is_previous_day_stock: payload?.is_previous_day_stock ?? true,
        default_runner: payload?.default_runner || 'AUTO',
        retry_count: Math.min(5, Math.max(1, Number(payload?.retry_count) || 3)),
        fallback_to_pc_on_error: payload?.fallback_to_pc_on_error ?? true,
        whatsapp_enabled: Boolean(payload?.whatsapp_enabled),
        whatsapp_provider: payload?.whatsapp_provider || 'callmebot',
        whatsapp_phone: String(payload?.whatsapp_phone || '').trim() || null,
        whatsapp_webhook_url: String(payload?.whatsapp_webhook_url || '').trim() || null,
        notify_on_success: payload?.notify_on_success ?? true,
        notify_on_error: payload?.notify_on_error ?? true,
        updated_at: new Date().toISOString(),
      };

      if (payload?.whatsapp_api_key && String(payload.whatsapp_api_key).trim()) {
        updateObj.whatsapp_api_key = String(payload.whatsapp_api_key).trim();
      }

      if (payload?.credentials_unlocked) {
        if (!(await verifyCommonMaster())) {
          return NextResponse.json(
            { error: 'Invalid Common Master Password for portal login changes.' },
            { status: 403 }
          );
        }
        if (payload?.donor_url !== undefined) {
          updateObj.donor_url = String(payload.donor_url || '').trim();
        }
        if (payload?.donor_username !== undefined) {
          updateObj.donor_username = String(payload.donor_username || '').trim();
        }
        if (payload?.donor_password && String(payload.donor_password).trim()) {
          updateObj.donor_password = String(payload.donor_password).trim();
        }
      }

      if (settingsRow?.id) {
        const { error } = await supabase
          .from('automation_settings')
          .update(updateObj)
          .eq('id', settingsRow.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('automation_settings').insert([updateObj]);
        if (error) throw error;
      }

      return NextResponse.json({ ok: true, message: 'Automation settings saved successfully.' });
    }

    // 3. Save Mappings
    if (action === 'save_mappings') {
      const incoming: any[] = Array.isArray(payload?.mappings) ? payload.mappings : [];
      const removedIds: string[] = Array.isArray(payload?.removed_ids) ? payload.removed_ids : [];

      for (const delId of removedIds) {
        if (delId && !String(delId).startsWith('temp-')) {
          await supabase.from('warehouse_mappings').delete().eq('id', delId);
        }
      }

      for (const map of incoming) {
        const code = String(map?.donor_wh_code || '').trim();
        const sysId = String(map?.system_wh_id || '').trim();
        if (!code || !sysId) continue;

        const rowPayload = {
          donor_wh_code: code,
          donor_wh_name: String(map?.donor_wh_name || '').trim() || null,
          system_wh_id: sysId,
        };

        if (map.id && !String(map.id).startsWith('temp-')) {
          const { error } = await supabase
            .from('warehouse_mappings')
            .update(rowPayload)
            .eq('id', map.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('warehouse_mappings').insert([rowPayload]);
          if (error) throw error;
        }
      }

      return NextResponse.json({ ok: true, message: 'Warehouse mappings saved successfully.' });
    }

    // 4. Trigger Live Scrape / Test Scrape Job
    if (action === 'trigger_job') {
      const jobType = payload?.job_type === 'test_scrape' ? 'test_scrape' : 'manual_scrape';
      const targetRunner = String(
        payload?.target_runner || settingsRow?.default_runner || 'AUTO'
      ).trim();
      const targetDate = String(payload?.target_date || getDhakaDateStr(-1)).trim();
      const whCode = payload?.wh_code ? String(payload.wh_code).trim() : null;
      const showBrowser = Boolean(payload?.show_browser);

      if (jobType === 'test_scrape' && !whCode) {
        return NextResponse.json(
          { error: 'Please select a Donor Warehouse to test.' },
          { status: 400 }
        );
      }

      const [{ data: cloudRow }, { data: workerRows }] = await Promise.all([
        supabase.from('cuboid_server_status').select('*').eq('id', 'cloud-gcp-vm').maybeSingle(),
        supabase.from('gdt_workers').select('*'),
      ]);

      const cloud = normalizeCloudServer(cloudRow);
      const pcs = normalizeWorkers(workerRows || []);
      const onlinePcs = pcs.filter((w) => w.status === 'online' || w.status === 'busy');

      if (targetRunner === 'CLOUD' && cloud.status === 'offline') {
        return NextResponse.json(
          {
            error:
              'Google Cloud VM is currently OFFLINE. Switch Runner to "Any Online Office PC" or check the Cloud VM.',
          },
          { status: 400 }
        );
      }

      if (targetRunner === 'ANY_PC' && onlinePcs.length === 0) {
        return NextResponse.json(
          {
            error:
              'No online Daily Helper PC found. Start Daily Helper on an office PC or switch Runner to Google Cloud.',
          },
          { status: 400 }
        );
      }

      if (targetRunner === 'AUTO' && cloud.status === 'offline' && onlinePcs.length === 0) {
        return NextResponse.json(
          {
            error:
              'Both Google Cloud VM and all Daily Helper PCs are currently OFFLINE. Start at least one runner first.',
          },
          { status: 400 }
        );
      }

      if (targetRunner !== 'AUTO' && targetRunner !== 'CLOUD' && targetRunner !== 'ANY_PC') {
        const chosenPc = pcs.find((w) => w.worker_id === targetRunner);
        if (!chosenPc || chosenPc.status === 'offline' || chosenPc.status === 'paused') {
          return NextResponse.json(
            {
              error: `Selected PC is currently ${
                chosenPc ? chosenPc.status.toUpperCase() : 'OFFLINE'
              }. Choose another runner or Auto.`,
            },
            { status: 400 }
          );
        }
      }

      const initLog = [
        {
          time: getDhakaHMS(),
          level: 'info',
          message: `Job queued (${
            jobType === 'test_scrape'
              ? `Test WH ${whCode}`
              : `Manual Fetch for ${targetDate} — Review before Save`
          }) → Target: ${targetRunner}`,
        },
      ];

      const { data: createdJob, error } = await supabase
        .from('cuboid_jobs')
        .insert({
          job_type: jobType,
          trigger_source: 'MANUAL',
          target_runner: targetRunner,
          status: 'pending',
          target_date: targetDate,
          wh_code: whCode,
          show_browser: showBrowser,
          logs: initLog,
        })
        .select('*')
        .single();

      if (error) throw error;

      return NextResponse.json({
        ok: true,
        job: createdJob,
        message:
          jobType === 'test_scrape'
            ? `Live test queued for WH [${whCode}]. Watch live logs below.`
            : `Extraction started for ${targetDate}. A review popup will appear before saving.`,
      });
    }

    // 5. Stop / Cancel a Pending or Running Job
    if (action === 'stop_job') {
      const targetJobId = String(payload?.job_id || '').trim();

      let query = supabase
        .from('cuboid_jobs')
        .select('*')
        .in('status', ['pending', 'running']);

      if (targetJobId) {
        query = query.eq('id', targetJobId);
      }

      const { data: runningJobs } = await query;
      if (!runningJobs || runningJobs.length === 0) {
        return NextResponse.json({ ok: true, message: 'No active running job to stop.' });
      }

      for (const j of runningJobs) {
        const nextLogs = Array.isArray(j.logs) ? [...j.logs] : [];
        nextLogs.push({
          time: getDhakaHMS(),
          level: 'warn',
          message: 'Stop requested by user. Cancelling browser extraction...',
        });
        await supabase
          .from('cuboid_jobs')
          .update({
            status: 'cancelled',
            error_message: 'Stopped manually by user.',
            is_critical_alert: false,
            logs: nextLogs,
            updated_at: new Date().toISOString(),
          })
          .eq('id', j.id);
      }

      return NextResponse.json({
        ok: true,
        message: `Stop signal sent to ${runningJobs.length} active job(s). Process will halt immediately.`,
      });
    }

    // 6. Confirm & Save Extracted Manual Fetch Data to DB
    if (action === 'commit_manual_job') {
      const targetJobId = String(payload?.job_id || '').trim();
      if (!targetJobId) {
        return NextResponse.json({ error: 'Job ID is required.' }, { status: 400 });
      }

      const { data: job, error: fetchErr } = await supabase
        .from('cuboid_jobs')
        .select('*')
        .eq('id', targetJobId)
        .maybeSingle();

      if (fetchErr || !job) {
        return NextResponse.json({ error: 'Extracted job not found.' }, { status: 404 });
      }

      if (job.status === 'done') {
        return NextResponse.json(
          { error: 'This extracted data was already saved.' },
          { status: 400 }
        );
      }

      const extractedRows: any[] = Array.isArray(job.result_data) ? job.result_data : [];
      if (extractedRows.length === 0) {
        return NextResponse.json(
          { error: 'No extracted rows available to save in this job.' },
          { status: 400 }
        );
      }

      const saveDate = String(
        payload?.target_date || job.target_date || getDhakaDateStr(-1)
      ).trim();
      const nowIso = new Date().toISOString();

      const { error: delErr } = await supabase
        .from('donor_warehouse_stock')
        .delete()
        .eq('stock_date', saveDate);
      if (delErr) throw new Error(`DB Delete Error: ${delErr.message}`);

      const dbPayload = extractedRows.map((item) => ({
        warehouse_code: String(item.warehouse_code || item.donor_warehouse_code || '').trim(),
        warehouse_name: String(
          item.warehouse_name || item.warehouse_code || item.donor_warehouse_code || ''
        ).trim(),
        product_code: String(item.product_code || '').trim(),
        product_name: String(item.product_name || '').trim(),
        quantity: Number(item.quantity) || 0,
        stock_date: saveDate,
        fetch_date: nowIso,
      }));

      const { error: insErr } = await supabase.from('donor_warehouse_stock').insert(dbPayload);
      if (insErr) throw new Error(`DB Insert Error: ${insErr.message}`);

      const whSet = new Set(dbPayload.map((r) => r.warehouse_code));
      const nextLogs = Array.isArray(job.logs) ? [...job.logs] : [];
      nextLogs.push({
        time: getDhakaHMS(),
        level: 'ok',
        message: `Confirmed & saved ${dbPayload.length} records across ${whSet.size} warehouse(s) for ${saveDate}.`,
      });

      await supabase
        .from('cuboid_jobs')
        .update({
          status: 'done',
          target_date: saveDate,
          records_count: dbPayload.length,
          logs: nextLogs,
          is_critical_alert: false,
          updated_at: nowIso,
        })
        .eq('id', job.id);

      if (String(job.claimed_by || '').toLowerCase().includes('cloud')) {
        await supabase
          .from('cuboid_server_status')
          .update({
            last_sync_date: saveDate,
            last_sync_status: 'done',
            last_sync_count: dbPayload.length,
            last_error: null,
            updated_at: nowIso,
          })
          .eq('id', 'cloud-gcp-vm');
      }

      if (settingsRow?.whatsapp_enabled && settingsRow?.notify_on_success) {
        const waMsg = [
          `✅ CUBOID Manual Sync Saved`,
          `Date: ${saveDate}`,
          `Records: ${dbPayload.length} (${whSet.size} WH)`,
          `Runner: ${job.claimed_by || 'Manual'}`,
          `Time: ${formatDhakaNow()}`,
        ].join('\n');
        await sendFreeWhatsAppMessage({
          provider: settingsRow.whatsapp_provider || 'callmebot',
          phone: settingsRow.whatsapp_phone,
          apiKey: settingsRow.whatsapp_api_key,
          webhookUrl: settingsRow.whatsapp_webhook_url,
          message: waMsg,
        }).catch(() => {});
      }

      return NextResponse.json({
        ok: true,
        count: dbPayload.length,
        warehouses: whSet.size,
        message: `Successfully saved ${dbPayload.length} records across ${whSet.size} warehouse(s) for ${saveDate}!`,
      });
    }

    // 7. Discard Extracted Manual Fetch Without Saving
    if (action === 'discard_manual_job') {
      const targetJobId = String(payload?.job_id || '').trim();
      if (!targetJobId) {
        return NextResponse.json({ error: 'Job ID is required.' }, { status: 400 });
      }
      const { data: job } = await supabase
        .from('cuboid_jobs')
        .select('logs')
        .eq('id', targetJobId)
        .maybeSingle();

      const nextLogs = Array.isArray(job?.logs) ? [...job.logs] : [];
      nextLogs.push({
        time: getDhakaHMS(),
        level: 'warn',
        message: 'Extracted data discarded by user (database unchanged).',
      });

      await supabase
        .from('cuboid_jobs')
        .update({
          status: 'discarded',
          result_data: null,
          logs: nextLogs,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetJobId);

      return NextResponse.json({
        ok: true,
        message: 'Extracted preview discarded. Database was not modified.',
      });
    }

    // 8. Upload Excel / CSV Missing Date Stock Data
    if (action === 'upload_excel_stock') {
      const rawRows: any[] = Array.isArray(payload?.rows) ? payload.rows : [];
      const overwriteScope =
        payload?.overwrite_scope === 'uploaded_wh_only' ? 'uploaded_wh_only' : 'full_date';

      if (rawRows.length === 0) {
        return NextResponse.json(
          { error: 'No valid rows found in the uploaded file.' },
          { status: 400 }
        );
      }

      const { data: mappings } = await supabase.from('warehouse_mappings').select('*');
      const whNameMap = new Map<string, string>();
      for (const m of mappings || []) {
        if (m.donor_wh_code) {
          whNameMap.set(
            String(m.donor_wh_code).trim().toLowerCase(),
            String(m.donor_wh_name || m.donor_wh_code).trim()
          );
        }
      }

      const nowIso = new Date().toISOString();
      const byDate = new Map<string, any[]>();

      for (const r of rawRows) {
        const stockDate = String(r.stock_date || '').trim();
        const whCode = String(r.warehouse_code || '').trim();
        const prodCode = String(r.product_code || '').trim();
        const prodName = String(r.product_name || prodCode).trim();
        const qty = Number(r.quantity);

        if (!/^\d{4}-\d{2}-\d{2}$/.test(stockDate)) {
          return NextResponse.json(
            { error: `Invalid date format "${stockDate}". Use YYYY-MM-DD (e.g., 2026-12-01).` },
            { status: 400 }
          );
        }
        if (!whCode || !prodCode || !Number.isFinite(qty)) continue;

        const resolvedWhName =
          String(r.warehouse_name || '').trim() || whNameMap.get(whCode.toLowerCase()) || whCode;

        if (!byDate.has(stockDate)) byDate.set(stockDate, []);
        byDate.get(stockDate)!.push({
          warehouse_code: whCode,
          warehouse_name: resolvedWhName,
          product_code: prodCode,
          product_name: prodName,
          quantity: qty,
          stock_date: stockDate,
          fetch_date: nowIso,
        });
      }

      if (byDate.size === 0) {
        return NextResponse.json(
          { error: 'No valid stock records to upload after validation.' },
          { status: 400 }
        );
      }

      let totalInserted = 0;
      const dateSummary: string[] = [];

      for (const [dateStr, items] of byDate.entries()) {
        const whCodes = Array.from(new Set(items.map((x) => x.warehouse_code)));

        if (overwriteScope === 'uploaded_wh_only') {
          const { error: delErr } = await supabase
            .from('donor_warehouse_stock')
            .delete()
            .eq('stock_date', dateStr)
            .in('warehouse_code', whCodes);
          if (delErr) throw new Error(`DB Delete Error (${dateStr}): ${delErr.message}`);
        } else {
          const { error: delErr } = await supabase
            .from('donor_warehouse_stock')
            .delete()
            .eq('stock_date', dateStr);
          if (delErr) throw new Error(`DB Delete Error (${dateStr}): ${delErr.message}`);
        }

        const { error: insErr } = await supabase.from('donor_warehouse_stock').insert(items);
        if (insErr) throw new Error(`DB Insert Error (${dateStr}): ${insErr.message}`);

        totalInserted += items.length;
        dateSummary.push(`${dateStr} (${items.length} items, ${whCodes.length} WH)`);
      }

      const datesList = Array.from(byDate.keys()).sort();
      await supabase.from('cuboid_jobs').insert({
        job_type: 'excel_upload',
        trigger_source: 'EXCEL_UPLOAD',
        target_runner: 'EXCEL_UPLOAD',
        claimed_by: 'Excel Upload',
        status: 'done',
        target_date: datesList.join(', '),
        records_count: totalInserted,
        logs: [
          {
            time: getDhakaHMS(),
            level: 'ok',
            message: `Uploaded ${totalInserted} records via Excel/CSV: ${dateSummary.join(' | ')}`,
          },
        ],
        is_critical_alert: false,
      });

      return NextResponse.json({
        ok: true,
        count: totalInserted,
        message: `Uploaded and saved ${totalInserted} records for ${dateSummary.join(', ')}!`,
      });
    }

    // 9. Send Free WhatsApp Test Notification
    if (action === 'test_notification') {
      const provider = payload?.whatsapp_provider || settingsRow?.whatsapp_provider || 'callmebot';
      const phone = payload?.whatsapp_phone || settingsRow?.whatsapp_phone || '';
      const apiKey =
        (payload?.whatsapp_api_key && String(payload.whatsapp_api_key).trim()) ||
        settingsRow?.whatsapp_api_key ||
        '';
      const webhookUrl = payload?.whatsapp_webhook_url || settingsRow?.whatsapp_webhook_url || '';

      const msg = `✅ CUBOID Automation Test Alert\nYour free notification channel is working!\nTime: ${formatDhakaNow()}`;

      const result = await sendFreeWhatsAppMessage({
        provider,
        phone,
        apiKey,
        webhookUrl,
        message: msg,
      });

      if (!result.ok) {
        return NextResponse.json({ error: result.detail }, { status: 400 });
      }
      return NextResponse.json({ ok: true, message: result.detail });
    }

    // 10. Acknowledge Alerts
    if (action === 'acknowledge_alerts') {
      const jobIdToAck = payload?.job_id;
      if (jobIdToAck) {
        await supabase
          .from('cuboid_jobs')
          .update({ alert_acknowledged: true })
          .eq('id', jobIdToAck);
      } else {
        await supabase
          .from('cuboid_jobs')
          .update({ alert_acknowledged: true })
          .eq('is_critical_alert', true)
          .eq('alert_acknowledged', false);
      }
      return NextResponse.json({ ok: true, message: 'Critical alert acknowledged.' });
    }

    // 11. Step 1 of 2-Step Protected Delete (Common Master Password)
    if (action === 'verify_delete_step1') {
      if (!(await verifyCommonMaster())) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }
      const stockDate = String(payload?.stock_date || '').trim();
      const whCode = String(payload?.wh_code || 'ALL').trim();
      if (!stockDate) {
        return NextResponse.json({ error: 'Target stock date is required.' }, { status: 400 });
      }

      let q = supabase
        .from('donor_warehouse_stock')
        .select('warehouse_code, warehouse_name')
        .eq('stock_date', stockDate);
      if (whCode !== 'ALL') {
        q = q.eq('warehouse_code', whCode);
      }

      const { data: matchingRows, error } = await q;
      if (error) throw error;

      const byWh = new Map<string, { code: string; name: string; count: number }>();
      for (const r of matchingRows || []) {
        const code = String(r.warehouse_code || 'UNKNOWN');
        if (!byWh.has(code)) {
          byWh.set(code, { code, name: String(r.warehouse_name || code), count: 0 });
        }
        byWh.get(code)!.count += 1;
      }

      return NextResponse.json({
        ok: true,
        total_rows: (matchingRows || []).length,
        warehouse_breakdown: Array.from(byWh.values()),
      });
    }

    // 12. Step 2 of 2-Step Protected Delete (Common Master Password)
    if (action === 'delete_stock_data') {
      if (!(await verifyCommonMaster())) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }
      if (String(payload?.confirm_text || '').trim().toUpperCase() !== 'DELETE') {
        return NextResponse.json(
          { error: 'Please type DELETE to confirm permanent deletion.' },
          { status: 400 }
        );
      }

      const stockDate = String(payload?.stock_date || '').trim();
      const whCode = String(payload?.wh_code || 'ALL').trim();
      if (!stockDate) {
        return NextResponse.json({ error: 'Target stock date is required.' }, { status: 400 });
      }

      let query = supabase
        .from('donor_warehouse_stock')
        .delete()
        .eq('stock_date', stockDate);
      if (whCode !== 'ALL') {
        query = query.eq('warehouse_code', whCode);
      }

      const { data: deletedRows, error } = await query.select('id');
      if (error) throw error;

      const deletedCount = (deletedRows || []).length;
      if (deletedCount === 0) {
        return NextResponse.json(
          {
            error: `No stock records were found for ${stockDate} (${
              whCode === 'ALL' ? 'All Warehouses' : `WH ${whCode}`
            }).`,
          },
          { status: 404 }
        );
      }

      return NextResponse.json({
        ok: true,
        deleted_count: deletedCount,
        message: `Permanently deleted ${deletedCount} stock record(s) for ${stockDate} (${
          whCode === 'ALL' ? 'All Warehouses' : `WH ${whCode}`
        }).`,
      });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}