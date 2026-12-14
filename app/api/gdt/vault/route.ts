import { NextRequest, NextResponse } from 'next/server';
import {
  getGdtAdminSupabase,
  encryptGdtText,
  decryptGdtText,
  maskEmail,
} from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

const CLOUD_REPORTS_BUCKET = 'dp-reports-cloud';

const ALLOWED_WORKER_COMMANDS = new Set([
  'pause_worker',
  'resume_worker',
  'restart_worker',
  'update_engine',
  'set_keep_awake',
  'lock_pc',
  'sleep_pc',
  'restart_pc',
  'shutdown_pc',
  'list_directory',
  'create_directory',
  'set_pdf_base_dir',
  'remote_download_file',
  'remote_download_folder',
]);

function normalizeWorkers(rows: any[]) {
  const now = Date.now();
  return (rows || []).map((w) => {
    const hbTime = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
    const isFresh = hbTime > 0 && Math.abs(now - hbTime) < 90000;

    let effectiveStatus: 'online' | 'busy' | 'paused' | 'offline' = 'offline';
    if (isFresh && w.status !== 'offline') {
      if (w.status === 'busy') {
        effectiveStatus = 'busy';
      } else if (w.status === 'paused' || w.is_paused) {
        effectiveStatus = 'paused';
      } else {
        effectiveStatus = 'online';
      }
    }

    return {
      worker_id: w.worker_id,
      worker_name: w.worker_name,
      hostname: w.hostname || null,
      platform: w.platform || null,
      status: effectiveStatus,
      current_job_id: effectiveStatus === 'busy' ? w.current_job_id || null : null,
      app_version: w.app_version || '1.0.0',
      engine_version: w.engine_version || '1.0.0',
      keep_awake: w.keep_awake ?? true,
      auto_start: w.auto_start ?? true,
      browser_ready: Boolean(w.browser_ready),
      browser_mode: w.browser_mode || 'chromium',
      is_paused: effectiveStatus === 'paused' || Boolean(w.is_paused),
      pdf_base_dir: w.pdf_base_dir || null,
      last_heartbeat: w.last_heartbeat || null,
    };
  });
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
    const commandId = req.nextUrl.searchParams.get('commandId');

    // Fast path for Remote Folder Browser & File Transfer command polling
    if (commandId) {
      const { data: cmdData, error: cmdErr } = await supabase
        .from('gdt_worker_commands')
        .select('*')
        .eq('id', commandId)
        .maybeSingle();

      if (cmdErr) throw cmdErr;

      return NextResponse.json(
        { ok: true, command: cmdData || null },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const [
      { data: workerRows },
      { data: legacyWorker },
      { data: recentCommands },
      { data: releaseRow },
    ] = await Promise.all([
      supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true }),
      supabase.from('gdt_worker_status').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('gdt_worker_commands')
        .select('*')
        .neq('command', 'list_directory')
        .order('created_at', { ascending: false })
        .limit(25),
      supabase.from('gdt_worker_releases').select('*').eq('id', 1).maybeSingle(),
    ]);

    const workers = normalizeWorkers(workerRows || []);
    const activeWorkers = workers.filter((w) => w.status === 'online' || w.status === 'busy');
    const connectedWorkers = workers.filter((w) => w.status !== 'offline');

    let summaryStatus: 'online' | 'busy' | 'offline' = 'offline';
    if (activeWorkers.some((w) => w.status === 'online')) {
      summaryStatus = 'online';
    } else if (activeWorkers.some((w) => w.status === 'busy')) {
      summaryStatus = 'busy';
    } else if (
      legacyWorker?.last_heartbeat &&
      Math.abs(Date.now() - new Date(legacyWorker.last_heartbeat).getTime()) < 90000
    ) {
      summaryStatus = legacyWorker.status === 'busy' ? 'busy' : 'online';
    }

    let job = null;
    if (jobId) {
      const { data: jobData } = await supabase
        .from('gdt_jobs')
        .select(
          'id, job_type, status, target_worker_id, claimed_by_worker, logs, error_message, updated_at'
        )
        .eq('id', jobId)
        .maybeSingle();
      job = jobData;
    }

    return NextResponse.json(
      {
        worker: {
          status: summaryStatus,
          online_count: activeWorkers.length,
          connected_count: connectedWorkers.length,
          paused_count: workers.filter((w) => w.status === 'paused').length,
          busy_count: activeWorkers.filter((w) => w.status === 'busy').length,
          last_heartbeat: legacyWorker?.last_heartbeat || workers[0]?.last_heartbeat || null,
        },
        workers,
        recent_commands: recentCommands || [],
        release_info: releaseRow || null,
        job,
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
    const { action, masterPassword, payload } = body || {};

    const isValid = await verifyGlobalMasterPassword(String(masterPassword || ''));
    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid Common Master Password. Please try again.' },
        { status: 403 }
      );
    }

    const supabase = getGdtAdminSupabase();

    // 1. Unlock vault & load portals, camps, settings, workers, commands & release info
    if (action === 'unlock') {
      const [
        { data: sites },
        { data: camps },
        { data: settings },
        { data: workerRows },
        { data: recentCommands },
        { data: releaseRow },
      ] = await Promise.all([
        supabase.from('gdt_sites').select('*').order('sort_order', { ascending: true }),
        supabase.from('gdt_camps').select('*').order('sort_order', { ascending: true }),
        supabase
          .from('gdt_system_settings')
          .select('pdf_base_dir, default_target_worker, cloud_backup_enabled, updated_at')
          .eq('id', 1)
          .maybeSingle(),
        supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true }),
        supabase
          .from('gdt_worker_commands')
          .select('*')
          .neq('command', 'list_directory')
          .order('created_at', { ascending: false })
          .limit(25),
        supabase.from('gdt_worker_releases').select('*').eq('id', 1).maybeSingle(),
      ]);

      const safeSites = (sites || []).map((s) => {
        const plainEmail = decryptGdtText(s.encrypted_email);
        return {
          id: s.id,
          site_name: s.site_name,
          site_code: s.site_code,
          base_url: s.base_url,
          default_login_manifest: s.default_login_manifest || '',
          sort_order: s.sort_order,
          is_active: s.is_active,
          has_email: Boolean(s.encrypted_email),
          masked_email: plainEmail ? maskEmail(plainEmail) : 'Not set',
          plain_email_for_edit: plainEmail,
          has_password: Boolean(s.encrypted_password),
          last_catalog_synced_at: s.last_catalog_synced_at || null,
          report_count: s.last_synced_report_count || 0,
          manifest_count: s.last_synced_manifest_count || 0,
        };
      });

      const workers = normalizeWorkers(workerRows || []);
      const activeWorkers = workers.filter((w) => w.status === 'online' || w.status === 'busy');
      const summaryStatus = activeWorkers.some((w) => w.status === 'online')
        ? 'online'
        : activeWorkers.some((w) => w.status === 'busy')
        ? 'busy'
        : 'offline';

      return NextResponse.json({
        ok: true,
        sites: safeSites,
        camps: camps || [],
        settings: {
          pdf_base_dir: settings?.pdf_base_dir || 'E:\\Distribution\\DP_Reports',
          default_target_worker: settings?.default_target_worker || null,
          cloud_backup_enabled: settings?.cloud_backup_enabled !== false,
          updated_at: settings?.updated_at || null,
        },
        workers,
        recent_commands: recentCommands || [],
        release_info: releaseRow || null,
        worker: {
          status: summaryStatus,
          online_count: activeWorkers.length,
          connected_count: workers.filter((w) => w.status !== 'offline').length,
          paused_count: workers.filter((w) => w.status === 'paused').length,
          busy_count: activeWorkers.filter((w) => w.status === 'busy').length,
        },
      });
    }

    // 2. Save or update portal
    if (action === 'save_site') {
      const { id, site_name, base_url, email, password, default_login_manifest, is_active } =
        payload || {};
      if (!site_name?.trim() || !base_url?.trim()) {
        return NextResponse.json({ error: 'Portal name and URL are required.' }, { status: 400 });
      }

      const siteCode = site_name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

      const updateObj: Record<string, any> = {
        site_name: site_name.trim(),
        base_url: base_url.trim(),
        default_login_manifest: (default_login_manifest || '').trim() || null,
        is_active: is_active ?? true,
        updated_at: new Date().toISOString(),
      };

      if (email && email.trim()) {
        updateObj.encrypted_email = encryptGdtText(email.trim());
      }
      if (password && password.trim()) {
        updateObj.encrypted_password = encryptGdtText(password.trim());
      }

      if (id) {
        const { error } = await supabase.from('gdt_sites').update(updateObj).eq('id', id);
        if (error) throw error;
      } else {
        const { count } = await supabase
          .from('gdt_sites')
          .select('*', { count: 'exact', head: true });
        updateObj.site_code = siteCode || `site_${Date.now()}`;
        updateObj.sort_order = (count || 0) + 1;
        const { error } = await supabase.from('gdt_sites').insert(updateObj);
        if (error) throw error;
      }

      return NextResponse.json({ ok: true, message: 'Portal details encrypted and saved.' });
    }

    // 3. Delete portal
    if (action === 'delete_site') {
      const { error } = await supabase.from('gdt_sites').delete().eq('id', payload.id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Portal deleted permanently.' });
    }

    // 4. Reorder portals
    if (action === 'reorder_sites') {
      const orderedIds: string[] = payload.orderedIds || [];
      await Promise.all(
        orderedIds.map((siteId, idx) =>
          supabase.from('gdt_sites').update({ sort_order: idx + 1 }).eq('id', siteId)
        )
      );
      return NextResponse.json({ ok: true });
    }

    // 5. Save or update camp & keywords
    if (action === 'save_camp') {
      const { id, camp_name, keywords_text, is_active } = payload || {};
      if (!camp_name?.trim()) {
        return NextResponse.json({ error: 'Camp / DP name is required.' }, { status: 400 });
      }
      const match_keywords = String(keywords_text || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      if (id) {
        const { error } = await supabase
          .from('gdt_camps')
          .update({
            camp_name: camp_name.trim(),
            match_keywords,
            is_active: is_active ?? true,
          })
          .eq('id', id);
        if (error) throw error;
      } else {
        const { count } = await supabase
          .from('gdt_camps')
          .select('*', { count: 'exact', head: true });
        const { error } = await supabase.from('gdt_camps').insert({
          camp_name: camp_name.trim(),
          match_keywords,
          is_active: true,
          sort_order: (count || 0) + 1,
        });
        if (error) throw error;
      }
      return NextResponse.json({ ok: true, message: 'Camp and keywords saved.' });
    }

    // 6. Delete camp
    if (action === 'delete_camp') {
      const { error } = await supabase.from('gdt_camps').delete().eq('id', payload.id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Camp deleted successfully.' });
    }

    // 7. Reorder camps
    if (action === 'reorder_camps') {
      const orderedIds: string[] = payload.orderedIds || [];
      await Promise.all(
        orderedIds.map((campId, idx) =>
          supabase.from('gdt_camps').update({ sort_order: idx + 1 }).eq('id', campId)
        )
      );
      return NextResponse.json({ ok: true });
    }

    // 8. Update global fallback download folder, default target PC & Cloud Auto-Backup toggle
    if (action === 'update_settings') {
      const updateObj: Record<string, any> = {
        id: 1,
        updated_at: new Date().toISOString(),
      };
      if (payload.pdf_base_dir !== undefined) {
        updateObj.pdf_base_dir =
          String(payload.pdf_base_dir || '').trim() || 'E:\\Distribution\\DP_Reports';
      }
      if (payload.default_target_worker !== undefined) {
        const cleanWorker = String(payload.default_target_worker || '').trim();
        updateObj.default_target_worker =
          !cleanWorker || cleanWorker === 'AUTO' ? null : cleanWorker;
      }
      if (typeof payload.cloud_backup_enabled === 'boolean') {
        updateObj.cloud_backup_enabled = payload.cloud_backup_enabled;
      }

      const { error } = await supabase.from('gdt_system_settings').upsert(updateObj);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'System settings saved globally.' });
    }

    // 8B. Set / Update Dedicated Saving Folder for a Specific Worker PC
    if (action === 'set_worker_folder') {
      const workerId = String(payload?.worker_id || '').trim();
      const folderPath = String(payload?.pdf_base_dir || '').trim();
      if (!workerId) {
        return NextResponse.json({ error: 'Worker ID is required.' }, { status: 400 });
      }

      const nowIso = new Date().toISOString();
      const { error: updErr } = await supabase
        .from('gdt_workers')
        .update({
          pdf_base_dir: folderPath || null,
          updated_at: nowIso,
        })
        .eq('worker_id', workerId);
      if (updErr) throw updErr;

      const { data: createdCmd } = await supabase
        .from('gdt_worker_commands')
        .insert({
          worker_id: workerId,
          command: 'set_pdf_base_dir',
          payload: { pdf_base_dir: folderPath },
          status: 'pending',
          issued_by: auth.userName || 'Web Admin',
        })
        .select('*')
        .single();

      return NextResponse.json({
        ok: true,
        command: createdCmd || null,
        pdf_base_dir: folderPath || null,
        message: folderPath
          ? `Dedicated folder saved for PC (${folderPath}) & synced to Daily Helper.`
          : 'Cleared custom PC folder — this PC will use the Global Fallback folder.',
      });
    }

    // 8C. Cleanup Temporary Relay File After Remote PC File/ZIP Download Completes
    if (action === 'cleanup_temp_transfer') {
      const storagePath = String(payload?.storage_path || '').trim();
      if (!storagePath || !storagePath.startsWith('_temp_transfers/')) {
        return NextResponse.json({ ok: true, skipped: true });
      }
      await supabase.storage
        .from(CLOUD_REPORTS_BUCKET)
        .remove([storagePath])
        .catch(() => {});
      return NextResponse.json({ ok: true });
    }

    // 9. Remove stale offline PC record from Multi-PC Worker registry
    if (action === 'delete_worker') {
      const { worker_id } = payload || {};
      if (!worker_id) {
        return NextResponse.json({ error: 'Worker ID is required.' }, { status: 400 });
      }
      const { error } = await supabase.from('gdt_workers').delete().eq('worker_id', worker_id);
      if (error) throw error;

      await supabase
        .from('gdt_system_settings')
        .update({ default_target_worker: null })
        .eq('id', 1)
        .eq('default_target_worker', worker_id);

      return NextResponse.json({ ok: true, message: 'Offline PC record removed.' });
    }

    // 10. Send Remote Control Command to a Daily Helper PC
    if (action === 'send_worker_command') {
      const { worker_id, command, command_payload, issued_by } = payload || {};
      if (!worker_id || !command || !ALLOWED_WORKER_COMMANDS.has(command)) {
        return NextResponse.json({ error: 'Invalid remote command request.' }, { status: 400 });
      }

      const { data: createdCmd, error } = await supabase
        .from('gdt_worker_commands')
        .insert({
          worker_id: String(worker_id).trim(),
          command,
          payload: command_payload && typeof command_payload === 'object' ? command_payload : {},
          status: 'pending',
          issued_by: (issued_by || auth.userName || 'Web Admin').trim(),
        })
        .select('*')
        .single();

      if (error) throw error;

      const labelMap: Record<string, string> = {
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
        create_directory: 'Create Folder on PC',
        set_pdf_base_dir: 'Update PC Download Folder',
        remote_download_file: 'Download File from PC',
        remote_download_folder: 'Download Folder ZIP from PC',
      };

      return NextResponse.json({
        ok: true,
        command: createdCmd,
        message: `Command "${labelMap[command] || command}" sent to PC.`,
      });
    }

    // 11. Clear finished remote command history
    if (action === 'clear_command_history') {
      const { error } = await supabase
        .from('gdt_worker_commands')
        .delete()
        .in('status', ['done', 'error']);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Completed remote command history cleared.' });
    }

    if (action === 'change_master_password') {
      return NextResponse.json(
        {
          error:
            'Common Master Password can only be changed from the Database Management page.',
        },
        { status: 400 }
      );
    }

    // 12. Trigger Test Login (with Multi-PC Target Routing)
    if (action === 'trigger_job') {
      const { site_id, job_type, show_browser, record_video, target_worker_id } = payload || {};
      if (!site_id || !['test_login'].includes(job_type)) {
        return NextResponse.json({ error: 'Invalid test job request.' }, { status: 400 });
      }

      const cleanTarget =
        target_worker_id && target_worker_id !== 'AUTO' ? String(target_worker_id).trim() : null;

      const { data: createdJob, error } = await supabase
        .from('gdt_jobs')
        .insert({
          site_id,
          job_type,
          status: 'pending',
          target_worker_id: cleanTarget,
          payload: {
            show_browser: show_browser ?? true,
            record_video: record_video ?? false,
          },
          logs: [],
        })
        .select('id, status, target_worker_id')
        .single();

      if (error) throw error;
      return NextResponse.json({ ok: true, job: createdJob });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}