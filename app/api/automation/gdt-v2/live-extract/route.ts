import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { getTodayGmt6, resolveWarehouseAuth } from '@/lib/warehouseServer';
import {
  detectBestStrategy,
  executeStrategyOnSheet,
  extractManifestCreationDate,
  matchMasterManifest,
  parseRawGridToSheetResult,
} from '@/lib/gdtV2/engine';
import {
  GdtStrategyRecord,
  ManifestHhCalcMode,
  MasterManifestRef,
  ProductRef,
  ProductRouteRecord,
  RecordStatusV2,
  StrategyScope,
} from '@/lib/gdtV2/types';

export const maxDuration = 60;

function isValidManifestHhMode(val: any): val is ManifestHhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

function parseProgressCounts(
  beneficiaryStatus: any,
  statusSummary: any
): {
  delivered: number;
  pending_delivery: number;
  litigation: number;
  verified: number;
  total: number;
} | null {
  let delivered = 0;
  let pending_delivery = 0;
  let litigation = 0;
  let verified = 0;
  let explicitTotal = 0;

  if (beneficiaryStatus && typeof beneficiaryStatus === 'object') {
    delivered = Math.max(
      0,
      Number(beneficiaryStatus.delivered ?? beneficiaryStatus.Delivered) || 0
    );
    pending_delivery = Math.max(
      0,
      Number(
        beneficiaryStatus.pending_delivery ??
          beneficiaryStatus['Pending Delivery'] ??
          beneficiaryStatus.pending ??
          beneficiaryStatus.Pending
      ) || 0
    );
    litigation = Math.max(
      0,
      Number(beneficiaryStatus.litigation ?? beneficiaryStatus.Litigation) || 0
    );
    verified = Math.max(
      0,
      Number(
        beneficiaryStatus.verified ??
          beneficiaryStatus.Verified ??
          beneficiaryStatus.verified_not_delivered ??
          beneficiaryStatus['Verified (Not Delivered)'] ??
          beneficiaryStatus['Verified Not Delivered']
      ) || 0
    );
    explicitTotal = Math.max(
      0,
      Number(
        beneficiaryStatus.total ??
          beneficiaryStatus.total_beneficiaries ??
          beneficiaryStatus.Total
      ) || 0
    );
  }

  if (statusSummary && typeof statusSummary === 'object') {
    for (const [k, v] of Object.entries(statusSummary)) {
      const lk = String(k).trim().toLowerCase();
      const num = Math.max(0, Number(v) || 0);
      if (lk === 'delivered' && delivered === 0) delivered = num;
      else if (lk === 'litigation' && litigation === 0) litigation = num;
      else if (lk.includes('pending') && !lk.includes('verif') && pending_delivery === 0) {
        pending_delivery = num;
      } else if (
        (lk === 'verified' ||
          (lk.startsWith('verified') && !lk.includes('unverified') && !lk.includes('not_verified'))) &&
        verified === 0
      ) {
        verified = num;
      } else if ((lk === 'total' || lk === 'grand total') && explicitTotal === 0) {
        explicitTotal = num;
      }
    }
  }

  const total = explicitTotal || delivered + pending_delivery + litigation + verified;
  if (total > 0 || verified > 0) {
    return { delivered, pending_delivery, litigation, verified, total };
  }
  return null;
}

function buildNormalizedBeneficiaryStatus(beneficiaryStatus: any, statusSummary: any) {
  const counts = parseProgressCounts(beneficiaryStatus, statusSummary);
  if (!counts) {
    return beneficiaryStatus && typeof beneficiaryStatus === 'object' ? beneficiaryStatus : null;
  }
  return {
    ...(beneficiaryStatus && typeof beneficiaryStatus === 'object' ? beneficiaryStatus : {}),
    delivered: counts.delivered,
    pending_delivery: counts.pending_delivery,
    litigation: counts.litigation,
    verified: counts.verified,
    total: counts.total,
  };
}

async function syncProgressToMasterManifest(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  manifestId: string | null | undefined,
  beneficiaryStatus: any,
  statusSummary: any,
  nowIso: string
) {
  if (!manifestId) return;
  const counts = parseProgressCounts(beneficiaryStatus, statusSummary);
  if (!counts) return;

  try {
    await supabase
      .from('manifests')
      .update({
        target_total: counts.total,
        delivered_count: counts.delivered,
        pending_count: counts.pending_delivery,
        litigation_count: counts.litigation,
        verified_count: counts.verified,
        last_status_synced_at: nowIso,
      })
      .eq('id', manifestId);
  } catch {
    // Non-blocking
  }
}

