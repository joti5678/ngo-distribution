import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase, verifyMasterPassword } from '@/lib/gdtServer';

function getTodayDhakaIso(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function normalizeWorkers(rows: any[]) {
  const now = Date.now();
  return (rows || []).map((w) => {
    const hbTime = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
    const isFresh = hbTime > 0 && Math.abs(now - hbTime) < 90000;
    const effectiveStatus: 'online' | 'busy' | 'offline' =
      isFresh && w.status !== 'offline' ? (w.status === 'busy' ? 'busy' : 'online') : 'offline';

    return {
      worker_id: w.worker_id,
      worker_name: w.worker_name,
      hostname: w.hostname || null,
      platform: w.platform || null,
      status: effectiveStatus,
      current_job_id: effectiveStatus === 'busy' ? w.current_job_id || null : null,
      last_heartbeat: w.last_heartbeat || null,
    };
  });
}

function sanitizeTargetWorkerId(raw: any): string | null {
  const clean = String(raw || '').trim();
  if (!clean || clean.toUpperCase() === 'AUTO') return null;
  return clean;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getGdtAdminSupabase();
    const jobId = req.nextUrl.searchParams.get('jobId');
    const todayDhaka = getTodayDhakaIso();

    const [
      { data: sites },
      { data: camps },
      { data: distributionPoints },
      { data: reports },
      { data: rawManifests },
      { data: masterManifests },
      { data: presets },
      { data: results },
      { data: workerRows },
      { data: legacyWorker },
      { data: sysSettings },
    ] = await Promise.all([
      supabase
        .from('gdt_sites')
        .select('id, site_name, site_code, sort_order, last_catalog_synced_at')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('gdt_camps')
        .select('id, camp_name, distribution_point_id, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('distribution_points')
        .select('id, name, code, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('gdt_report_catalog')
        .select(
          'id, site_id, report_name, report_description, report_type, date_mode, read_mode, sort_order, is_favorite, is_hidden, usage_count, last_used_at'
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('report_name', { ascending: true }),
      supabase
        .from('gdt_report_manifests')
        .select(
          'id, report_id, manifest_name, camp_id, sort_order, is_favorite, usage_count, last_used_at'
        )
        .order('sort_order', { ascending: true })
        .order('manifest_name', { ascending: true }),
      supabase
        .from('manifests')
        .select(
          'id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, valid_from, valid_to, is_active, status_override, review_status, target_total, delivered_count, pending_count, litigation_count, last_status_synced_at'
        ),
      supabase
        .from('gdt_query_presets')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('last_used_at', { ascending: false }),
      supabase
        .from('gdt_live_results')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true }),
      supabase.from('gdt_worker_status').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('gdt_system_settings')
        .select('default_target_worker')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const reportSiteMap = new Map<string, string>();
    for (const r of reports || []) {
      reportSiteMap.set(r.id, r.site_id);
    }

    const campDpMap = new Map<string, string>();
    for (const c of camps || []) {
      if (c.distribution_point_id) {
        campDpMap.set(c.id, c.distribution_point_id);
      }
    }

    const masterBySiteAndName = new Map<string, any>();
    const masterByNameFallback = new Map<string, any>();

    for (const mm of masterManifests || []) {
      const key1 = (mm.portal_manifest_name || '').trim().toLowerCase();
      const key2 = (mm.title || '').trim().toLowerCase();
      const keys = [key1, key2].filter(Boolean);
      for (const k of keys) {
        if (mm.portal_site_id) {
          masterBySiteAndName.set(`${mm.portal_site_id}::${k}`, mm);
        }
        if (!masterByNameFallback.has(k)) {
          masterByNameFallback.set(k, mm);
        }
      }
    }

    const enrichedManifests = (rawManifests || []).map((m) => {
      const siteId = reportSiteMap.get(m.report_id) || '';
      const cleanName = (m.manifest_name || '').trim().toLowerCase();
      const matchedMaster =
        (siteId ? masterBySiteAndName.get(`${siteId}::${cleanName}`) : null) ||
        masterByNameFallback.get(cleanName) ||
        null;

      const resolvedCampId = matchedMaster?.camp_id || m.camp_id || null;
      const resolvedDpId =
        matchedMaster?.distribution_point_id ||
        (resolvedCampId ? campDpMap.get(resolvedCampId) || null : null);

      if (!matchedMaster) {
        return {
          ...m,
          camp_id: resolvedCampId,
          distribution_point_id: resolvedDpId,
          master_manifest_id: null as string | null,
          valid_from: null as string | null,
          valid_to: null as string | null,
          master_is_active: null as boolean | null,
          status_override: null as string | null,
          review_status: null as string | null,
          manifest_type: null as string | null,
          target_total: 0,
          delivered_count: 0,
          pending_count: 0,
          litigation_count: 0,
        };
      }

      return {
        ...m,
        camp_id: resolvedCampId,
        distribution_point_id: resolvedDpId,
        master_manifest_id: matchedMaster.id,
        valid_from: matchedMaster.valid_from || null,
        valid_to: matchedMaster.valid_to || null,
        master_is_active: Boolean(matchedMaster.is_active),
        status_override: matchedMaster.status_override || 'auto',
        review_status: matchedMaster.review_status || 'approved',
        manifest_type: matchedMaster.manifest_type || null,
        target_total: matchedMaster.target_total || 0,
        delivered_count: matchedMaster.delivered_count || 0,
        pending_count: matchedMaster.pending_count || 0,
        litigation_count: matchedMaster.litigation_count || 0,
      };
    });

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

    const workers = normalizeWorkers(workerRows || []);
    const onlineWorkers = workers.filter((w) => w.status === 'online' || w.status === 'busy');

    let summaryStatus: 'online' | 'busy' | 'offline' = 'offline';
    if (onlineWorkers.some((w) => w.status === 'online')) {
      summaryStatus = 'online';
    } else if (onlineWorkers.some((w) => w.status === 'busy')) {
      summaryStatus = 'busy';
    } else if (
      legacyWorker?.last_heartbeat &&
      Math.abs(Date.now() - new Date(legacyWorker.last_heartbeat).getTime()) < 90000
    ) {
      summaryStatus = legacyWorker.status === 'busy' ? 'busy' : 'online';
    }

    return NextResponse.json(
      {
        today_dhaka: todayDhaka,
        sites: sites || [],
        camps: camps || [],
        distribution_points: distributionPoints || [],
        reports: (reports || []).map((r) => ({ ...r, is_hidden: Boolean(r.is_hidden) })),
        manifests: enrichedManifests,
        master_manifests: masterManifests || [],
        presets: presets || [],
        results: results || [],
        workers,
        default_target_worker: sysSettings?.default_target_worker || 'AUTO',
        worker: {
          status: summaryStatus,
          online_count: onlineWorkers.length,
          busy_count: onlineWorkers.filter((w) => w.status === 'busy').length,
          last_heartbeat: legacyWorker?.last_heartbeat || workers[0]?.last_heartbeat || null,
          worker_name: legacyWorker?.worker_name || workers[0]?.worker_name || 'Office-Laptop',
        },
        job,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

const MASTER_PROTECTED_ACTIONS = new Set([
  'delete_single_report',
  'delete_single_manifest',
  'clear_site_manifests',
  'clear_site_reports',
  'delete_single_result',
  'clear_unsaved_results',
  'delete_preset',
]);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, masterPassword, payload } = body;
    const supabase = getGdtAdminSupabase();

    if (action === 'verify_master_password') {
      const valid = await verifyMasterPassword(masterPassword);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid master password. Access to delete controls denied.' },
          { status: 401 }
        );
      }
      return NextResponse.json({ ok: true, message: 'Delete controls unlocked.' });
    }

    if (MASTER_PROTECTED_ACTIONS.has(action)) {
      const valid = await verifyMasterPassword(masterPassword);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid master password. Delete operation blocked.' },
          { status: 401 }
        );
      }
    }

    // 1. Trigger multi-report live fetch (with Multi-PC target_worker_id)
    if (action === 'fetch_reports') {
      const {
        site_id,
        items,
        begin_date,
        end_date,
        download_pdf,
        show_browser,
        record_video,
        target_worker_id,
      } = payload || {};

      if (!site_id || !Array.isArray(items) || items.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one report or manifest to fetch.' },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);

      const uniqueReportIds = Array.from(
        new Set(items.map((i: any) => i.report_id).filter(Boolean))
      ) as string[];
      const uniqueManifestIds = Array.from(
        new Set(items.map((i: any) => i.manifest_id).filter(Boolean))
      ) as string[];

      if (uniqueReportIds.length > 0) {
        const { data: repRows } = await supabase
          .from('gdt_report_catalog')
          .select('id, usage_count')
          .in('id', uniqueReportIds);
        await Promise.all(
          (repRows || []).map((r) =>
            supabase
              .from('gdt_report_catalog')
              .update({ usage_count: (r.usage_count || 0) + 1, last_used_at: nowIso })
              .eq('id', r.id)
          )
        );
      }

      if (uniqueManifestIds.length > 0) {
        const { data: manRows } = await supabase
          .from('gdt_report_manifests')
          .select('id, usage_count')
          .in('id', uniqueManifestIds);
        await Promise.all(
          (manRows || []).map((m) =>
            supabase
              .from('gdt_report_manifests')
              .update({ usage_count: (m.usage_count || 0) + 1, last_used_at: nowIso })
              .eq('id', m.id)
          )
        );
      }

      const { data: createdJob, error } = await supabase
        .from('gdt_jobs')
        .insert({
          site_id,
          job_type: 'fetch_reports',
          status: 'pending',
          target_worker_id: cleanTargetWorker,
          payload: {
            items,
            begin_date,
            end_date: end_date || begin_date,
            download_pdf: Boolean(download_pdf),
            show_browser: show_browser ?? true,
            record_video: Boolean(record_video),
          },
          logs: [],
        })
        .select('id, status, target_worker_id')
        .single();

      if (error) throw error;
      return NextResponse.json({ ok: true, job: createdJob });
    }

    // 2. Global Hide / Show for a Report
    if (action === 'toggle_hide_report') {
      const { report_id, is_hidden } = payload || {};
      if (!report_id) {
        return NextResponse.json({ error: 'Report ID is required.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('gdt_report_catalog')
        .update({ is_hidden: Boolean(is_hidden) })
        .eq('id', report_id);
      if (error) throw error;
      return NextResponse.json({
        ok: true,
        message: is_hidden ? 'Report hidden globally.' : 'Report restored to visible list.',
      });
    }

    // 3. Unhide all reports for a portal globally
    if (action === 'unhide_all_reports') {
      const { site_id } = payload || {};
      if (!site_id) {
        return NextResponse.json({ error: 'Portal ID is required.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('gdt_report_catalog')
        .update({ is_hidden: false })
        .eq('site_id', site_id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'All hidden reports restored.' });
    }

    if (action === 'toggle_favorite_report') {
      const { report_id, is_favorite } = payload;
      const { error } = await supabase
        .from('gdt_report_catalog')
        .update({ is_favorite: Boolean(is_favorite) })
        .eq('id', report_id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'toggle_favorite_manifest') {
      const { manifest_id, is_favorite } = payload;
      const { error } = await supabase
        .from('gdt_report_manifests')
        .update({ is_favorite: Boolean(is_favorite) })
        .eq('id', manifest_id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'update_report_read_mode') {
      const { report_id, read_mode } = payload;
      if (!['html', 'excel'].includes(read_mode)) {
        return NextResponse.json({ error: 'Invalid read mode.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('gdt_report_catalog')
        .update({ read_mode })
        .eq('id', report_id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'reorder_reports') {
      const orderedIds: string[] = payload.orderedIds || [];
      await Promise.all(
        orderedIds.map((id, idx) =>
          supabase.from('gdt_report_catalog').update({ sort_order: idx + 1 }).eq('id', id)
        )
      );
      return NextResponse.json({ ok: true, message: 'Report order saved globally.' });
    }

    if (action === 'reorder_manifests') {
      const orderedIds: string[] = payload.orderedIds || [];
      await Promise.all(
        orderedIds.map((id, idx) =>
          supabase.from('gdt_report_manifests').update({ sort_order: idx + 1 }).eq('id', id)
        )
      );
      return NextResponse.json({ ok: true });
    }

    if (action === 'save_preset') {
      const { site_id, preset_name, items } = payload;
      if (!site_id || !preset_name?.trim() || !Array.isArray(items) || items.length === 0) {
        return NextResponse.json(
          { error: 'Preset name and at least one selected item are required.' },
          { status: 400 }
        );
      }
      const { error } = await supabase.from('gdt_query_presets').insert({
        site_id,
        preset_name: preset_name.trim(),
        items,
        is_favorite: true,
        usage_count: 1,
        last_used_at: new Date().toISOString(),
      });
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Query preset saved successfully.' });
    }

    if (action === 'bump_preset_usage') {
      const { preset_id } = payload;
      const { data: existing } = await supabase
        .from('gdt_query_presets')
        .select('usage_count')
        .eq('id', preset_id)
        .maybeSingle();
      await supabase
        .from('gdt_query_presets')
        .update({
          usage_count: (existing?.usage_count || 0) + 1,
          last_used_at: new Date().toISOString(),
        })
        .eq('id', preset_id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'toggle_save_result') {
      const { result_id, is_saved } = payload;
      const { error } = await supabase
        .from('gdt_live_results')
        .update({ is_saved: Boolean(is_saved) })
        .eq('id', result_id);
      if (error) throw error;
      return NextResponse.json({
        ok: true,
        message: is_saved ? 'Report result saved permanently.' : 'Moved back to temporary live list.',
      });
    }

    // Master Password Protected Deletes
    if (action === 'delete_single_result') {
      const { error } = await supabase
        .from('gdt_live_results')
        .delete()
        .eq('id', payload.result_id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Report result deleted.' });
    }

    if (action === 'clear_unsaved_results') {
      const { site_id } = payload || {};
      let query = supabase.from('gdt_live_results').delete().eq('is_saved', false);
      if (site_id && site_id !== 'ALL') {
        query = query.eq('site_id', site_id);
      }
      const { error } = await query;
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'All unsaved live results cleared.' });
    }

    if (action === 'delete_preset') {
      const { error } = await supabase
        .from('gdt_query_presets')
        .delete()
        .eq('id', payload.preset_id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Saved preset deleted.' });
    }

    if (action === 'delete_single_report') {
      const { error } = await supabase
        .from('gdt_report_catalog')
        .delete()
        .eq('id', payload.report_id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Report and its manifests deleted.' });
    }

    if (action === 'delete_single_manifest') {
      const { error } = await supabase
        .from('gdt_report_manifests')
        .delete()
        .eq('id', payload.manifest_id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Manifest deleted successfully.' });
    }

    if (action === 'clear_site_manifests') {
      const { site_id } = payload;
      const { data: siteReports } = await supabase
        .from('gdt_report_catalog')
        .select('id')
        .eq('site_id', site_id);
      const repIds = (siteReports || []).map((r) => r.id);
      if (repIds.length > 0) {
        const { error } = await supabase
          .from('gdt_report_manifests')
          .delete()
          .in('report_id', repIds);
        if (error) throw error;
      }
      await supabase
        .from('gdt_sites')
        .update({ last_synced_manifest_count: 0 })
        .eq('id', site_id);
      return NextResponse.json({ ok: true, message: 'All manifests cleared for this portal.' });
    }

    if (action === 'clear_site_reports') {
      const { site_id } = payload;
      const { error } = await supabase
        .from('gdt_report_catalog')
        .delete()
        .eq('site_id', site_id);
      if (error) throw error;
      await supabase
        .from('gdt_sites')
        .update({
          last_catalog_synced_at: null,
          last_synced_report_count: 0,
          last_synced_manifest_count: 0,
        })
        .eq('id', site_id);
      return NextResponse.json({
        ok: true,
        message: 'All reports and manifests deleted for this portal.',
      });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}