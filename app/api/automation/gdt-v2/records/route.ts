import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { getTodayGmt6, resolveWarehouseAuth } from '@/lib/warehouseServer';
import {
  extractManifestCreationDate,
  matchMasterManifest,
  normalizeColumnKey,
} from '@/lib/gdtV2/engine';
import { MasterManifestRef, RecordStatusV2 } from '@/lib/gdtV2/types';

export const maxDuration = 60;

function getYesterdayGmt6(todayStr: string): string {
  const [y, m, d] = todayStr.split('-').map(Number);
  if (!y || !m || !d) return todayStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function getMonthMeta(ym: string): { label: string; start: string; end: string } {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) {
    return { label: ym || 'Unknown', start: '', end: '' };
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return {
    label,
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function formatDayShortLabel(iso: string): string {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

async function archiveRowsBeforeDelete(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  store: 'daily' | 'summary',
  rows: any[],
  actorLabel: string,
  nowIso: string
) {
  if (!Array.isArray(rows) || rows.length === 0) return;

  const archivePayload = rows.map((row) => ({
    store_type: store,
    original_id: row.id,
    manifest_name: String(row.manifest_name || 'Unknown Manifest'),
    report_date: store === 'daily' ? row.report_date || null : null,
    period_from: store === 'summary' ? row.period_from || null : null,
    period_to: store === 'summary' ? row.period_to || null : null,
    record_status: row.record_status === 'FINAL' ? 'FINAL' : 'TEST',
    total_hh: Math.round(Number(row.total_hh) || 0),
    total_qty: Math.round(Number(row.total_qty) || 0),
    record_snapshot: row,
    deleted_by: actorLabel,
    deleted_at: nowIso,
  }));

  const { error } = await supabase.from('gdt_v2_deleted_archive').insert(archivePayload);
  if (error) {
    throw new Error(
      `Archive failed before delete (aborted safely so no data was lost): ${error.message}`
    );
  }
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
    const mode = (req.nextUrl.searchParams.get('mode') || 'meta').toLowerCase();
    const todayGmt6 = getTodayGmt6();
    const yesterdayGmt6 = getYesterdayGmt6(todayGmt6);

    // 1. ULTRA-LIGHTWEIGHT FIRST LOAD
    if (mode === 'meta') {
      const [
        { data: sites },
        { data: dps },
        { data: strategies },
        { data: workers },
        { data: products },
        { count: dailyTodayCount },
        { count: dailyTotalCount },
        { count: summaryTotalCount },
        archiveCountRes,
      ] = await Promise.all([
        supabase
          .from('gdt_sites')
          .select('id, site_name, site_code, last_catalog_synced_at')
          .order('sort_order', { ascending: true }),
        supabase
          .from('distribution_points')
          .select('id, name, code')
          .order('sort_order', { ascending: true }),
        supabase
          .from('gdt_v2_strategies')
          .select('id, name, strategy_scope, report_category, is_active')
          .order('priority', { ascending: true }),
        supabase
          .from('gdt_workers')
          .select('worker_id, worker_name, status, last_heartbeat, current_job_id')
          .order('worker_name', { ascending: true }),
        supabase
          .from('products')
          .select('id, name, code, unit_type, product_type')
          .order('name', { ascending: true }),
        supabase
          .from('gdt_v2_daily_store')
          .select('id', { count: 'exact', head: true })
          .eq('report_date', todayGmt6),
        supabase.from('gdt_v2_daily_store').select('id', { count: 'exact', head: true }),
        supabase.from('gdt_v2_summary_store').select('id', { count: 'exact', head: true }),
        supabase.from('gdt_v2_deleted_archive').select('id', { count: 'exact', head: true }),
      ]);

      const nowMs = Date.now();
      const normalizedWorkers = (workers || []).map((w: any) => {
        const hb = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
        const alive = hb > 0 && nowMs - hb < 90000;
        return {
          ...w,
          status: alive ? w.status : 'offline',
        };
      });

      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          yesterday_gmt6: yesterdayGmt6,
          sites: sites || [],
          distribution_points: dps || [],
          strategies: strategies || [],
          workers: normalizedWorkers,
          products: products || [],
          counts: {
            daily_today: dailyTodayCount || 0,
            daily_total: dailyTotalCount || 0,
            summary_total: summaryTotalCount || 0,
            archive_total: archiveCountRes?.error ? 0 : archiveCountRes?.count || 0,
          },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 1B. AVAILABLE DATES INDEX GROUPED BY MONTH-YEAR (FOR ALL 3 TABS: DAILY / SUMMARY / RECONCILE)
    if (mode === 'available_dates') {
      const store = (req.nextUrl.searchParams.get('store') || 'daily').toLowerCase();

      interface BucketItem {
        key: string;
        date: string;
        from_date: string;
        to_date: string;
        month_key: string;
        label: string;
        count: number;
        final_count: number;
        test_count: number;
        total_qty: number;
        is_period: boolean;
      }

      const buckets = new Map<string, BucketItem>();
      let earliestDate: string | null = null;
      let latestDate: string | null = null;

      const trackBounds = (d1?: string | null, d2?: string | null) => {
        for (const raw of [d1, d2]) {
          const clean = String(raw || '').split('T')[0].trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) continue;
          if (!earliestDate || clean < earliestDate) earliestDate = clean;
          if (!latestDate || clean > latestDate) latestDate = clean;
        }
      };

      if (store === 'summary') {
        const { data: sumRows, error: sErr } = await supabase
          .from('gdt_v2_summary_store')
          .select('period_from, period_to, record_status, total_qty')
          .order('period_to', { ascending: false })
          .limit(3000);
        if (sErr) throw sErr;

        for (const r of sumRows || []) {
          const pf = String(r.period_from || '').split('T')[0].trim();
          const pt = String(r.period_to || pf).split('T')[0].trim();
          if (!pf && !pt) continue;
          const fromD = pf || pt;
          const toD = pt || pf;
          trackBounds(fromD, toD);

          const key = `${fromD}__${toD}`;
          const monthKey = toD.slice(0, 7);
          const cur = buckets.get(key) || {
            key,
            date: toD,
            from_date: fromD,
            to_date: toD,
            month_key: monthKey,
            label:
              fromD === toD
                ? formatDayShortLabel(fromD)
                : `${formatDayShortLabel(fromD)} → ${formatDayShortLabel(toD)}`,
            count: 0,
            final_count: 0,
            test_count: 0,
            total_qty: 0,
            is_period: fromD !== toD,
          };
          cur.count += 1;
          if (r.record_status === 'FINAL') cur.final_count += 1;
          else cur.test_count += 1;
          cur.total_qty += Number(r.total_qty) || 0;
          buckets.set(key, cur);
        }
      } else {
        // Daily Store OR 3-Way Reconciliation
        const { data: dailyRows, error: dErr } = await supabase
          .from('gdt_v2_daily_store')
          .select('report_date, record_status, total_qty')
          .order('report_date', { ascending: false })
          .limit(5000);
        if (dErr) throw dErr;

        for (const r of dailyRows || []) {
          const d = String(r.report_date || '').split('T')[0].trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
          trackBounds(d);

          const cur = buckets.get(d) || {
            key: d,
            date: d,
            from_date: d,
            to_date: d,
            month_key: d.slice(0, 7),
            label: formatDayShortLabel(d),
            count: 0,
            final_count: 0,
            test_count: 0,
            total_qty: 0,
            is_period: false,
          };
          cur.count += 1;
          if (r.record_status === 'FINAL') cur.final_count += 1;
          else cur.test_count += 1;
          cur.total_qty += Number(r.total_qty) || 0;
          buckets.set(d, cur);
        }

        // For 3-Way Reconciliation, also include submitted DP report dates if available
        if (store === 'reconcile') {
          const [{ data: sumRows }, distRes] = await Promise.all([
            supabase
              .from('gdt_v2_summary_store')
              .select('period_from, period_to')
              .limit(1000),
            supabase
              .from('distribution_reports')
              .select('report_date')
              .order('report_date', { ascending: false })
              .limit(5000),
          ]);

          for (const sr of sumRows || []) {
            trackBounds(sr.period_from, sr.period_to);
          }

          if (!distRes.error && Array.isArray(distRes.data)) {
            for (const dr of distRes.data) {
              const d = String((dr as any).report_date || '').split('T')[0].trim();
              if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
              trackBounds(d);

              const cur = buckets.get(d) || {
                key: d,
                date: d,
                from_date: d,
                to_date: d,
                month_key: d.slice(0, 7),
                label: formatDayShortLabel(d),
                count: 0,
                final_count: 0,
                test_count: 0,
                total_qty: 0,
                is_period: false,
              };
              cur.count += 1;
              buckets.set(d, cur);
            }
          }
        }
      }

      const monthsMap = new Map<
        string,
        {
          month_key: string;
          month_label: string;
          month_start: string;
          month_end: string;
          days_count: number;
          total_records: number;
          items: BucketItem[];
        }
      >();

      const allItems = Array.from(buckets.values()).sort((a, b) =>
        b.date.localeCompare(a.date)
      );

      for (const item of allItems) {
        const mk = item.month_key || 'Unknown';
        let grp = monthsMap.get(mk);
        if (!grp) {
          const meta = getMonthMeta(mk);
          grp = {
            month_key: mk,
            month_label: meta.label,
            month_start: meta.start,
            month_end: meta.end,
            days_count: 0,
            total_records: 0,
            items: [],
          };
          monthsMap.set(mk, grp);
        }
        grp.items.push(item);
        grp.days_count += 1;
        grp.total_records += item.count;
      }

      const months = Array.from(monthsMap.values()).sort((a, b) =>
        b.month_key.localeCompare(a.month_key)
      );

      return NextResponse.json(
        {
          ok: true,
          store,
          total_days: allItems.length,
          total_records: allItems.reduce((s, x) => s + x.count, 0),
          earliest_date: earliestDate,
          latest_date: latestDate,
          months,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 2. LAZY LOAD DAILY SAVED RECORDS
    if (mode === 'daily') {
      const fromDate = (req.nextUrl.searchParams.get('fromDate') || '').trim();
      const toDate = (req.nextUrl.searchParams.get('toDate') || '').trim();
      const status = (req.nextUrl.searchParams.get('status') || 'ALL').toUpperCase();
      const category = (req.nextUrl.searchParams.get('category') || 'ALL').toLowerCase();
      const dpId = (req.nextUrl.searchParams.get('dpId') || 'ALL').trim();
      const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

      let q = supabase
        .from('gdt_v2_daily_store')
        .select('*')
        .order('report_date', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(400);

      if (fromDate) q = q.gte('report_date', fromDate);
      if (toDate) q = q.lte('report_date', toDate);
      if (status === 'TEST' || status === 'FINAL') q = q.eq('record_status', status);
      if (category !== 'all') q = q.eq('report_category', category);
      if (dpId !== 'ALL') q = q.eq('distribution_point_id', dpId);

      const { data, error } = await q;
      if (error) throw error;

      const rawRows = data || [];
      const manifestIds = Array.from(
        new Set(rawRows.map((r: any) => r.manifest_id).filter(Boolean))
      ) as string[];

      const manifestMetaById: Record<
        string,
        {
          manifest_type: string | null;
          portal_site_id: string | null;
          distribution_point_id: string | null;
          product_ids: string[];
        }
      > = {};

      if (manifestIds.length > 0) {
        const [{ data: manRows }, { data: manItems }] = await Promise.all([
          supabase
            .from('manifests')
            .select('id, manifest_type, portal_site_id, distribution_point_id')
            .in('id', manifestIds),
          supabase
            .from('manifest_items')
            .select('manifest_id, product_id')
            .in('manifest_id', manifestIds),
        ]);

        const prodIdsByMan: Record<string, string[]> = {};
        for (const it of manItems || []) {
          const mid = String(it.manifest_id);
          if (!prodIdsByMan[mid]) prodIdsByMan[mid] = [];
          prodIdsByMan[mid].push(String(it.product_id));
        }

        for (const m of manRows || []) {
          manifestMetaById[String(m.id)] = {
            manifest_type: m.manifest_type || null,
            portal_site_id: m.portal_site_id || null,
            distribution_point_id: m.distribution_point_id || null,
            product_ids: prodIdsByMan[String(m.id)] || [],
          };
        }
      }

      let rows = rawRows.map((r: any) => {
        const meta = r.manifest_id ? manifestMetaById[String(r.manifest_id)] : null;
        return {
          ...r,
          manifest_type: meta?.manifest_type || null,
          portal_site_id: r.portal_site_id || meta?.portal_site_id || null,
          distribution_point_id: r.distribution_point_id || meta?.distribution_point_id || null,
          manifest_product_ids: meta?.product_ids || [],
        };
      });

      if (search) {
        rows = rows.filter(
          (r: any) =>
            String(r.manifest_name || '').toLowerCase().includes(search) ||
            String(r.manifest_type || '').toLowerCase().includes(search) ||
            String(r.report_name || '').toLowerCase().includes(search) ||
            String(r.source_file_name || '').toLowerCase().includes(search)
        );
      }

      return NextResponse.json(
        { ok: true, records: rows },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 3. LAZY LOAD SUMMARY / MONTHLY SAVED RECORDS
    if (mode === 'summary') {
      const fromDate = (req.nextUrl.searchParams.get('fromDate') || '').trim();
      const toDate = (req.nextUrl.searchParams.get('toDate') || '').trim();
      const status = (req.nextUrl.searchParams.get('status') || 'ALL').toUpperCase();
      const dpId = (req.nextUrl.searchParams.get('dpId') || 'ALL').trim();
      const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

      let q = supabase
        .from('gdt_v2_summary_store')
        .select('*')
        .order('period_to', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(200);

      if (fromDate) q = q.gte('period_to', fromDate);
      if (toDate) q = q.lte('period_from', toDate);
      if (status === 'TEST' || status === 'FINAL') q = q.eq('record_status', status);
      if (dpId !== 'ALL') q = q.eq('distribution_point_id', dpId);

      const { data, error } = await q;
      if (error) throw error;

      let rows = data || [];
      if (search) {
        rows = rows.filter(
          (r: any) =>
            String(r.manifest_name || '').toLowerCase().includes(search) ||
            String(r.report_name || '').toLowerCase().includes(search) ||
            String(r.source_file_name || '').toLowerCase().includes(search)
        );
      }

      return NextResponse.json(
        { ok: true, records: rows },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 4. LAZY LOAD CATALOG ITEMS FOR LIVE EXTRACT TAB (Supports ALL Portals Combined OR Single Portal)
    if (mode === 'live_catalog') {
      const siteId = (req.nextUrl.searchParams.get('siteId') || 'ALL').trim();
      const isAllSites = !siteId || siteId.toUpperCase() === 'ALL';

      let reportsQuery = supabase
        .from('gdt_report_catalog')
        .select('id, site_id, report_name, date_mode, read_mode, report_type')
        .order('report_name', { ascending: true });

      let manifestsQuery = supabase
        .from('manifests')
        .select(
          'id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, is_active, status, status_override, valid_from, valid_to, source_daily_report_name, sort_order'
        )
        .is('deleted_at', null)
        .not('portal_site_id', 'is', null)
        .order('sort_order', { ascending: true })
        .order('title', { ascending: true })
        .limit(1500);

      if (!isAllSites) {
        reportsQuery = reportsQuery.eq('site_id', siteId);
        manifestsQuery = manifestsQuery.eq('portal_site_id', siteId);
      }

      const [{ data: reports, error: rErr }, { data: masterMans, error: mErr }] = await Promise.all([
        reportsQuery,
        manifestsQuery,
      ]);

      if (rErr) throw rErr;
      if (mErr) throw mErr;

      return NextResponse.json(
        {
          ok: true,
          site_scope: isAllSites ? 'ALL' : siteId,
          reports: reports || [],
          manifests: masterMans || [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 5. LAZY LOAD DELETED ARCHIVE (NON-DESTRUCTIVE SAFETY VAULT)
    if (mode === 'archive') {
      const storeType = (req.nextUrl.searchParams.get('storeType') || 'ALL').toLowerCase();
      const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

      let q = supabase
        .from('gdt_v2_deleted_archive')
        .select(
          'id, store_type, original_id, manifest_name, report_date, period_from, period_to, record_status, total_hh, total_qty, deleted_by, deleted_at'
        )
        .order('deleted_at', { ascending: false })
        .limit(250);

      if (storeType === 'daily' || storeType === 'summary') {
        q = q.eq('store_type', storeType);
      }

      const { data, error } = await q;
      if (error) throw error;

      let rows = data || [];
      if (search) {
        rows = rows.filter(
          (r: any) =>
            String(r.manifest_name || '').toLowerCase().includes(search) ||
            String(r.deleted_by || '').toLowerCase().includes(search) ||
            String(r.report_date || '').includes(search)
        );
      }

      return NextResponse.json(
        { ok: true, records: rows },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported mode: ${mode}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load GDT V2 records.' },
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

    // 1. MARK SELECTED TEST RECORDS AS FINAL
    if (action === 'mark_final') {
      const store = String(payload?.store || 'daily').toLowerCase();
      const ids: string[] = Array.isArray(payload?.ids)
        ? payload.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (ids.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one record to finalize.' },
          { status: 400 }
        );
      }

      const table = store === 'summary' ? 'gdt_v2_summary_store' : 'gdt_v2_daily_store';
      const { error } = await supabase
        .from(table)
        .update({
          record_status: 'FINAL',
          finalized_at: nowIso,
          finalized_by: actorLabel,
          updated_at: nowIso,
        })
        .in('id', ids);

      if (error) throw error;

      return NextResponse.json({
        ok: true,
        updated_count: ids.length,
        message: `Marked ${ids.length} ${store} record(s) as FINAL.`,
      });
    }

    // 2. NON-DESTRUCTIVE ARCHIVE & DELETE SELECTED RECORDS
    if (action === 'delete_selected') {
      const store: 'daily' | 'summary' =
        String(payload?.store || 'daily').toLowerCase() === 'summary' ? 'summary' : 'daily';
      const ids: string[] = Array.isArray(payload?.ids)
        ? payload.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (ids.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one record to delete.' },
          { status: 400 }
        );
      }

      const table = store === 'summary' ? 'gdt_v2_summary_store' : 'gdt_v2_daily_store';
      const { data: rowsToArchive, error: selErr } = await supabase
        .from(table)
        .select('*')
        .in('id', ids);
      if (selErr) throw selErr;

      if (!rowsToArchive || rowsToArchive.length === 0) {
        return NextResponse.json({
          ok: true,
          deleted_count: 0,
          message: 'No matching records found to delete.',
        });
      }

      await archiveRowsBeforeDelete(supabase, store, rowsToArchive, actorLabel, nowIso);

      const { error: delErr } = await supabase.from(table).delete().in('id', ids);
      if (delErr) throw delErr;

      return NextResponse.json({
        ok: true,
        deleted_count: rowsToArchive.length,
        message: `Moved ${rowsToArchive.length} ${store} record(s) safely to Deleted Archive (restorable anytime).`,
      });
    }

    // 3. NON-DESTRUCTIVE ARCHIVE & DELETE ALL MATCHING CURRENT FILTER
    if (action === 'delete_all_filtered') {
      if (payload?.confirmed !== true) {
        return NextResponse.json(
          { error: 'Explicit user confirmation is required for Delete All.' },
          { status: 400 }
        );
      }
      const store: 'daily' | 'summary' =
        String(payload?.store || 'daily').toLowerCase() === 'summary' ? 'summary' : 'daily';
      const fromDate = String(payload?.fromDate || '').trim();
      const toDate = String(payload?.toDate || '').trim();
      const status = String(payload?.status || 'ALL').toUpperCase();
      const category = String(payload?.category || 'ALL').toLowerCase();
      const dpId = String(payload?.dpId || 'ALL').trim();

      const table = store === 'summary' ? 'gdt_v2_summary_store' : 'gdt_v2_daily_store';
      let selQ = supabase.from(table).select('*');

      if (store === 'daily') {
        if (fromDate) selQ = selQ.gte('report_date', fromDate);
        if (toDate) selQ = selQ.lte('report_date', toDate);
        if (category !== 'all') selQ = selQ.eq('report_category', category);
      } else {
        if (fromDate) selQ = selQ.gte('period_to', fromDate);
        if (toDate) selQ = selQ.lte('period_from', toDate);
      }

      if (status === 'TEST' || status === 'FINAL') selQ = selQ.eq('record_status', status);
      if (dpId !== 'ALL') selQ = selQ.eq('distribution_point_id', dpId);

      const { data: toDelete, error: selErr } = await selQ.limit(1000);
      if (selErr) throw selErr;

      if (!toDelete || toDelete.length === 0) {
        return NextResponse.json({
          ok: true,
          deleted_count: 0,
          message: 'No matching records to delete.',
        });
      }

      await archiveRowsBeforeDelete(supabase, store, toDelete, actorLabel, nowIso);

      const ids = toDelete.map((r: any) => String(r.id));
      const { error: delErr } = await supabase.from(table).delete().in('id', ids);
      if (delErr) throw delErr;

      return NextResponse.json({
        ok: true,
        deleted_count: ids.length,
        message: `Moved all ${ids.length} filtered ${store} record(s) safely to Deleted Archive (restorable anytime).`,
      });
    }

    // 3B. RESTORE ARCHIVED RECORDS BACK INTO DAILY / SUMMARY STORE
    if (action === 'restore_archived') {
      const archiveIds: string[] = Array.isArray(payload?.ids)
        ? payload.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (archiveIds.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one archived record to restore.' },
          { status: 400 }
        );
      }

      const { data: archRows, error: aErr } = await supabase
        .from('gdt_v2_deleted_archive')
        .select('*')
        .in('id', archiveIds);
      if (aErr) throw aErr;

      let restoredDaily = 0;
      let restoredSummary = 0;
      const restoredArchiveIds: string[] = [];

      for (const ar of archRows || []) {
        const snap = ar.record_snapshot;
        if (!snap || typeof snap !== 'object') continue;
        const targetTable =
          ar.store_type === 'summary' ? 'gdt_v2_summary_store' : 'gdt_v2_daily_store';

        const { error: upErr } = await supabase
          .from(targetTable)
          .upsert({ ...snap, updated_at: nowIso }, { onConflict: 'id' });

        if (upErr) throw upErr;

        restoredArchiveIds.push(ar.id);
        if (ar.store_type === 'summary') restoredSummary++;
        else restoredDaily++;
      }

      if (restoredArchiveIds.length > 0) {
        await supabase.from('gdt_v2_deleted_archive').delete().in('id', restoredArchiveIds);
      }

      return NextResponse.json({
        ok: true,
        restored_daily: restoredDaily,
        restored_summary: restoredSummary,
        message: `Restored ${restoredDaily + restoredSummary} record(s) (${restoredDaily} daily, ${restoredSummary} summary).`,
      });
    }

    // 3C. PERMANENTLY PURGE SELECTED ARCHIVED ITEMS (EXPLICIT CONFIRMATION REQUIRED)
    if (action === 'purge_archived') {
      if (payload?.confirmed !== true) {
        return NextResponse.json(
          { error: 'Explicit confirmation is required to permanently purge archive items.' },
          { status: 400 }
        );
      }
      const archiveIds: string[] = Array.isArray(payload?.ids)
        ? payload.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (archiveIds.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one archived item to purge.' },
          { status: 400 }
        );
      }

      const { error: pErr } = await supabase
        .from('gdt_v2_deleted_archive')
        .delete()
        .in('id', archiveIds);
      if (pErr) throw pErr;

      return NextResponse.json({
        ok: true,
        purged_count: archiveIds.length,
        message: `Permanently purged ${archiveIds.length} archived item(s).`,
      });
    }

    // 4. SYNC / REPLACE SUMMARY DAILY BREAKDOWN INTO DAILY STORE
    if (action === 'sync_summary_to_daily') {
      const summaryId = String(payload?.summary_id || '').trim();
      const targetStatus: RecordStatusV2 =
        String(payload?.target_status || 'FINAL').toUpperCase() === 'TEST' ? 'TEST' : 'FINAL';
      const replaceExisting = payload?.replace_existing !== false;

      if (!summaryId) {
        return NextResponse.json({ error: 'Summary record ID is required.' }, { status: 400 });
      }

      const { data: sumRow, error: sumErr } = await supabase
        .from('gdt_v2_summary_store')
        .select('*')
        .eq('id', summaryId)
        .single();

      if (sumErr || !sumRow) {
        return NextResponse.json({ error: 'Summary record not found.' }, { status: 404 });
      }

      const dailyDays: any[] = Array.isArray(sumRow.daily_breakdown) ? sumRow.daily_breakdown : [];
      if (dailyDays.length === 0) {
        return NextResponse.json(
          {
            error:
              'This summary report has no day-by-day rows (it is a multi-manifest period total). Only monthly reports with Daily Distribution Summary rows can sync into Daily Store.',
          },
          { status: 400 }
        );
      }

      const { data: allManifests } = await supabase
        .from('manifests')
        .select('id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id')
        .is('deleted_at', null)
        .limit(1000);
      const manifestRefs = (allManifests || []) as MasterManifestRef[];

      let inserted = 0;
      let replaced = 0;
      let skipped = 0;

      for (const day of dailyDays) {
        const repDate = String(day.report_date || '').trim();
        const manName = String(day.manifest_name || sumRow.manifest_name || '').trim();
        if (!repDate || !manName) {
          skipped++;
          continue;
        }

        const matchedMan =
          manifestRefs.find((m) => m.id === (day.manifest_id || sumRow.manifest_id)) ||
          matchMasterManifest(manName, manifestRefs);

        const { data: existingList } = await supabase
          .from('gdt_v2_daily_store')
          .select('*')
          .eq('manifest_name', manName)
          .eq('report_date', repDate);

        if (existingList && existingList.length > 0 && !replaceExisting) {
          skipped++;
          continue;
        }

        if (existingList && existingList.length > 0 && replaceExisting) {
          await archiveRowsBeforeDelete(supabase, 'daily', existingList, actorLabel, nowIso);
          const exIds = existingList.map((e: any) => e.id);
          await supabase.from('gdt_v2_daily_store').delete().in('id', exIds);
          replaced++;
        } else {
          inserted++;
        }

        const itemsArr: any[] = Array.isArray(day.items) ? day.items : [];
        const { error: insErr } = await supabase.from('gdt_v2_daily_store').insert({
          record_status: targetStatus,
          source_type: 'SUMMARY_SYNC',
          report_category: 'daily_reporting',
          portal_site_id: matchedMan?.portal_site_id || sumRow.portal_site_id || null,
          manifest_id: matchedMan?.id || sumRow.manifest_id || null,
          manifest_name: manName,
          manifest_created_date:
            day.manifest_created_date || extractManifestCreationDate(manName),
          distribution_point_id:
            matchedMan?.distribution_point_id || sumRow.distribution_point_id || null,
          camp_id: matchedMan?.camp_id || sumRow.camp_id || null,
          strategy_id: sumRow.strategy_id || null,
          report_name: `${sumRow.report_name} (Synced)`,
          report_date: repDate,
          total_hh: Number(day.total_hh) || 0,
          total_qty: Number(day.total_qty) || 0,
          unmapped_count: itemsArr.filter((i) => i.routing_source === 'UNMAPPED').length,
          total_check_status: sumRow.total_check_status || 'not_checked',
          total_check_notes: `Synced from Summary Store (${sumRow.source_file_name || sumRow.id})`,
          item_lines: itemsArr,
          source_file_name: sumRow.source_file_name || null,
          finalized_at: targetStatus === 'FINAL' ? nowIso : null,
          finalized_by: targetStatus === 'FINAL' ? actorLabel : null,
          created_by: actorLabel,
          updated_at: nowIso,
        });
        if (insErr) throw insErr;
      }

      await supabase
        .from('gdt_v2_summary_store')
        .update({
          synced_to_daily_at: nowIso,
          synced_to_daily_by: actorLabel,
          updated_at: nowIso,
        })
        .eq('id', summaryId);

      return NextResponse.json({
        ok: true,
        inserted_count: inserted,
        replaced_count: replaced,
        skipped_count: skipped,
        message: `Summary synced into Daily Store (${targetStatus}): ${inserted} added, ${replaced} replaced (previous versions archived), ${skipped} skipped.`,
      });
    }

    // 5. INLINE 1-CLICK PRODUCT RE-ROUTE DIRECTLY FROM A DAILY CARD
    if (action === 'reroute_daily_item') {
      const dailyId = String(payload?.daily_id || '').trim();
      const rawColumn = String(payload?.raw_column || '').trim();
      const productId = String(payload?.product_id || '').trim();
      const routeScope =
        String(payload?.route_scope || 'STRATEGY_DEFAULT').toUpperCase() === 'MANIFEST_OVERRIDE'
          ? 'MANIFEST_OVERRIDE'
          : 'STRATEGY_DEFAULT';

      if (!dailyId || !rawColumn || !productId) {
        return NextResponse.json(
          { error: 'Record ID, raw GDT column name, and Warehouse Product are required.' },
          { status: 400 }
        );
      }

      const [{ data: dailyRow, error: dErr }, { data: prodRow, error: pErr }] = await Promise.all([
        supabase.from('gdt_v2_daily_store').select('*').eq('id', dailyId).single(),
        supabase.from('products').select('id, name, code').eq('id', productId).single(),
      ]);

      if (dErr || !dailyRow) {
        return NextResponse.json({ error: 'Daily record not found.' }, { status: 404 });
      }
      if (pErr || !prodRow) {
        return NextResponse.json({ error: 'Selected Warehouse Product not found.' }, { status: 404 });
      }

      const normKey = normalizeColumnKey(rawColumn);
      const lines: any[] = Array.isArray(dailyRow.item_lines) ? dailyRow.item_lines : [];
      const nextLines = lines.map((ln) => {
        if (normalizeColumnKey(ln.normalized_key || ln.raw_column) !== normKey) return ln;
        return {
          ...ln,
          product_id: prodRow.id,
          product_name: prodRow.name,
          product_code: prodRow.code || null,
          routing_source: routeScope,
        };
      });

      const nextUnmapped = nextLines.filter((l) => l.routing_source === 'UNMAPPED').length;
      await supabase
        .from('gdt_v2_daily_store')
        .update({
          item_lines: nextLines,
          unmapped_count: nextUnmapped,
          updated_at: nowIso,
        })
        .eq('id', dailyId);

      if (routeScope === 'MANIFEST_OVERRIDE' && dailyRow.manifest_id) {
        await supabase.from('gdt_v2_product_routes').upsert(
          {
            route_scope: 'MANIFEST_OVERRIDE',
            manifest_id: dailyRow.manifest_id,
            strategy_id: null,
            raw_column_name: rawColumn,
            normalized_column_key: normKey,
            product_id: prodRow.id,
            qty_multiplier: 1,
            is_active: true,
            updated_by: actorLabel,
            updated_at: nowIso,
          },
          { onConflict: 'manifest_id,normalized_column_key' }
        );
      } else if (routeScope === 'STRATEGY_DEFAULT' && dailyRow.strategy_id) {
        await supabase.from('gdt_v2_product_routes').upsert(
          {
            route_scope: 'STRATEGY_DEFAULT',
            strategy_id: dailyRow.strategy_id,
            manifest_id: null,
            raw_column_name: rawColumn,
            normalized_column_key: normKey,
            product_id: prodRow.id,
            qty_multiplier: 1,
            is_active: true,
            updated_by: actorLabel,
            updated_at: nowIso,
          },
          { onConflict: 'strategy_id,normalized_column_key' }
        );
      }

      return NextResponse.json({
        ok: true,
        message: `Connected "${rawColumn}" → "${prodRow.name}" (${
          routeScope === 'MANIFEST_OVERRIDE' ? 'Current Manifest Only' : 'Strategy Default'
        }).`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'GDT V2 record operation failed.' },
      { status: 500 }
    );
  }
}