async function loadEngineContext(supabase: ReturnType<typeof getGdtAdminSupabase>) {
  const [
    { data: strategies, error: sErr },
    { data: routes, error: rErr },
    { data: rawManifests, error: mErr },
    { data: manifestItems, error: miErr },
    { data: manifestTypes, error: mtErr },
    { data: products, error: pErr },
  ] = await Promise.all([
    supabase
      .from('gdt_v2_strategies')
      .select('*')
      .eq('is_active', true)
      .order('priority', { ascending: true }),
    supabase.from('gdt_v2_product_routes').select('*').eq('is_active', true),
    supabase
      .from('manifests')
      .select(
        'id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, hh_calc_mode, source_daily_report_name'
      )
      .is('deleted_at', null)
      .limit(1500),
    supabase
      .from('manifest_items')
      .select('manifest_id, product_id, report_column_header, qty_per_hh')
      .order('sort_order', { ascending: true }),
    supabase.from('manifest_types').select('name, hh_calc_mode'),
    supabase.from('products').select('id, name, code, unit_type, product_type'),
  ]);

  if (sErr) throw sErr;
  if (rErr) throw rErr;
  if (mErr) throw mErr;
  if (miErr) throw miErr;
  if (mtErr) throw mtErr;
  if (pErr) throw pErr;

  const typeHhModeMap = new Map<string, ManifestHhCalcMode>();
  for (const mt of manifestTypes || []) {
    if (mt.name && isValidManifestHhMode(mt.hh_calc_mode)) {
      typeHhModeMap.set(String(mt.name).trim().toLowerCase(), mt.hh_calc_mode);
    }
  }

  const itemsByManifest: Record<string, any[]> = {};
  for (const it of manifestItems || []) {
    const mid = String(it.manifest_id);
    if (!itemsByManifest[mid]) itemsByManifest[mid] = [];
    itemsByManifest[mid].push({
      product_id: it.product_id,
      report_column_header: it.report_column_header || null,
      qty_per_hh: Number(it.qty_per_hh) || 1,
    });
  }

  const manifests: (MasterManifestRef & { source_daily_report_name?: string | null })[] = (
    rawManifests || []
  ).map((m: any) => {
    const effectiveHhMode: ManifestHhCalcMode = isValidManifestHhMode(m.hh_calc_mode)
      ? m.hh_calc_mode
      : typeHhModeMap.get(String(m.manifest_type || '').trim().toLowerCase()) || 'sum_item_hh';

    return {
      ...m,
      effective_hh_calc_mode: effectiveHhMode,
      items: itemsByManifest[String(m.id)] || [],
    };
  });

  return {
    strategies: (strategies || []) as GdtStrategyRecord[],
    routes: (routes || []) as ProductRouteRecord[],
    manifests,
    products: (products || []) as ProductRef[],
  };
}

