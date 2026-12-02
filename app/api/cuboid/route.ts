import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';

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

  // Free Custom Webhook (works with Telegram Bot API URL, self-hosted Baileys bot, or SMS gateway)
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

    // Build last-7-days coverage map (GMT+6)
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

    // Detect if expected stock date is missing after scheduled run time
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

    // Never leak plaintext donor_password or management_password on GET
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
    const body = await req.json();
    const { action, payload, managementPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    const { data: settingsRow } = await supabase
      .from('automation_settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    const storedMgmtPass = settingsRow?.management_password || '123456';

    const verifyMgmt = () => {
      return String(managementPassword || '') === String(storedMgmtPass);
    };

    // 1. Unlock CUBOID Credentials (Protected by Management Password)
    if (action === 'unlock_credentials') {
      if (!verifyMgmt()) {
        return NextResponse.json({ error: 'Incorrect management password.' }, { status: 401 });
      }
      return NextResponse.json({
        ok: true,
        credentials: {
          donor_url: settingsRow?.donor_url || '',
          donor_username: settingsRow?.donor_username || '',
          donor_password: settingsRow?.donor_password || '',
          management_password: storedMgmtPass,
        },
      });
    }

    // 2. Save Schedule, Runner, Alerts & (optionally) Credentials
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

      // Only update portal credentials if unlocked with valid management password
      if (payload?.credentials_unlocked) {
        if (!verifyMgmt()) {
          return NextResponse.json(
            { error: 'Invalid management password for credential changes.' },
            { status: 401 }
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
        if (payload?.new_management_password && String(payload.new_management_password).trim()) {
          if (String(payload.new_management_password).trim().length < 4) {
            return NextResponse.json(
              { error: 'Management password must be at least 4 characters.' },
              { status: 400 }
            );
          }
          updateObj.management_password = String(payload.new_management_password).trim();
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

      return NextResponse.json({ ok: true, message: 'CUBOID settings saved successfully.' });
    }

    // 3. Save Dynamic Warehouse Mappings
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

    // 4. Trigger Live Scrape / Test Scrape Job (Routed to Cloud VM or Daily Helper PC)
    if (action === 'trigger_job') {
      const jobType = payload?.job_type === 'test_scrape' ? 'test_scrape' : 'manual_scrape';
      const targetRunner = String(payload?.target_runner || settingsRow?.default_runner || 'AUTO').trim();
      const targetDate = String(payload?.target_date || getDhakaDateStr(-1)).trim();
      const whCode = payload?.wh_code ? String(payload.wh_code).trim() : null;
      const showBrowser = Boolean(payload?.show_browser);

      if (jobType === 'test_scrape' && !whCode) {
        return NextResponse.json(
          { error: 'Please select a Donor Warehouse to test.' },
          { status: 400 }
        );
      }

      // Check runner availability before queueing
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

      if (
        targetRunner !== 'AUTO' &&
        targetRunner !== 'CLOUD' &&
        targetRunner !== 'ANY_PC'
      ) {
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
          time: new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Dhaka',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(new Date()),
          level: 'info',
          message: `Job queued (${jobType === 'test_scrape' ? `Test WH ${whCode}` : `Fetch All for ${targetDate}`}) → Target: ${targetRunner}`,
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
            : `CUBOID fetch & save queued for ${targetDate}. Watch live logs below.`,
      });
    }

    // 5. Send Free WhatsApp Test Notification
    if (action === 'test_notification') {
      const provider = payload?.whatsapp_provider || settingsRow?.whatsapp_provider || 'callmebot';
      const phone = payload?.whatsapp_phone || settingsRow?.whatsapp_phone || '';
      const apiKey =
        (payload?.whatsapp_api_key && String(payload.whatsapp_api_key).trim()) ||
        settingsRow?.whatsapp_api_key ||
        '';
      const webhookUrl =
        payload?.whatsapp_webhook_url || settingsRow?.whatsapp_webhook_url || '';

      const nowStr = new Date().toLocaleString('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      const msg = `✅ CUBOID Automation Test Alert\nYour free notification channel is working!\nTime: ${nowStr} (GMT+6)`;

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

    // 6. Acknowledge / Dismiss Critical Alerts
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

    // 7. Delete Fetched Stock Data (Protected by Management Password)
    if (action === 'delete_stock_data') {
      if (!verifyMgmt()) {
        return NextResponse.json({ error: 'Incorrect management password.' }, { status: 401 });
      }
      const stockDate = String(payload?.stock_date || '').trim();
      const whCode = String(payload?.wh_code || 'ALL').trim();
      if (!stockDate) {
        return NextResponse.json({ error: 'Target stock date is required.' }, { status: 400 });
      }

      let query = supabase.from('donor_warehouse_stock').delete().eq('stock_date', stockDate);
      if (whCode !== 'ALL') {
        query = query.eq('warehouse_code', whCode);
      }
      const { error } = await query;
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: `Deleted stock records for ${stockDate} (${
          whCode === 'ALL' ? 'All Warehouses' : `WH ${whCode}`
        }).`,
      });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}