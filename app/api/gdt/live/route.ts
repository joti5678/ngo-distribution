import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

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
    let effectiveStatus: 'online' | 'busy' | 'paused' | 'offline' = 'offline';
    if (isFresh && w.status !== 'offline') {
      if (w.status === 'busy') effectiveStatus = 'busy';
      else if (w.status === 'paused' || w.is_paused) effectiveStatus = 'paused';
      else effectiveStatus = 'online';
    }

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
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const jobId = req.nextUrl.searchParams.get('jobId');
    const jobIdsParam = req.nextUrl.searchParams.get('jobIds') || '';
    const quickJobIdsParam = req.nextUrl.searchParams.get('quickJobIds') || '';

    const jobIds = Array.from(
      new Set(
        [
          ...(jobId ? [jobId] : []),
          ...jobIdsParam.split(',').map((s) => s.trim()),
        ].filter(Boolean)
      )
    );

    const quickJobIds = Array.from(
      new Set(
        quickJobIdsParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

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
        .select(
          'id, site_name, site_code, sort_order, last_catalog_synced_at, status_source_report_name'
        )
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
          'id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, valid_from, valid_to, is_active, status_override, review_status, target_total, delivered_count, pending_count, litigation_count, verified_count, last_status_synced_at'
        )
        .is('deleted_at', null),
      supabase
        .from('gdt_query_presets')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('last_used_at', { ascending: false }),
      supabase
        .from('gdt_live_results')
        .select('*')
        .order('updated_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(120),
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
          verified_count: 0,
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
        verified_count: matchedMaster.verified_count || 0,
      };
    });

    const enrichResultRow = (res: any) => {
      const cleanName = (res.manifest_name || '').trim().toLowerCase();
      const matchedMaster =
        (res.site_id ? masterBySiteAndName.get(`${res.site_id}::${cleanName}`) : null) ||
        masterByNameFallback.get(cleanName) ||
        null;
      const resolvedCampId = res.camp_id || matchedMaster?.camp_id || null;
      const resolvedDpId =
        matchedMaster?.distribution_point_id ||
        (resolvedCampId ? campDpMap.get(resolvedCampId) || null : null);

      return {
        ...res,
        camp_id: resolvedCampId,
        distribution_point_id: resolvedDpId,
        manifest_type: matchedMaster?.manifest_type || null,
        valid_from: res.beneficiary_status?.begin_date || matchedMaster?.valid_from || null,
        valid_to: res.beneficiary_status?.end_date || matchedMaster?.valid_to || null,
      };
    };

    const enrichedResults = (results || []).map(enrichResultRow);

    let quickViewResults: any[] = [];
    if (quickJobIds.length > 0) {
      const { data: qvData } = await supabase
        .from('gdt_live_results')
        .select('*')
        .in('job_id', quickJobIds)
        .order('updated_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false });
      quickViewResults = (qvData || []).map(enrichResultRow);
    }

    let jobs: any[] = [];
    if (jobIds.length > 0) {
      const { data: jobsData } = await supabase
        .from('gdt_jobs')
        .select(
          'id, site_id, job_type, status, target_worker_id, claimed_by_worker, logs, error_message, updated_at'
        )
        .in('id', jobIds);
      jobs = jobsData || [];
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
        results: enrichedResults,
        quick_view_results: quickViewResults,
        workers,
        default_target_worker: sysSettings?.default_target_worker || 'AUTO',
        worker: {
          status: summaryStatus,
          online_count: onlineWorkers.length,
          busy_count: onlineWorkers.filter((w) => w.status === 'busy').length,
          last_heartbeat: legacyWorker?.last_heartbeat || workers[0]?.last_heartbeat || null,
          worker_name: legacyWorker?.worker_name || workers[0]?.worker_name || 'Office-Laptop',
        },
        job: jobs[0] || null,
        jobs,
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
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { action, masterPassword, payload } = body || {};
    const supabase = getGdtAdminSupabase();

    if (action === 'verify_master_password') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Access to delete controls denied.' },
          { status: 403 }
        );
      }
      return NextResponse.json({ ok: true, message: 'Delete controls unlocked.' });
    }

    if (MASTER_PROTECTED_ACTIONS.has(action)) {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Delete operation blocked.' },
          { status: 403 }
        );
      }
    }

    // 1. Trigger Single-Site OR Multi-Site Live Fetch (Always LPG first, then NFI second!)
    // Supports both Live Board mode and Quick View (temporary) mode, plus Save PDF / Word / Excel
    if (action === 'fetch_reports') {
      const {
        site_id,
        site_batches,
        items,
        begin_date,
        end_date,
        download_pdf,
        download_word,
        download_excel,
        include_status_hint,
        quick_view,
        show_browser,
        record_video,
        target_worker_id,
      } = payload || {};

      const batches: {
        site_id: string;
        items: any[];
        begin_date?: string;
        end_date?: string;
      }[] =
        Array.isArray(site_batches) && site_batches.length > 0
          ? site_batches
          : site_id && Array.isArray(items) && items.length > 0
          ? [{ site_id, items, begin_date, end_date }]
          : [];

      if (batches.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one report or manifest to fetch.' },
          { status: 400 }
        );
      }

      const { data: siteRows } = await supabase
        .from('gdt_sites')
        .select('id, site_name, site_code, status_source_report_name');

      const siteMetaMap = new Map<string, { label: string; statusReport: string | null }>();
      for (const s of siteRows || []) {
        siteMetaMap.set(s.id, {
          label: `${s.site_name || ''} ${s.site_code || ''}`.toLowerCase(),
          statusReport: s.status_source_report_name || null,
        });
      }

      const getSitePriority = (sId: string): number => {
        const lbl = siteMetaMap.get(sId)?.label || '';
        if (lbl.includes('lpg')) return 0;
        if (lbl.includes('nfi')) return 1;
        return 2;
      };

      const sortedBatches = [...batches].sort(
        (a, b) => getSitePriority(a.site_id) - getSitePriority(b.site_id)
      );

      const nowIso = new Date().toISOString();
      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);

      const allItems = sortedBatches.flatMap((b) => b.items || []);
      const uniqueReportIds = Array.from(
        new Set(allItems.map((i: any) => i.report_id).filter(Boolean))
      ) as string[];
      const uniqueManifestIds = Array.from(
        new Set(allItems.map((i: any) => i.manifest_id).filter(Boolean))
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

      const baseMs = Date.now();
      const createdJobs: any[] = [];

      for (let i = 0; i < sortedBatches.length; i++) {
        const b = sortedBatches[i];
        if (!b.site_id || !Array.isArray(b.items) || b.items.length === 0) continue;

        const orderedTs = new Date(baseMs + i * 1000).toISOString();
        const statusReportForSite = siteMetaMap.get(b.site_id)?.statusReport || null;
        const batchBegin = b.begin_date || begin_date;
        const batchEnd = b.end_date || end_date || batchBegin;

        const { data: createdJob, error } = await supabase
          .from('gdt_jobs')
          .insert({
            site_id: b.site_id,
            job_type: 'fetch_reports',
            status: 'pending',
            target_worker_id: cleanTargetWorker,
            created_at: orderedTs,
            updated_at: orderedTs,
            payload: {
              items: b.items,
              begin_date: batchBegin,
              end_date: batchEnd,
              download_pdf: Boolean(download_pdf),
              download_word: Boolean(download_word),
              download_excel: Boolean(download_excel),
              include_status_hint: include_status_hint ?? true,
              quick_view: Boolean(quick_view),
              status_source_report_name: statusReportForSite,
              show_browser: Boolean(show_browser),
              record_video: Boolean(record_video),
            },
            logs: [],
          })
          .select('id, site_id, status, target_worker_id')
          .single();

        if (error) throw error;
        if (createdJob) createdJobs.push(createdJob);
      }

      if (createdJobs.length === 0) {
        return NextResponse.json(
          { error: 'No valid fetch items could be queued.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        job: createdJobs[0],
        jobs: createdJobs,
        job_ids: createdJobs.map((j) => j.id),
      });
    }

    // 1A. Dismiss Temporary Quick View Results (Only removes unsaved temporary Quick View cards)
    if (action === 'dismiss_quick_view_results') {
      const resultIds: string[] = Array.isArray(payload?.result_ids)
        ? payload.result_ids.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];
      const jobIds: string[] = Array.isArray(payload?.job_ids)
        ? payload.job_ids.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];

      if (resultIds.length > 0) {
        const { error } = await supabase
          .from('gdt_live_results')
          .delete()
          .in('id', resultIds)
          .eq('is_saved', false);
        if (error) throw error;
      } else if (jobIds.length > 0) {
        const { error } = await supabase
          .from('gdt_live_results')
          .delete()
          .in('job_id', jobIds)
          .eq('is_saved', false);
        if (error) throw error;
      }

      return NextResponse.json({ ok: true, message: 'Quick View results cleared cleanly.' });
    }

    // 1B. Save Dynamic Status Source Report Settings per Portal
    if (action === 'save_status_source_settings') {
      const updates: { site_id: string; status_source_report_name: string | null }[] =
        Array.isArray(payload?.updates) ? payload.updates : [];

      for (const u of updates) {
        if (!u.site_id) continue;
        const cleanVal = String(u.status_source_report_name || '').trim() || null;
        const { error } = await supabase
          .from('gdt_sites')
          .update({
            status_source_report_name: cleanVal,
            updated_at: new Date().toISOString(),
          })
          .eq('id', u.site_id);
        if (error) throw error;
      }

      return NextResponse.json({
        ok: true,
        message: 'Status source report settings saved for each server.',
      });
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
      let q = supabase.from('gdt_report_catalog').update({ is_hidden: false });
      if (site_id && site_id !== 'ALL') {
        q = q.eq('site_id', site_id);
      }
      const { error } = await q;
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
      const { preset_id, site_id, preset_name, items } = payload || {};
      if (!site_id || !preset_name?.trim() || !Array.isArray(items) || items.length === 0) {
        return NextResponse.json(
          { error: 'Saved group name and at least one selected item are required.' },
          { status: 400 }
        );
      }

      if (preset_id) {
        const { error } = await supabase
          .from('gdt_query_presets')
          .update({
            preset_name: preset_name.trim(),
            items,
            last_used_at: new Date().toISOString(),
          })
          .eq('id', preset_id);
        if (error) throw error;
        return NextResponse.json({ ok: true, message: `Saved group "${preset_name.trim()}" updated.` });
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
      return NextResponse.json({ ok: true, message: `Saved group "${preset_name.trim()}" created.` });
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

    // Common Master Password Protected Deletes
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
      return NextResponse.json({ ok: true, message: 'Saved group deleted.' });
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