function buildGridFromLiveResultRow(lr: any): string[][] {
  const rawReportName = String(lr.report_name || 'GDT Live Report').trim();
  const rawManifestName = String(lr.manifest_name || 'Summary Report (Direct)').trim();
  const headersArr: string[] = Array.isArray(lr.headers)
    ? lr.headers.map((h: any) => String(h ?? '').trim())
    : [];
  const rowsArr: string[][] = Array.isArray(lr.rows)
    ? lr.rows.map((r: any) =>
        Array.isArray(r) ? r.map((c: any) => String(c ?? '').trim()) : []
      )
    : [];

  const grid: string[][] = [[rawReportName]];
  if (rawManifestName && rawManifestName !== 'Summary Report (Direct)') {
    grid.push(['Manifest Name', rawManifestName]);
  }
  if (lr.end_date && lr.end_date !== lr.begin_date) {
    grid.push(['Begin Date', String(lr.begin_date || '')]);
    grid.push(['End Date', String(lr.end_date || '')]);
  } else if (lr.begin_date) {
    grid.push(['Date', String(lr.begin_date || '')]);
  }
  if (headersArr.length > 0) {
    grid.push(headersArr);
    for (const r of rowsArr) grid.push(r);
  }
  return grid;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();

    // A. Visual Cube Studio: Browse already-saved Live Scans / V2 Store Grids (works offline!)
    const mode = (req.nextUrl.searchParams.get('mode') || '').trim().toLowerCase();
    if (mode === 'studio_samples') {
      const siteIdFilter = (req.nextUrl.searchParams.get('siteId') || 'ALL').trim();
      const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

      const [{ data: sites }, { data: liveRows }, { data: dailyRows }, { data: summaryRows }] =
        await Promise.all([
          supabase.from('gdt_sites').select('id, site_name'),
          supabase
            .from('gdt_live_results')
            .select(
              'id, site_id, report_name, manifest_name, begin_date, end_date, headers, rows, total_rows, updated_at, created_at'
            )
            .order('updated_at', { ascending: false })
            .limit(120),
          supabase
            .from('gdt_v2_daily_store')
            .select(
              'id, portal_site_id, report_name, manifest_name, report_date, raw_grid, updated_at'
            )
            .not('raw_grid', 'is', null)
            .order('updated_at', { ascending: false })
            .limit(120),
          supabase
            .from('gdt_v2_summary_store')
            .select(
              'id, portal_site_id, report_name, manifest_name, period_from, period_to, raw_tables, updated_at'
            )
            .not('raw_tables', 'is', null)
            .order('updated_at', { ascending: false })
            .limit(80),
        ]);

      const siteNameMap = new Map<string, string>();
      for (const s of sites || []) siteNameMap.set(String(s.id), s.site_name);

      const samples: any[] = [];

      for (const lr of liveRows || []) {
        const hdrs = Array.isArray(lr.headers) ? lr.headers : [];
        if (hdrs.length === 0) continue;
        if (siteIdFilter !== 'ALL' && String(lr.site_id || '') !== siteIdFilter) continue;
        samples.push({
          id: `live::${lr.id}`,
          source: 'LIVE_SCAN',
          site_id: lr.site_id || null,
          site_name: lr.site_id ? siteNameMap.get(String(lr.site_id)) || 'GDT Portal' : 'GDT Portal',
          report_name: lr.report_name || 'GDT Live Report',
          manifest_name: lr.manifest_name || 'Summary Report (Direct)',
          date_label:
            lr.end_date && lr.end_date !== lr.begin_date
              ? `${lr.begin_date} → ${lr.end_date}`
              : lr.begin_date || '-',
          headers_preview: hdrs.slice(0, 8),
          row_count: Array.isArray(lr.rows) ? lr.rows.length : 0,
          updated_at: lr.updated_at || lr.created_at,
          grid: buildGridFromLiveResultRow(lr),
        });
      }

      for (const dr of dailyRows || []) {
        const rg = dr.raw_grid;
        if (!rg || !Array.isArray(rg.headers) || rg.headers.length === 0) continue;
        if (siteIdFilter !== 'ALL' && String(dr.portal_site_id || '') !== siteIdFilter) continue;

        const grid: string[][] = [
          [String(dr.report_name || 'Daily Report')],
          ['Manifest Name', String(dr.manifest_name || '')],
          ['Date', String(dr.report_date || '')],
          rg.headers.map((h: any) => String(h ?? '')),
          ...(Array.isArray(rg.rows)
            ? rg.rows.map((r: any) => (Array.isArray(r) ? r.map((c: any) => String(c ?? '')) : []))
            : []),
        ];
        if (Array.isArray(rg.totalRow) && rg.totalRow.length > 0) {
          grid.push(rg.totalRow.map((c: any) => String(c ?? '')));
        }

        samples.push({
          id: `daily::${dr.id}`,
          source: 'DAILY_STORE',
          site_id: dr.portal_site_id || null,
          site_name: dr.portal_site_id
            ? siteNameMap.get(String(dr.portal_site_id)) || 'GDT V2'
            : 'GDT V2',
          report_name: dr.report_name || 'Daily Report',
          manifest_name: dr.manifest_name || '',
          date_label: dr.report_date || '-',
          headers_preview: rg.headers.slice(0, 8),
          row_count: Array.isArray(rg.rows) ? rg.rows.length : 0,
          updated_at: dr.updated_at,
          grid,
        });
      }

      for (const sr of summaryRows || []) {
        const tables = Array.isArray(sr.raw_tables) ? sr.raw_tables : [];
        const mainT = tables.find((t: any) => Array.isArray(t?.headers) && t.headers.length > 0);
        if (!mainT) continue;
        if (siteIdFilter !== 'ALL' && String(sr.portal_site_id || '') !== siteIdFilter) continue;

        const grid: string[][] = [
          [String(sr.report_name || 'Summary Report')],
          ['Manifest Name', String(sr.manifest_name || '')],
          ['Begin Date', String(sr.period_from || '')],
          ['End Date', String(sr.period_to || '')],
          mainT.headers.map((h: any) => String(h ?? '')),
          ...(Array.isArray(mainT.rows)
            ? mainT.rows.map((r: any) =>
                Array.isArray(r) ? r.map((c: any) => String(c ?? '')) : []
              )
            : []),
        ];
        if (Array.isArray(mainT.totalRow) && mainT.totalRow.length > 0) {
          grid.push(mainT.totalRow.map((c: any) => String(c ?? '')));
        }

        samples.push({
          id: `summary::${sr.id}`,
          source: 'SUMMARY_STORE',
          site_id: sr.portal_site_id || null,
          site_name: sr.portal_site_id
            ? siteNameMap.get(String(sr.portal_site_id)) || 'GDT V2'
            : 'GDT V2',
          report_name: sr.report_name || 'Summary Report',
          manifest_name: sr.manifest_name || '',
          date_label: `${sr.period_from || '-'} → ${sr.period_to || '-'}`,
          headers_preview: mainT.headers.slice(0, 8),
          row_count: Array.isArray(mainT.rows) ? mainT.rows.length : 0,
          updated_at: sr.updated_at,
          grid,
        });
      }

      let filtered = samples;
      if (search) {
        filtered = samples.filter(
          (s) =>
            String(s.manifest_name || '').toLowerCase().includes(search) ||
            String(s.report_name || '').toLowerCase().includes(search) ||
            String(s.site_name || '').toLowerCase().includes(search) ||
            String(s.date_label || '').toLowerCase().includes(search)
        );
      }

      filtered.sort((a, b) =>
        String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
      );

      return NextResponse.json(
        { ok: true, samples: filtered.slice(0, 120) },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // B. Visual Cube Studio: Poll a live Quick-View Sample Job and return its parsed grid
    const sampleJobId = (req.nextUrl.searchParams.get('sampleJobId') || '').trim();
    if (sampleJobId) {
      const { data: job, error: jErr } = await supabase
        .from('gdt_jobs')
        .select('id, site_id, job_type, status, claimed_by_worker, logs, error_message, updated_at')
        .eq('id', sampleJobId)
        .maybeSingle();

      if (jErr || !job) {
        return NextResponse.json({ error: 'Sample worker job not found.' }, { status: 404 });
      }

      let sampleResult: any = null;
      if (job.status === 'done') {
        const { data: liveRows } = await supabase
          .from('gdt_live_results')
          .select('*')
          .eq('job_id', sampleJobId)
          .order('created_at', { ascending: false })
          .limit(5);

        const chosen = (liveRows || []).find(
          (r: any) => Array.isArray(r.headers) && r.headers.length > 0
        );
        if (chosen) {
          sampleResult = {
            report_name: chosen.report_name,
            manifest_name: chosen.manifest_name,
            begin_date: chosen.begin_date,
            end_date: chosen.end_date,
            grid: buildGridFromLiveResultRow(chosen),
          };
        }
      }

      return NextResponse.json(
        { ok: true, job, sample_result: sampleResult },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // C. Poll Multiple Active Jobs
    const jobIdsParam = (req.nextUrl.searchParams.get('jobIds') || '').trim();
    if (jobIdsParam) {
      const ids = jobIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        return NextResponse.json({ ok: true, jobs: [] });
      }
      const { data: jobs, error } = await supabase
        .from('gdt_jobs')
        .select('id, site_id, job_type, status, claimed_by_worker, logs, error_message, updated_at')
        .in('id', ids);
      if (error) throw error;
      return NextResponse.json(
        { ok: true, jobs: jobs || [] },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // D. Poll Single Job
    const jobId = (req.nextUrl.searchParams.get('jobId') || '').trim();
    if (!jobId) {
      return NextResponse.json({ error: 'Job ID is required.' }, { status: 400 });
    }

    const { data: job, error } = await supabase
      .from('gdt_jobs')
      .select('id, site_id, job_type, status, claimed_by_worker, logs, error_message, updated_at')
      .eq('id', jobId)
      .maybeSingle();

    if (error || !job) {
      return NextResponse.json({ error: 'Worker job not found.' }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, job },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to check job status.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { action, payload } = body || {};
    const supabase = getGdtAdminSupabase();
    const nowIso = new Date().toISOString();
    const actorLabel = auth.userEmail || auth.userName || 'System';

    // 1. QUEUE LIVE WORKER EXTRACTION JOB(S)
    if (action === 'trigger_extract') {
      const beginDate = String(payload?.begin_date || '').trim() || getTodayGmt6();
      const endDate = payload?.end_date ? String(payload.end_date).trim() : null;
      const targetWorkerId =
        payload?.target_worker_id && payload.target_worker_id !== 'AUTO'
          ? String(payload.target_worker_id).trim()
          : null;
      const recordStatus: RecordStatusV2 =
        String(payload?.record_status || 'TEST').toUpperCase() === 'FINAL' ? 'FINAL' : 'TEST';

      let rawBatches: { site_id: string; items: any[] }[] = [];

      if (Array.isArray(payload?.site_batches) && payload.site_batches.length > 0) {
        rawBatches = payload.site_batches
          .map((b: any) => ({
            site_id: String(b?.site_id || '').trim(),
            items: Array.isArray(b?.items) ? b.items : [],
          }))
          .filter((b: any) => b.site_id && b.items.length > 0);
      } else {
        const siteId = String(payload?.site_id || '').trim();
        const items: any[] = Array.isArray(payload?.items) ? payload.items : [];
        if (siteId && items.length > 0) {
          rawBatches = [{ site_id: siteId, items }];
        }
      }

      if (rawBatches.length === 0) {
        return NextResponse.json(
          { error: 'Please select a portal and at least one report/manifest item to extract.' },
          { status: 400 }
        );
      }

      const { data: sitesRows } = await supabase
        .from('gdt_sites')
        .select('id, site_name, sort_order')
        .order('sort_order', { ascending: true });

      const siteMetaById = new Map<string, { site_name: string; sort_order: number }>();
      (sitesRows || []).forEach((s: any, idx: number) => {
        siteMetaById.set(String(s.id), {
          site_name: s.site_name || 'GDT Portal',
          sort_order: Number(s.sort_order) || idx + 1,
        });
      });

      rawBatches.sort(
        (a, b) =>
          (siteMetaById.get(a.site_id)?.sort_order ?? 999) -
          (siteMetaById.get(b.site_id)?.sort_order ?? 999)
      );

      const createdJobs: any[] = [];
      const baseMs = Date.now();

      for (let i = 0; i < rawBatches.length; i++) {
        const batch = rawBatches[i];
        const siteName = siteMetaById.get(batch.site_id)?.site_name || 'GDT Portal';
        const seqIso = new Date(baseMs + i * 20).toISOString();
        const stepTag =
          rawBatches.length > 1 ? ` (Portal ${i + 1}/${rawBatches.length}: ${siteName})` : '';

        const { data: createdJob, error: insErr } = await supabase
          .from('gdt_jobs')
          .insert({
            site_id: batch.site_id,
            job_type: 'fetch_reports',
            status: 'pending',
            target_worker_id: targetWorkerId,
            payload: {
              items: batch.items,
              begin_date: beginDate,
              end_date: endDate,
              download_pdf: Boolean(payload?.download_pdf),
              download_word: Boolean(payload?.download_word),
              download_excel: Boolean(payload?.download_excel),
              include_status_hint: payload?.include_status_hint !== false,
              show_browser: Boolean(payload?.show_browser),
              quick_view: false,
              gdt_v2_record_status: recordStatus,
            },
            logs: [
              {
                time: new Date().toLocaleTimeString('en-GB', {
                  timeZone: 'Asia/Dhaka',
                  hour12: false,
                }),
                message: `[GDT V2 - ${recordStatus}]${stepTag} Queued ${batch.items.length} report item(s) for extraction...`,
              },
            ],
            created_at: seqIso,
            updated_at: seqIso,
          })
          .select('id, site_id, status, logs')
          .single();

        if (insErr || !createdJob) {
          throw insErr || new Error(`Failed to queue worker job for ${siteName}.`);
        }

        createdJobs.push({
          ...createdJob,
          site_name: siteName,
          item_count: batch.items.length,
        });
      }

      const totalItems = rawBatches.reduce((sum, b) => sum + b.items.length, 0);

      return NextResponse.json({
        ok: true,
        job: createdJobs[0],
        jobs: createdJobs,
        record_status: recordStatus,
        message:
          createdJobs.length > 1
            ? `Queued ${totalItems} report(s) sequentially across ${createdJobs.length} portals (${createdJobs
                .map((j) => j.site_name)
                .join(' → ')}) in ${recordStatus} mode.`
            : `Queued ${totalItems} report(s) in ${recordStatus} mode.`,
      });
    }

    // 1A. VISUAL CUBE STUDIO: TRIGGER 1-OFF QUICK-VIEW LIVE SAMPLE FETCH
    if (action === 'trigger_studio_sample') {
      const siteId = String(payload?.site_id || '').trim();
      const reportName = String(payload?.report_name || '').trim();
      const manifestName = String(payload?.manifest_name || 'Summary Report (Direct)').trim();
      const beginDate = String(payload?.begin_date || '').trim() || getTodayGmt6();
      const endDate = payload?.end_date ? String(payload.end_date).trim() : null;
      const isSummary = Boolean(payload?.is_summary) || manifestName === 'Summary Report (Direct)';
      const targetWorkerId =
        payload?.target_worker_id && payload.target_worker_id !== 'AUTO'
          ? String(payload.target_worker_id).trim()
          : null;

      if (!siteId || !reportName) {
        return NextResponse.json(
          { error: 'Portal and GDT Report Template are required to fetch a live sample.' },
          { status: 400 }
        );
      }

      const { data: createdJob, error: insErr } = await supabase
        .from('gdt_jobs')
        .insert({
          site_id: siteId,
          job_type: 'fetch_reports',
          status: 'pending',
          target_worker_id: targetWorkerId,
          payload: {
            items: [
              {
                report_name: reportName,
                manifest_name: manifestName,
                date_mode: endDate && endDate !== beginDate ? 'range' : 'single',
                read_mode: 'html',
                is_summary: isSummary,
              },
            ],
            begin_date: beginDate,
            end_date: endDate,
            download_pdf: false,
            download_word: false,
            download_excel: false,
            include_status_hint: false,
            show_browser: Boolean(payload?.show_browser),
            quick_view: true,
          },
          logs: [
            {
              time: new Date().toLocaleTimeString('en-GB', {
                timeZone: 'Asia/Dhaka',
                hour12: false,
              }),
              message: `[Visual Cube Studio] Queued live sample fetch: ${reportName} → ${manifestName}...`,
            },
          ],
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('id, site_id, status, logs')
        .single();

      if (insErr || !createdJob) {
        throw insErr || new Error('Failed to queue Studio live sample fetch.');
      }

      return NextResponse.json({
        ok: true,
        job: createdJob,
        message: 'Queued live sample fetch on office PC.',
      });
    }

    // 1B. LIVE REFRESH FOR INDIVIDUAL / SELECTED / ALL SAVED DAILY RECORDS (WITH PDF / EXCEL / WORD RE-DOWNLOAD)
    if (action === 'refresh_daily_records') {
      const dailyIds: string[] = Array.isArray(payload?.daily_ids)
        ? payload.daily_ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      const targetWorkerId =
        payload?.target_worker_id && payload.target_worker_id !== 'AUTO'
          ? String(payload.target_worker_id).trim()
          : null;
      const showBrowser = Boolean(payload?.show_browser);
      const downloadPdf = Boolean(payload?.download_pdf);
      const downloadWord = Boolean(payload?.download_word);
      const downloadExcel = Boolean(payload?.download_excel);
      const includeStatusHint = payload?.include_status_hint !== false;

      if (dailyIds.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one daily record to refresh.' },
          { status: 400 }
        );
      }

      const [
        { data: dailyRows, error: dErr },
        { data: allManifests },
        { data: catalogReports },
        { data: manifestTypes },
        { data: sites },
      ] = await Promise.all([
        supabase.from('gdt_v2_daily_store').select('*').in('id', dailyIds),
        supabase
          .from('manifests')
          .select(
            'id, title, portal_site_id, portal_manifest_name, camp_id, manifest_type, source_daily_report_name'
          )
          .is('deleted_at', null)
          .limit(1500),
        supabase
          .from('gdt_report_catalog')
          .select('id, site_id, report_name, date_mode, read_mode'),
        supabase.from('manifest_types').select('name, default_source_daily_report'),
        supabase
          .from('gdt_sites')
          .select('id, site_name, sort_order')
          .order('sort_order', { ascending: true }),
      ]);

      if (dErr) throw dErr;

      const manifestRefs = (allManifests || []) as any[];
      const siteNameById: Record<string, string> = {};
      const siteSortById: Record<string, number> = {};
      (sites || []).forEach((s: any, idx: number) => {
        siteNameById[String(s.id)] = s.site_name;
        siteSortById[String(s.id)] = Number(s.sort_order) || idx + 1;
      });

      const typeDefaultRepByLower: Record<string, string> = {};
      for (const mt of manifestTypes || []) {
        if (mt.name && mt.default_source_daily_report) {
          typeDefaultRepByLower[String(mt.name).trim().toLowerCase()] =
            String(mt.default_source_daily_report).trim();
        }
      }

      const catalogBySite: Record<string, any[]> = {};
      for (const cr of catalogReports || []) {
        const sid = String(cr.site_id);
        if (!catalogBySite[sid]) catalogBySite[sid] = [];
        catalogBySite[sid].push(cr);
      }

      const batchMap: Record<
        string,
        {
          site_id: string;
          report_date: string;
          record_status: RecordStatusV2;
          items: any[];
          seenKeys: Set<string>;
        }
      > = {};
      const skippedWarnings: string[] = [];

      for (const row of dailyRows || []) {
        const matchedMan =
          manifestRefs.find((m) => m.id === row.manifest_id) ||
          matchMasterManifest(row.manifest_name, manifestRefs);

        const siteId = String(row.portal_site_id || matchedMan?.portal_site_id || '').trim();
        if (!siteId) {
          skippedWarnings.push(
            `${row.manifest_name} (${row.report_date}): Not linked to a GDT Portal in DP Manifest Maker.`
          );
          continue;
        }

        const siteCatalog = catalogBySite[siteId] || [];
        const cleanRowRep = String(row.report_name || '')
          .replace(/\s*\(Synced\)\s*$/i, '')
          .trim();

        const exactCatalogMatch = siteCatalog.find(
          (c) => String(c.report_name || '').trim().toLowerCase() === cleanRowRep.toLowerCase()
        );

        let resolvedReportName = exactCatalogMatch?.report_name || '';
        if (!resolvedReportName && matchedMan?.source_daily_report_name) {
          resolvedReportName = matchedMan.source_daily_report_name;
        }
        if (!resolvedReportName && matchedMan?.manifest_type) {
          const tRep =
            typeDefaultRepByLower[String(matchedMan.manifest_type).trim().toLowerCase()];
          if (tRep) resolvedReportName = tRep;
        }
        if (!resolvedReportName && siteCatalog.length > 0) {
          const fallbackDaily = siteCatalog.find((c) =>
            String(c.report_name || '').toLowerCase().includes('daily')
          );
          resolvedReportName = fallbackDaily?.report_name || siteCatalog[0].report_name;
        }

        if (!resolvedReportName) {
          skippedWarnings.push(
            `${row.manifest_name} (${row.report_date}): No GDT Report Template linked.`
          );
          continue;
        }

        const repObj = siteCatalog.find(
          (c) =>
            String(c.report_name || '').trim().toLowerCase() ===
            resolvedReportName.trim().toLowerCase()
        );
        const portalManifestName = String(
          matchedMan?.portal_manifest_name || row.manifest_name || ''
        ).trim();
        const repDate = String(row.report_date || getTodayGmt6()).split('T')[0];
        const recStatus: RecordStatusV2 = row.record_status === 'FINAL' ? 'FINAL' : 'TEST';

        const batchKey = `${siteId}__${repDate}__${recStatus}`;
        if (!batchMap[batchKey]) {
          batchMap[batchKey] = {
            site_id: siteId,
            report_date: repDate,
            record_status: recStatus,
            items: [],
            seenKeys: new Set<string>(),
          };
        }

        const itemDedup = `${resolvedReportName.toLowerCase()}::${portalManifestName.toLowerCase()}`;
        if (batchMap[batchKey].seenKeys.has(itemDedup)) continue;
        batchMap[batchKey].seenKeys.add(itemDedup);

        batchMap[batchKey].items.push({
          report_id: repObj?.id,
          report_name: resolvedReportName,
          manifest_name: portalManifestName,
          camp_id: row.camp_id || matchedMan?.camp_id || null,
          date_mode: repObj?.date_mode || 'single',
          read_mode: repObj?.read_mode || 'html',
          is_summary: false,
        });
      }

      const batches = Object.values(batchMap).sort(
        (a, b) => (siteSortById[a.site_id] ?? 999) - (siteSortById[b.site_id] ?? 999)
      );
      if (batches.length === 0) {
        return NextResponse.json(
          {
            error:
              skippedWarnings[0] ||
              'None of the selected records are linked to a GDT Portal for live refresh.',
          },
          { status: 400 }
        );
      }

      const saveFormats: string[] = [];
      if (downloadExcel) saveFormats.push('Excel');
      if (downloadPdf) saveFormats.push('PDF');
      if (downloadWord) saveFormats.push('Word');
      const saveTag =
        saveFormats.length > 0 ? ` + Save ${saveFormats.join('/')} (Overwrite)` : '';

      const createdJobs: any[] = [];
      for (let idx = 0; idx < batches.length; idx++) {
        const b = batches[idx];
        const seqIso = new Date(Date.now() + idx * 20).toISOString();
        const { data: job, error: jErr } = await supabase
          .from('gdt_jobs')
          .insert({
            site_id: b.site_id,
            job_type: 'fetch_reports',
            status: 'pending',
            target_worker_id: targetWorkerId,
            payload: {
              items: b.items,
              begin_date: b.report_date,
              end_date: null,
              download_pdf: downloadPdf,
              download_word: downloadWord,
              download_excel: downloadExcel,
              include_status_hint: includeStatusHint,
              show_browser: showBrowser,
              quick_view: false,
              gdt_v2_record_status: b.record_status,
            },
            logs: [
              {
                time: new Date().toLocaleTimeString('en-GB', {
                  timeZone: 'Asia/Dhaka',
                  hour12: false,
                }),
                message: `[GDT V2 Refresh - ${b.record_status}${saveTag}] Queued ${b.items.length} manifest(s) for ${b.report_date}...`,
              },
            ],
            created_at: seqIso,
            updated_at: seqIso,
          })
          .select('id, site_id, status, logs')
          .single();

        if (jErr || !job) throw jErr || new Error('Failed to create refresh job.');

        createdJobs.push({
          id: job.id,
          site_id: b.site_id,
          site_name: siteNameById[b.site_id] || 'GDT Portal',
          report_date: b.report_date,
          record_status: b.record_status,
          item_count: b.items.length,
          status: job.status,
          logs: job.logs || [],
        });
      }

      return NextResponse.json({
        ok: true,
        jobs: createdJobs,
        skipped_warnings: skippedWarnings,
        message: `Queued live refresh across ${createdJobs.length} batch job(s)${saveTag}.`,
      });
    }

    // 2. INGEST COMPLETED WORKER RESULTS -> GDT V2 STORES + MASTER MANIFEST PROGRESS SYNC
    if (action === 'ingest_job') {
      const jobId = String(payload?.job_id || '').trim();
      const recordStatus: RecordStatusV2 =
        String(payload?.record_status || 'TEST').toUpperCase() === 'FINAL' ? 'FINAL' : 'TEST';
      const forcedScopeRaw = String(payload?.forced_scope || 'AUTO').toUpperCase();
      const forcedScope: StrategyScope | undefined =
        forcedScopeRaw === 'DAILY' || forcedScopeRaw === 'SUMMARY'
          ? (forcedScopeRaw as StrategyScope)
          : undefined;

      if (!jobId) {
        return NextResponse.json({ error: 'Job ID is required.' }, { status: 400 });
      }

      const [{ data: liveRows, error: liveErr }, ctx] = await Promise.all([
        supabase
          .from('gdt_live_results')
          .select('*')
          .eq('job_id', jobId)
          .order('created_at', { ascending: true }),
        loadEngineContext(supabase),
      ]);

      if (liveErr) throw liveErr;

      const rows = liveRows || [];
      const manifestById: Record<string, MasterManifestRef> = {};
      for (const m of ctx.manifests) manifestById[m.id] = m;

      let savedDailyCount = 0;
      let savedSummaryCount = 0;
      const highlights: string[] = [];
      const warnings: string[] = [];

      for (const lr of rows) {
        const rawReportName = String(lr.report_name || 'GDT Live Report').trim();
        const rawManifestName = String(lr.manifest_name || 'Summary Report (Direct)').trim();
        const normalizedBStat = buildNormalizedBeneficiaryStatus(
          lr.beneficiary_status,
          lr.status_summary
        );

        const isBeneficiaryOnly =
          rawReportName.toLowerCase().includes('beneficiary') &&
          (!Array.isArray(lr.headers) || lr.headers.length === 0);

        if (isBeneficiaryOnly) {
          const matchedMan = matchMasterManifest(rawManifestName, ctx.manifests);
          const repDate = String(lr.begin_date || getTodayGmt6()).split('T')[0];
          const delCount = Number(normalizedBStat?.delivered || 0);
          const verCount = Number(normalizedBStat?.verified || 0);

          const { data: existingBen } = await supabase
            .from('gdt_v2_daily_store')
            .select('id')
            .eq('manifest_name', rawManifestName)
            .eq('report_date', repDate)
            .eq('report_category', 'details_beneficiary')
            .eq('record_status', recordStatus)
            .limit(1)
            .maybeSingle();

          const benPayload = {
            record_status: recordStatus,
            source_type: 'LIVE_SCAN',
            report_category: 'details_beneficiary',
            portal_site_id: lr.site_id || matchedMan?.portal_site_id || null,
            manifest_id: matchedMan?.id || null,
            manifest_name: rawManifestName,
            manifest_created_date: extractManifestCreationDate(rawManifestName),
            distribution_point_id: matchedMan?.distribution_point_id || null,
            camp_id: lr.camp_id || matchedMan?.camp_id || null,
            strategy_id: null,
            report_name: rawReportName,
            report_date: repDate,
            total_hh: delCount,
            total_qty: delCount,
            unmapped_count: 0,
            total_check_status: 'not_checked',
            total_check_notes: 'Distribution progress status summary',
            item_lines: [],
            beneficiary_status: normalizedBStat,
            raw_grid: null,
            finalized_at: recordStatus === 'FINAL' ? nowIso : null,
            finalized_by: recordStatus === 'FINAL' ? actorLabel : null,
            created_by: actorLabel,
            updated_at: nowIso,
          };

          if (existingBen?.id) {
            await supabase.from('gdt_v2_daily_store').update(benPayload).eq('id', existingBen.id);
          } else {
            await supabase.from('gdt_v2_daily_store').insert(benPayload);
          }

          await syncProgressToMasterManifest(
            supabase,
            matchedMan?.id,
            lr.beneficiary_status,
            lr.status_summary,
            nowIso
          );

          savedDailyCount++;
          if (verCount > 0) {
            warnings.push(
              `[Verified Alert] ${rawManifestName}: ${verCount} HH Verified but NOT Delivered!`
            );
          }
          highlights.push(
            `[Progress ${recordStatus}] ${rawManifestName} (Delivered: ${delCount}, Pending: ${
              normalizedBStat?.pending_delivery || 0
            }${verCount > 0 ? `, Verified Alert: ${verCount}` : ''})`
          );
          continue;
        }

        const grid = buildGridFromLiveResultRow(lr);
        const sheet = parseRawGridToSheetResult(grid, 'Live Scan', rawManifestName);
        const matchedTopManifest = matchMasterManifest(sheet.manifestName, ctx.manifests);
        const strategy = detectBestStrategy(sheet, ctx.strategies, forcedScope, matchedTopManifest);
        const execOut = executeStrategyOnSheet({
          sheet,
          strategy,
          routes: ctx.routes,
          manifests: ctx.manifests,
          products: ctx.products,
        });

        await syncProgressToMasterManifest(
          supabase,
          execOut.manifestId || matchedTopManifest?.id,
          lr.beneficiary_status,
          lr.status_summary,
          nowIso
        );

        const isRangeSummary =
          forcedScope === 'SUMMARY' ||
          execOut.scope === 'SUMMARY' ||
          Boolean(lr.end_date && lr.end_date !== lr.begin_date) ||
          execOut.manifestBreakdown.length > 0;

        if (execOut.unmappedColumns.length > 0) {
          warnings.push(
            `${rawManifestName}: ${execOut.unmappedColumns.length} unmapped column(s) (${execOut.unmappedColumns.join(', ')})`
          );
        }
        if (execOut.totalCheckStatus === 'mismatch') {
          warnings.push(`${rawManifestName}: ${execOut.totalCheckNotes}`);
        }
        const verCount = Number(normalizedBStat?.verified || 0);
        if (verCount > 0) {
          warnings.push(
            `[Verified Alert] ${rawManifestName}: ${verCount} HH Verified but NOT Delivered!`
          );
        }

        if (isRangeSummary) {
          const topMan = execOut.manifestId ? manifestById[execOut.manifestId] : null;
          const periodFrom = execOut.periodFrom || String(lr.begin_date || getTodayGmt6());
          const periodTo = execOut.periodTo || String(lr.end_date || periodFrom);

          const { data: existingSum } = await supabase
            .from('gdt_v2_summary_store')
            .select('id')
            .eq('manifest_name', execOut.manifestName)
            .eq('period_from', periodFrom)
            .eq('period_to', periodTo)
            .eq('record_status', recordStatus)
            .limit(1)
            .maybeSingle();

          const sumPayload = {
            record_status: recordStatus,
            source_type: 'LIVE_SCAN',
            report_category:
              strategy?.report_category === 'direct_summary'
                ? 'direct_summary'
                : 'summary_reporting',
            portal_site_id: lr.site_id || topMan?.portal_site_id || null,
            manifest_id: topMan?.id || null,
            manifest_name: execOut.manifestName,
            manifest_created_date: execOut.manifestCreatedDate,
            distribution_point_id: topMan?.distribution_point_id || null,
            camp_id: lr.camp_id || topMan?.camp_id || null,
            strategy_id: strategy?.id || null,
            report_name: rawReportName,
            sheet_name: 'Live Scan',
            period_from: periodFrom,
            period_to: periodTo,
            total_hh: execOut.totalHh,
            total_qty: execOut.totalQty,
            daily_days_count: execOut.dailyRecords.length,
            unmapped_count: execOut.unmappedColumns.length,
            total_check_status: execOut.totalCheckStatus,
            planned_summary: execOut.plannedSummary,
            daily_breakdown: execOut.dailyRecords,
            manifest_breakdown: execOut.manifestBreakdown,
            raw_tables: sheet.allTables,
            source_file_name: null,
            finalized_at: recordStatus === 'FINAL' ? nowIso : null,
            finalized_by: recordStatus === 'FINAL' ? actorLabel : null,
            created_by: actorLabel,
            updated_at: nowIso,
          };

          if (existingSum?.id) {
            await supabase
              .from('gdt_v2_summary_store')
              .update(sumPayload)
              .eq('id', existingSum.id);
          } else {
            await supabase.from('gdt_v2_summary_store').insert(sumPayload);
          }

          savedSummaryCount++;
          highlights.push(
            `[Summary ${recordStatus}] ${execOut.manifestName} (${periodFrom} → ${periodTo}, ${execOut.totalQty.toLocaleString()} units)`
          );
        } else {
          const dayRecords =
            execOut.dailyRecords.length > 0
              ? execOut.dailyRecords
              : [
                  {
                    report_date: String(lr.begin_date || getTodayGmt6()).split('T')[0],
                    manifest_name: execOut.manifestName,
                    manifest_id: execOut.manifestId,
                    manifest_created_date: execOut.manifestCreatedDate,
                    total_hh: 0,
                    total_qty: 0,
                    unmapped_count: 0,
                    items: [],
                  },
                ];

          for (const rec of dayRecords) {
            const matchedMan = rec.manifest_id
              ? manifestById[rec.manifest_id]
              : matchMasterManifest(rec.manifest_name, ctx.manifests);
            const reportDate =
              rec.report_date || String(lr.begin_date || getTodayGmt6()).split('T')[0];

            const { data: existingDaily } = await supabase
              .from('gdt_v2_daily_store')
              .select('id')
              .eq('manifest_name', rec.manifest_name)
              .eq('report_date', reportDate)
              .eq('record_status', recordStatus)
              .limit(1)
              .maybeSingle();

            const dailyPayload = {
              record_status: recordStatus,
              source_type: 'LIVE_SCAN',
              report_category: strategy?.report_category || 'daily_reporting',
              portal_site_id: lr.site_id || matchedMan?.portal_site_id || null,
              manifest_id: matchedMan?.id || null,
              manifest_name: rec.manifest_name,
              manifest_created_date: rec.manifest_created_date,
              distribution_point_id: matchedMan?.distribution_point_id || null,
              camp_id: lr.camp_id || matchedMan?.camp_id || null,
              strategy_id: strategy?.id || null,
              report_name: rawReportName,
              report_date: reportDate,
              total_hh: rec.total_hh,
              total_qty: rec.total_qty,
              unmapped_count: rec.unmapped_count,
              total_check_status: execOut.totalCheckStatus,
              total_check_notes: execOut.totalCheckNotes,
              item_lines: rec.items,
              beneficiary_status: normalizedBStat,
              raw_grid: sheet.mainTable || null,
              finalized_at: recordStatus === 'FINAL' ? nowIso : null,
              finalized_by: recordStatus === 'FINAL' ? actorLabel : null,
              created_by: actorLabel,
              updated_at: nowIso,
            };

            if (existingDaily?.id) {
              await supabase
                .from('gdt_v2_daily_store')
                .update(dailyPayload)
                .eq('id', existingDaily.id);
            } else {
              await supabase.from('gdt_v2_daily_store').insert(dailyPayload);
            }

            savedDailyCount++;
          }

          highlights.push(
            `[Daily ${recordStatus}] ${execOut.manifestName} (${execOut.totalHh} HH, ${execOut.totalQty.toLocaleString()} units${
              verCount > 0 ? `, ⚠️ ${verCount} Verified Not Delivered` : ''
            })`
          );
        }
      }

      return NextResponse.json({
        ok: true,
        raw_results_count: rows.length,
        saved_daily_count: savedDailyCount,
        saved_summary_count: savedSummaryCount,
        highlights,
        warnings,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Live extract operation failed.' },
      { status: 500 }
    );
  }
}