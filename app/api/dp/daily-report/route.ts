import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { isDpPermitted, resolveWarehouseAuth } from '@/lib/warehouseServer';
import {
  DEFAULT_MANIFEST_THEME_SETTINGS,
  sanitizeManifestThemeSettings,
} from '@/lib/manifestThemes';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  sanitizeWhatsAppTemplates,
} from '@/lib/whatsappBuilder';

export const maxDuration = 60;

const MANIFEST_THEME_SETTING_ID = 'daily_report_manifest_theme';
const WHATSAPP_TEMPLATES_SETTING_ID = 'daily_report_whatsapp_templates';

type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

function isValidHhCalcMode(val: any): val is HhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

function getGmt6NowParts() {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh24 = nowGmt6.getUTCHours();
  const hh = String(hh24).padStart(2, '0');
  const min = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const sec = String(nowGmt6.getUTCSeconds()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');

  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    time24: `${hh}:${min}:${sec}`,
    displayDateTime: `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`,
  };
}

function getSortableGmt6DateString(selectedDateStr: string): string {
  const cleanDate = String(selectedDateStr || '').split('T')[0];
  const { time24 } = getGmt6NowParts();
  return `${cleanDate}T${time24}.000Z`;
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

function computeEffectiveActive(
  m: {
    valid_from: string | null;
    valid_to: string | null;
    status_override: string | null;
    is_active: boolean | null;
    status?: string | null;
  },
  targetDate: string
): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  const statusLow = String(m.status || '').trim().toLowerCase();
  if (statusLow === 'hold') return false;
  if (m.valid_from && m.valid_to) {
    const vf = String(m.valid_from).split('T')[0];
    const vt = String(m.valid_to).split('T')[0];
    return targetDate >= vf && targetDate <= vt;
  }
  if (m.valid_to) return targetDate <= String(m.valid_to).split('T')[0];
  if (m.valid_from) return targetDate >= String(m.valid_from).split('T')[0];
  if (statusLow === 'inactive') return false;
  return Boolean(m.is_active ?? statusLow === 'active');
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
    const { dateStr: todayDhaka } = getGmt6NowParts();
    const targetDate = req.nextUrl.searchParams.get('date') || todayDhaka;
    const historyLimit = Math.min(
      500,
      Math.max(10, parseInt(req.nextUrl.searchParams.get('historyLimit') || '25', 10) || 25)
    );
    const jobIdsParam = req.nextUrl.searchParams.get('jobIds') || '';
    const jobIds = jobIdsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let scopedDpIds: string[] = [];
    let hasDpScope = false;
    let isNoAccess = false;

    if (auth.isSuperAdmin) {
      const dpIdsParam = req.nextUrl.searchParams.get('dpIds') || '';
      const requestedDpIds = dpIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s !== 'NONE-NO-ACCESS');
      if (requestedDpIds.length > 0) {
        scopedDpIds = requestedDpIds;
        hasDpScope = true;
      }
    } else {
      scopedDpIds = auth.assignedDpIds;
      hasDpScope = true;
      if (scopedDpIds.length === 0) {
        isNoAccess = true;
      }
    }

    const authUserPayload = {
      id: auth.userId,
      name: auth.userName,
      email: auth.userEmail || '',
      role_name: auth.roleName,
      is_super_admin: auth.isSuperAdmin,
      no_dp_assigned: isNoAccess,
    };

    if (isNoAccess) {
      return NextResponse.json(
        {
          auth_user: authUserPayload,
          today_dhaka: todayDhaka,
          target_date: targetDate,
          manifest_theme_settings: DEFAULT_MANIFEST_THEME_SETTINGS,
          whatsapp_templates: DEFAULT_WHATSAPP_TEMPLATES,
          sites: [],
          distribution_points: [],
          products: [],
          manifest_types: [],
          manifests: [],
          manifest_items: [],
          inventory: [],
          distributions: [],
          distribution_items: [],
          history_distributions: [],
          total_history_count: 0,
          live_results: [],
          v2_daily_results: [],
          saved_drafts: [],
          workers: [],
          default_target_worker: 'AUTO',
          worker: { status: 'offline', online_count: 0, busy_count: 0 },
          jobs: [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    let dpsQuery = supabase
      .from('distribution_points')
      .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (hasDpScope) dpsQuery = dpsQuery.in('id', scopedDpIds);

    let manifestsQuery = supabase
      .from('manifests')
      .select('*')
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    if (hasDpScope) manifestsQuery = manifestsQuery.in('distribution_point_id', scopedDpIds);

    let dateDistQuery = supabase
      .from('distributions')
      .select('*')
      .eq('distribution_date', targetDate)
      .order('created_at', { ascending: false });
    if (hasDpScope) dateDistQuery = dateDistQuery.in('distribution_point_id', scopedDpIds);

    let histDistQuery = supabase
      .from('distributions')
      .select(
        `
        *,
        distribution_points (id, name, code, nfi_warehouse_id, lpg_warehouse_id),
        distribution_items (
          id, quantity, total_hh, manifest_total_hh, product_id, manifest_id,
          products (id, name, code, unit_type, product_type, is_open_stock),
          manifests (id, title, manifest_code, sort_order)
        )
      `
      )
      .order('distribution_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(historyLimit);
    if (hasDpScope) histDistQuery = histDistQuery.in('distribution_point_id', scopedDpIds);

    let histCountQuery = supabase.from('distributions').select('*', { count: 'exact', head: true });
    if (hasDpScope) histCountQuery = histCountQuery.in('distribution_point_id', scopedDpIds);

    let draftsQuery = supabase
      .from('distribution_report_drafts')
      .select('*')
      .eq('report_date', targetDate);
    if (hasDpScope) draftsQuery = draftsQuery.in('distribution_point_id', scopedDpIds);

    const [
      { data: sites },
      { data: dps },
      { data: products },
      { data: manifestTypes },
      { data: manifests },
      { data: manifestItems },
      { data: inventoryRows },
      { data: dateDistributions },
      { data: historyDistributions },
      { count: totalHistoryCount },
      { data: liveResults },
      v2DailyRes,
      draftsRes,
      appSettingsRes,
      { data: workerRows },
      { data: legacyWorker },
      { data: sysSettings },
    ] = await Promise.all([
      supabase
        .from('gdt_sites')
        .select('id, site_name, site_code, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      dpsQuery,
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, status, is_open_stock, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifest_types')
        .select('id, name, hh_calc_mode, is_active, sort_order')
        .order('sort_order', { ascending: true }),
      manifestsQuery,
      supabase.from('manifest_items').select('*').order('sort_order', { ascending: true }),
      supabase.from('inventory').select('id, warehouse_id, product_id, quantity, last_updated'),
      dateDistQuery,
      histDistQuery,
      histCountQuery,
      supabase
        .from('gdt_live_results')
        .select('*')
        .eq('begin_date', targetDate)
        .order('created_at', { ascending: false })
        .limit(250),
      supabase
        .from('gdt_v2_daily_store')
        .select(
          'id, record_status, source_type, report_category, manifest_id, manifest_name, distribution_point_id, report_name, report_date, total_hh, total_qty, unmapped_count, total_check_status, item_lines, source_file_name, updated_at, finalized_at'
        )
        .eq('report_date', targetDate)
        .order('updated_at', { ascending: false })
        .limit(300),
      draftsQuery,
      supabase
        .from('app_settings')
        .select('id, settings')
        .in('id', [MANIFEST_THEME_SETTING_ID, WHATSAPP_TEMPLATES_SETTING_ID]),
      auth.isSuperAdmin
        ? supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true })
        : Promise.resolve({ data: [] }),
      auth.isSuperAdmin
        ? supabase.from('gdt_worker_status').select('*').eq('id', 1).maybeSingle()
        : Promise.resolve({ data: null }),
      auth.isSuperAdmin
        ? supabase
            .from('gdt_system_settings')
            .select('default_target_worker')
            .eq('id', 1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const settingsRows = Array.isArray(appSettingsRes?.data) ? appSettingsRes.data : [];
    const rawThemeSetting = settingsRows.find((r: any) => r.id === MANIFEST_THEME_SETTING_ID)?.settings;
    const rawWaSetting = settingsRows.find((r: any) => r.id === WHATSAPP_TEMPLATES_SETTING_ID)?.settings;

    const manifestThemeSettings = sanitizeManifestThemeSettings(rawThemeSetting);
    const whatsappTemplates = sanitizeWhatsAppTemplates(rawWaSetting);

    const typeHhModeMap = new Map<string, HhCalcMode>();
    for (const t of manifestTypes || []) {
      if (t.name && isValidHhCalcMode(t.hh_calc_mode)) {
        typeHhModeMap.set(String(t.name).trim().toLowerCase(), t.hh_calc_mode);
      }
    }

    const distIds = (dateDistributions || []).map((d) => d.id);
    let distItems: any[] = [];
    if (distIds.length > 0) {
      const { data: itemsData } = await supabase
        .from('distribution_items')
        .select('*')
        .in('distribution_id', distIds);
      distItems = itemsData || [];
    }

    let jobs: any[] = [];
    if (auth.isSuperAdmin && jobIds.length > 0) {
      const { data: jobsData } = await supabase
        .from('gdt_jobs')
        .select(
          'id, site_id, job_type, status, target_worker_id, claimed_by_worker, logs, error_message, updated_at'
        )
        .in('id', jobIds);
      jobs = jobsData || [];
    }

    const enrichedManifests = (manifests || []).map((m) => {
      const overrideValid = isValidHhCalcMode(m.hh_calc_mode);
      const typeKey = String(m.manifest_type || '').trim().toLowerCase();
      const effectiveHhMode: HhCalcMode = overrideValid
        ? m.hh_calc_mode
        : typeHhModeMap.get(typeKey) || 'sum_item_hh';

      return {
        ...m,
        effective_active: computeEffectiveActive(m, targetDate),
        effective_hh_calc_mode: effectiveHhMode,
      };
    });

    const savedDrafts = draftsRes.error ? [] : draftsRes.data || [];
    const v2DailyResults = v2DailyRes.error ? [] : v2DailyRes.data || [];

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
        auth_user: authUserPayload,
        today_dhaka: todayDhaka,
        target_date: targetDate,
        manifest_theme_settings: manifestThemeSettings,
        whatsapp_templates: whatsappTemplates,
        sites: sites || [],
        distribution_points: dps || [],
        products: products || [],
        manifest_types: manifestTypes || [],
        manifests: enrichedManifests,
        manifest_items: manifestItems || [],
        inventory: inventoryRows || [],
        distributions: dateDistributions || [],
        distribution_items: distItems,
        history_distributions: historyDistributions || [],
        total_history_count: totalHistoryCount || 0,
        live_results: liveResults || [],
        v2_daily_results: v2DailyResults,
        saved_drafts: savedDrafts,
        workers,
        default_target_worker: sysSettings?.default_target_worker || 'AUTO',
        worker: {
          status: summaryStatus,
          online_count: onlineWorkers.length,
          busy_count: onlineWorkers.filter((w) => w.status === 'busy').length,
          last_heartbeat: legacyWorker?.last_heartbeat || workers[0]?.last_heartbeat || null,
          worker_name: legacyWorker?.worker_name || workers[0]?.worker_name || 'Office-Laptop',
        },
        jobs,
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
    const { action, payload } = body;
    const supabase = getGdtAdminSupabase();

    // ০এ. গ্লোবাল ম্যানিফেস্ট কার্ড থিম সেটিংস সেভ
    if (action === 'save_manifest_theme_settings') {
      if (!auth.isSuperAdmin) {
        return NextResponse.json(
          { error: 'Only Admin / Super Admin accounts can change global card theme settings.' },
          { status: 403 }
        );
      }

      const cleanSettings = sanitizeManifestThemeSettings(payload);
      const { error: upsertErr } = await supabase
        .from('app_settings')
        .upsert(
          {
            id: MANIFEST_THEME_SETTING_ID,
            settings: cleanSettings,
          },
          { onConflict: 'id' }
        );

      if (upsertErr) throw upsertErr;

      return NextResponse.json({
        ok: true,
        manifest_theme_settings: cleanSettings,
        message: 'Manifest card theme saved globally for both report pages!',
      });
    }

    // ০বি. গ্লোবাল ডায়নামিক WhatsApp টেমপ্লেট সেভ (উভয় পেজে কাজ করবে)
    if (action === 'save_whatsapp_templates') {
      if (!auth.isSuperAdmin) {
        return NextResponse.json(
          { error: 'Only Admin / Super Admin accounts can edit WhatsApp copy templates.' },
          { status: 403 }
        );
      }

      const cleanTemplates = sanitizeWhatsAppTemplates(payload);
      const { error: upsertErr } = await supabase
        .from('app_settings')
        .upsert(
          {
            id: WHATSAPP_TEMPLATES_SETTING_ID,
            settings: { templates: cleanTemplates },
          },
          { onConflict: 'id' }
        );

      if (upsertErr) throw upsertErr;

      return NextResponse.json({
        ok: true,
        whatsapp_templates: cleanTemplates,
        message: 'WhatsApp copy templates saved globally for both report pages!',
      });
    }

    // ১. Shared DP + Date ড্রাফট সেভ
    if (action === 'save_draft') {
      const reportDate = String(payload?.report_date || '').split('T')[0].trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
        return NextResponse.json({ error: 'Valid report_date is required.' }, { status: 400 });
      }

      const rawDrafts: any[] = Array.isArray(payload?.drafts)
        ? payload.drafts
        : payload?.distribution_point_id
        ? [
            {
              distribution_point_id: payload.distribution_point_id,
              remarks: payload.remarks ?? null,
              draft_data: payload.draft_data ?? {},
            },
          ]
        : [];

      if (rawDrafts.length === 0) {
        return NextResponse.json({ error: 'No draft payload provided.' }, { status: 400 });
      }

      const nowIso = new Date().toISOString();
      const { displayDateTime: gmt6DisplayNow } = getGmt6NowParts();
      const rowsToUpsert: any[] = [];

      for (const d of rawDrafts) {
        const dpId = String(d?.distribution_point_id || '').trim();
        if (!dpId || !isDpPermitted(auth, dpId)) {
          return NextResponse.json(
            { error: 'You are not authorized to save a draft for this Distribution Point.' },
            { status: 403 }
          );
        }
        rowsToUpsert.push({
          distribution_point_id: dpId,
          report_date: reportDate,
          remarks: d.remarks ? String(d.remarks) : null,
          draft_data: d.draft_data && typeof d.draft_data === 'object' ? d.draft_data : {},
          updated_by_id: auth.userId,
          updated_by_name: auth.userName,
          updated_by_email: auth.userEmail || null,
          updated_at_gmt6: gmt6DisplayNow,
          updated_at: nowIso,
        });
      }

      const { data: savedRows, error: upsertErr } = await supabase
        .from('distribution_report_drafts')
        .upsert(rowsToUpsert, { onConflict: 'distribution_point_id,report_date' })
        .select('*');

      if (upsertErr) throw upsertErr;

      return NextResponse.json({
        ok: true,
        saved_drafts: savedRows || [],
        saved_at_gmt6: gmt6DisplayNow,
        saved_by_name: auth.userName,
        message: `Draft saved (${gmt6DisplayNow}).`,
      });
    }

    // ২. Shared DP + Date ড্রাফট ডিলিট
    if (action === 'delete_draft') {
      const reportDate = String(payload?.report_date || '').split('T')[0].trim();
      const dpIds: string[] = Array.isArray(payload?.distribution_point_ids)
        ? payload.distribution_point_ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : payload?.distribution_point_id
        ? [String(payload.distribution_point_id).trim()]
        : [];

      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate) || dpIds.length === 0) {
        return NextResponse.json(
          { error: 'Valid report_date and distribution_point_id are required.' },
          { status: 400 }
        );
      }

      for (const dpId of dpIds) {
        if (!isDpPermitted(auth, dpId)) {
          return NextResponse.json(
            { error: 'You are not authorized to discard draft for this Distribution Point.' },
            { status: 403 }
          );
        }
      }

      const { error: delErr } = await supabase
        .from('distribution_report_drafts')
        .delete()
        .eq('report_date', reportDate)
        .in('distribution_point_id', dpIds);

      if (delErr) throw delErr;

      return NextResponse.json({
        ok: true,
        message: 'Saved draft discarded.',
      });
    }

    // ৩. Auto-Fetch Jobs
    if (action === 'trigger_auto_fetch') {
      if (!auth.isSuperAdmin) {
        return NextResponse.json(
          { error: 'Only Admin / Super Admin accounts can trigger portal auto-fetch jobs.' },
          { status: 403 }
        );
      }

      const { date, site_batches, download_pdf, show_browser, target_worker_id } = payload || {};
      if (!date || !Array.isArray(site_batches) || site_batches.length === 0) {
        return NextResponse.json(
          { error: 'No portal-linked manifests available to auto-fetch.' },
          { status: 400 }
        );
      }

      const { data: siteRows } = await supabase
        .from('gdt_sites')
        .select('id, site_name, site_code');
      const siteInfoMap = new Map<string, string>();
      for (const s of siteRows || []) {
        siteInfoMap.set(s.id, `${s.site_name || ''} ${s.site_code || ''}`.toLowerCase());
      }

      const getSitePriority = (siteId: string): number => {
        const label = siteInfoMap.get(siteId) || '';
        if (label.includes('lpg')) return 0;
        if (label.includes('nfi')) return 1;
        return 2;
      };

      const sortedBatches = [...site_batches].sort(
        (a, b) => getSitePriority(a.site_id) - getSitePriority(b.site_id)
      );

      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);
      const createdJobIds: string[] = [];
      const baseTimeMs = Date.now();

      for (let i = 0; i < sortedBatches.length; i++) {
        const batch = sortedBatches[i];
        if (!batch.site_id || !Array.isArray(batch.items) || batch.items.length === 0) continue;

        const seen = new Set<string>();
        const uniqueItems = batch.items.filter((it: any) => {
          const k = `${String(it.report_name || '').trim().toLowerCase()}||${String(
            it.manifest_name || ''
          )
            .trim()
            .toLowerCase()}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });

        if (uniqueItems.length === 0) continue;

        const orderedTimestamp = new Date(baseTimeMs + i * 1000).toISOString();

        const { data: createdJob, error } = await supabase
          .from('gdt_jobs')
          .insert({
            site_id: batch.site_id,
            job_type: 'fetch_reports',
            status: 'pending',
            target_worker_id: cleanTargetWorker,
            created_at: orderedTimestamp,
            updated_at: orderedTimestamp,
            payload: {
              items: uniqueItems,
              begin_date: date,
              end_date: date,
              download_pdf: Boolean(download_pdf),
              show_browser: show_browser ?? true,
              record_video: false,
            },
            logs: [],
          })
          .select('id')
          .single();

        if (error) throw error;
        if (createdJob?.id) createdJobIds.push(createdJob.id);
      }

      if (createdJobIds.length === 0) {
        return NextResponse.json(
          { error: 'No valid fetch items could be queued.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        job_ids: createdJobIds,
        message: `Auto-fetch queued (${createdJobIds.length} portal job(s): LPG first, then NFI).`,
      });
    }

    // ৪. Same-Day Duplicate Check
    if (action === 'check_same_day_duplicates') {
      const { distribution_date, dp_ids, exclude_distribution_id } = payload || {};
      if (!distribution_date || !Array.isArray(dp_ids) || dp_ids.length === 0) {
        return NextResponse.json({ ok: true, existing_reports: [] });
      }

      const permittedDpIds = dp_ids
        .map((id: any) => String(id || '').trim())
        .filter((id: string) => id && isDpPermitted(auth, id));

      if (permittedDpIds.length === 0) {
        return NextResponse.json({ ok: true, existing_reports: [] });
      }

      let q = supabase
        .from('distributions')
        .select(
          `
          *,
          distribution_points (id, name, code),
          distribution_items (
            id, quantity, total_hh, manifest_total_hh,
            products (name, code, unit_type),
            manifests (title)
          )
        `
        )
        .in('distribution_point_id', permittedDpIds)
        .eq('distribution_date', distribution_date)
        .order('created_at', { ascending: false });

      if (exclude_distribution_id) {
        q = q.neq('id', exclude_distribution_id);
      }

      const { data, error } = await q;
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        existing_reports: data || [],
      });
    }

    // ৫. Atomic Combined Save / Update + অটো ড্রাফট ক্লিনআপ
    if (action === 'save_distribution_batch') {
      const { distribution_date, remarks, client_request_id, groups } = payload || {};

      if (!distribution_date || !Array.isArray(groups) || groups.length === 0) {
        return NextResponse.json(
          { error: 'Date and at least one DP group with items are required.' },
          { status: 400 }
        );
      }

      const submittedDpIds: string[] = [];

      for (const g of groups) {
        const dpId = String(g?.distribution_point_id || '').trim();
        if (!dpId || !isDpPermitted(auth, dpId)) {
          return NextResponse.json(
            { error: 'You are not authorized to submit reports for this Distribution Point.' },
            { status: 403 }
          );
        }
        submittedDpIds.push(dpId);

        if (g?.distribution_id) {
          const { data: existingDist } = await supabase
            .from('distributions')
            .select('id, distribution_point_id')
            .eq('id', g.distribution_id)
            .maybeSingle();
          if (!existingDist || !isDpPermitted(auth, existingDist.distribution_point_id)) {
            return NextResponse.json(
              { error: 'You are not authorized to update this distribution transaction.' },
              { status: 403 }
            );
          }
        }
      }

      const exactDateTimeStr = getSortableGmt6DateString(distribution_date);
      const { displayDateTime: gmt6DisplayNow } = getGmt6NowParts();

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_save_distribution_batch', {
        p_payload: {
          distribution_date,
          remarks: remarks || null,
          operator_id: auth.userId,
          operator_name: auth.userName,
          operator_email: auth.userEmail || null,
          exact_datetime: exactDateTimeStr,
          gmt6_display: gmt6DisplayNow,
          client_request_id: (client_request_id || '').trim() || null,
          groups,
        },
      });

      if (rpcErr) {
        return NextResponse.json(
          { error: rpcErr.message || 'Database transaction rolled back safely.' },
          { status: 500 }
        );
      }

      try {
        const uniqueDpIds = Array.from(new Set(submittedDpIds));
        const cleanDate = String(distribution_date).split('T')[0];
        if (uniqueDpIds.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
          await supabase
            .from('distribution_report_drafts')
            .delete()
            .eq('report_date', cleanDate)
            .in('distribution_point_id', uniqueDpIds);
        }
      } catch {
        // ignore draft cleanup error
      }

      const createdCount = Number(rpcRes?.created_count || 0);
      const updatedCount = Number(rpcRes?.updated_count || 0);
      const idempotentCount = Number(rpcRes?.idempotent_count || 0);
      const totalItems = Number(rpcRes?.total_items || 0);
      const savedTransactions = Array.isArray(rpcRes?.saved_transactions)
        ? rpcRes.saved_transactions
        : [];

      const summaryParts: string[] = [];
      if (createdCount > 0) summaryParts.push(`Submitted ${createdCount} report(s)`);
      if (updatedCount > 0) summaryParts.push(`Updated ${updatedCount} report(s)`);

      let message =
        summaryParts.length > 0
          ? `${summaryParts.join(' & ')} (${totalItems} item(s)) — inventory & ledger updated!`
          : 'Report already saved safely (duplicate retry prevented).';

      if (summaryParts.length > 0 && idempotentCount > 0) {
        message += ` (${idempotentCount} already synced)`;
      }

      return NextResponse.json({
        ok: true,
        result: rpcRes,
        saved_transactions: savedTransactions,
        message,
      });
    }

    // ৬. Atomic Edit Existing Transaction
    if (action === 'edit_distribution') {
      const { distribution_id, distribution_date, remarks, client_request_id, items } =
        payload || {};

      if (!distribution_id || !distribution_date || !Array.isArray(items)) {
        return NextResponse.json(
          { error: 'Distribution ID, date, and items are required.' },
          { status: 400 }
        );
      }

      const { data: existingDist } = await supabase
        .from('distributions')
        .select('id, distribution_point_id')
        .eq('id', distribution_id)
        .maybeSingle();

      if (!existingDist) {
        return NextResponse.json({ error: 'Distribution transaction not found.' }, { status: 404 });
      }
      if (!isDpPermitted(auth, existingDist.distribution_point_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to edit this distribution transaction.' },
          { status: 403 }
        );
      }

      const exactDateTimeStr = getSortableGmt6DateString(distribution_date);
      const { displayDateTime: gmt6EditNow } = getGmt6NowParts();

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_edit_distribution', {
        p_payload: {
          distribution_id,
          distribution_date,
          remarks: remarks || null,
          operator_id: auth.userId,
          operator_name: auth.userName,
          operator_email: auth.userEmail || null,
          exact_datetime: exactDateTimeStr,
          gmt6_display: gmt6EditNow,
          client_request_id: (client_request_id || '').trim() || null,
          items,
        },
      });

      if (rpcErr) {
        return NextResponse.json(
          { error: rpcErr.message || 'Edit rolled back safely. No partial changes saved.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        ok: true,
        result: rpcRes,
        txn_code: rpcRes?.txn_code || `DIST-${String(distribution_id).split('-')[0].toUpperCase()}`,
        dp_name: rpcRes?.dp_name || 'Distribution Point',
        distribution_date: rpcRes?.distribution_date || distribution_date,
        message: rpcRes?.idempotent
          ? 'Changes were already saved safely.'
          : 'Transaction updated & stock balance adjusted successfully!',
      });
    }

    // ৭. Atomic Delete / Revert Transaction
    if (action === 'delete_distribution') {
      const { distribution_id } = payload || {};
      if (!distribution_id) {
        return NextResponse.json({ error: 'Distribution ID is required.' }, { status: 400 });
      }

      const { data: existingDist } = await supabase
        .from('distributions')
        .select('id, distribution_point_id')
        .eq('id', distribution_id)
        .maybeSingle();

      if (!existingDist) {
        return NextResponse.json({ error: 'Distribution transaction not found.' }, { status: 404 });
      }
      if (!isDpPermitted(auth, existingDist.distribution_point_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to delete this distribution transaction.' },
          { status: 403 }
        );
      }

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_delete_distribution', {
        p_distribution_id: distribution_id,
      });

      if (rpcErr) {
        return NextResponse.json(
          { error: rpcErr.message || 'Delete rolled back safely.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        ok: true,
        result: rpcRes,
        txn_code: rpcRes?.txn_code || `DIST-${String(distribution_id).split('-')[0].toUpperCase()}`,
        dp_name: rpcRes?.dp_name || 'Distribution Point',
        distribution_date: rpcRes?.distribution_date || '',
        message: 'Transaction deleted & warehouse stock restored.',
      });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}