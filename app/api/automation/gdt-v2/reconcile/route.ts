import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { getTodayGmt6, resolveWarehouseAuth } from '@/lib/warehouseServer';
import { normalizeManifestKey } from '@/lib/gdtV2/engine';

export const maxDuration = 60;

type StatusMode = 'FINAL_FIRST' | 'FINAL_ONLY' | 'TEST_ONLY';

type ReconcileStatus =
  | 'MATCHED'
  | 'MISMATCH'
  | 'MISSING_SUBMITTED'
  | 'MISSING_GDT';

interface ProductBucket {
  product_id: string | null;
  product_name: string;
  product_code: string | null;
  daily_qty: number;
  daily_hh: number;
  summary_qty: number;
  summary_hh: number;
  dist_qty: number;
  dist_hh: number;
}

interface ManifestReconcileBucket {
  key: string;
  manifest_id: string | null;
  manifest_name: string;
  manifest_type: string | null;
  dp_id: string | null;
  dp_name: string;
  has_daily: boolean;
  daily_days_count: number;
  daily_status_used: 'FINAL' | 'TEST' | 'MIXED' | null;
  daily_hh: number;
  daily_qty: number;
  has_summary: boolean;
  summary_status_used: 'FINAL' | 'TEST' | null;
  summary_period: string | null;
  summary_hh: number;
  summary_qty: number;
  has_dist: boolean;
  dist_days_count: number;
  dist_hh: number;
  dist_qty: number;
  products: Map<string, ProductBucket>;
}

function getMonthStartGmt6(todayStr: string): string {
  const [y, m] = String(todayStr || '').split('-');
  return y && m ? `${y}-${m}-01` : todayStr;
}

function scoreRecordStatus(status: string, mode: StatusMode): number {
  const s = String(status || 'TEST').toUpperCase();
  if (mode === 'FINAL_ONLY') return s === 'FINAL' ? 2 : 0;
  if (mode === 'TEST_ONLY') return s === 'TEST' ? 2 : 0;
  return s === 'FINAL' ? 2 : 1;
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
    const todayGmt6 = getTodayGmt6();
    const rawFrom = (req.nextUrl.searchParams.get('fromDate') || getMonthStartGmt6(todayGmt6))
      .split('T')[0]
      .trim();
    const rawTo = (req.nextUrl.searchParams.get('toDate') || todayGmt6).split('T')[0].trim();
    const fromDate = rawFrom <= rawTo ? rawFrom : rawTo;
    const toDate = rawFrom <= rawTo ? rawTo : rawFrom;

    const dpFilter = (req.nextUrl.searchParams.get('dpId') || 'ALL').trim();
    const statusModeRaw = (req.nextUrl.searchParams.get('statusMode') || 'FINAL_FIRST')
      .toUpperCase()
      .trim();
    const statusMode: StatusMode =
      statusModeRaw === 'FINAL_ONLY' || statusModeRaw === 'TEST_ONLY'
        ? (statusModeRaw as StatusMode)
        : 'FINAL_FIRST';

    const [
      { data: dps, error: dpErr },
      { data: products, error: pErr },
      { data: manifests, error: mErr },
      { data: dailyRows, error: dErr },
      { data: summaryRows, error: sErr },
      { data: distRows, error: distErr },
    ] = await Promise.all([
      supabase
        .from('distribution_points')
        .select('id, name, code, sort_order')
        .order('sort_order', { ascending: true }),
      supabase.from('products').select('id, name, code, unit_type'),
      supabase
        .from('manifests')
        .select('id, title, portal_manifest_name, distribution_point_id, manifest_type')
        .is('deleted_at', null)
        .limit(1500),
      supabase
        .from('gdt_v2_daily_store')
        .select(
          'id, record_status, report_category, manifest_id, manifest_name, distribution_point_id, report_date, total_hh, total_qty, item_lines, updated_at, finalized_at'
        )
        .gte('report_date', fromDate)
        .lte('report_date', toDate)
        .limit(2000),
      supabase
        .from('gdt_v2_summary_store')
        .select(
          'id, record_status, manifest_id, manifest_name, distribution_point_id, period_from, period_to, total_hh, total_qty, daily_breakdown, manifest_breakdown, updated_at, finalized_at'
        )
        .gte('period_to', fromDate)
        .lte('period_from', toDate)
        .limit(500),
      supabase
        .from('distributions')
        .select(
          `
          id, distribution_point_id, distribution_date,
          distribution_items (
            id, manifest_id, product_id, quantity, total_hh, manifest_total_hh
          )
        `
        )
        .gte('distribution_date', fromDate)
        .lte('distribution_date', toDate)
        .limit(2000),
    ]);

    if (dpErr) throw dpErr;
    if (pErr) throw pErr;
    if (mErr) throw mErr;
    if (dErr) throw dErr;
    if (sErr) throw sErr;
    if (distErr) throw distErr;

    const dpNameById = new Map<string, string>();
    const dpOrderById = new Map<string, number>();
    (dps || []).forEach((d: any, idx: number) => {
      dpNameById.set(String(d.id), d.name);
      dpOrderById.set(String(d.id), idx);
    });

    const prodById = new Map<string, { id: string; name: string; code: string | null }>();
    for (const p of products || []) {
      prodById.set(String(p.id), { id: String(p.id), name: p.name, code: p.code || null });
    }

    const manById = new Map<string, any>();
    const manByNorm = new Map<string, any>();
    for (const m of manifests || []) {
      manById.set(String(m.id), m);
      const np = normalizeManifestKey(m.portal_manifest_name);
      const nt = normalizeManifestKey(m.title);
      if (np && !manByNorm.has(np)) manByNorm.set(np, m);
      if (nt && !manByNorm.has(nt)) manByNorm.set(nt, m);
    }

    const resolveManifestIdentity = (
      manifestId: string | null | undefined,
      manifestName: string | null | undefined,
      fallbackDpId: string | null | undefined
    ) => {
      const mObj =
        (manifestId ? manById.get(String(manifestId)) : null) ||
        (manifestName ? manByNorm.get(normalizeManifestKey(manifestName)) : null) ||
        null;

      const resolvedId = mObj ? String(mObj.id) : manifestId ? String(manifestId) : null;
      const resolvedName = String(
        mObj?.portal_manifest_name || mObj?.title || manifestName || 'Unknown Manifest'
      ).trim();
      const resolvedDpId = String(
        mObj?.distribution_point_id || fallbackDpId || ''
      ).trim() || null;
      const key = resolvedId
        ? `ID::${resolvedId}`
        : `NAME::${normalizeManifestKey(resolvedName) || resolvedName.toLowerCase()}`;

      return {
        key,
        manifest_id: resolvedId,
        manifest_name: resolvedName,
        manifest_type: mObj?.manifest_type || null,
        dp_id: resolvedDpId,
        dp_name: resolvedDpId ? dpNameById.get(resolvedDpId) || 'Unassigned DP' : 'Unassigned DP',
      };
    };

    const buckets = new Map<string, ManifestReconcileBucket>();

    const getOrCreateBucket = (ident: ReturnType<typeof resolveManifestIdentity>) => {
      let b = buckets.get(ident.key);
      if (!b) {
        b = {
          key: ident.key,
          manifest_id: ident.manifest_id,
          manifest_name: ident.manifest_name,
          manifest_type: ident.manifest_type,
          dp_id: ident.dp_id,
          dp_name: ident.dp_name,
          has_daily: false,
          daily_days_count: 0,
          daily_status_used: null,
          daily_hh: 0,
          daily_qty: 0,
          has_summary: false,
          summary_status_used: null,
          summary_period: null,
          summary_hh: 0,
          summary_qty: 0,
          has_dist: false,
          dist_days_count: 0,
          dist_hh: 0,
          dist_qty: 0,
          products: new Map<string, ProductBucket>(),
        };
        buckets.set(ident.key, b);
      }
      return b;
    };

    const getOrCreateProduct = (
      bucket: ManifestReconcileBucket,
      productId: string | null | undefined,
      fallbackName: string | null | undefined
    ): ProductBucket => {
      const pid = productId ? String(productId).trim() : null;
      const prodMeta = pid ? prodById.get(pid) : null;
      const cleanName = String(prodMeta?.name || fallbackName || 'Unmapped Product').trim();
      const pKey = pid ? `PID::${pid}` : `RAW::${cleanName.toLowerCase()}`;

      let pb = bucket.products.get(pKey);
      if (!pb) {
        pb = {
          product_id: pid,
          product_name: cleanName,
          product_code: prodMeta?.code || null,
          daily_qty: 0,
          daily_hh: 0,
          summary_qty: 0,
          summary_hh: 0,
          dist_qty: 0,
          dist_hh: 0,
        };
        bucket.products.set(pKey, pb);
      }
      return pb;
    };

    // =========================================================================
    // 1. AGGREGATE GDT V2 DAILY STORE (Deduplicated per Manifest + Date)
    // =========================================================================
    const bestDailyByManDate = new Map<string, { ident: ReturnType<typeof resolveManifestIdentity>; row: any; score: number; timeMs: number }>();

    for (const r of dailyRows || []) {
      if (r.report_category === 'details_beneficiary') continue;
      const score = scoreRecordStatus(r.record_status, statusMode);
      if (score <= 0) continue;

      const ident = resolveManifestIdentity(r.manifest_id, r.manifest_name, r.distribution_point_id);
      if (dpFilter !== 'ALL' && ident.dp_id !== dpFilter) continue;

      const repDate = String(r.report_date || '').split('T')[0];
      const dedupKey = `${ident.key}::${repDate}`;
      const timeMs = new Date(r.finalized_at || r.updated_at || 0).getTime();

      const prev = bestDailyByManDate.get(dedupKey);
      if (!prev || score > prev.score || (score === prev.score && timeMs > prev.timeMs)) {
        bestDailyByManDate.set(dedupKey, { ident, row: r, score, timeMs });
      }
    }

    const dailyStatusesByKey = new Map<string, Set<string>>();
    for (const entry of bestDailyByManDate.values()) {
      const b = getOrCreateBucket(entry.ident);
      const r = entry.row;
      b.has_daily = true;
      b.daily_days_count += 1;
      b.daily_hh += Math.round(Number(r.total_hh) || 0);
      b.daily_qty += Math.round(Number(r.total_qty) || 0);

      if (!dailyStatusesByKey.has(b.key)) dailyStatusesByKey.set(b.key, new Set());
      dailyStatusesByKey.get(b.key)!.add(r.record_status === 'FINAL' ? 'FINAL' : 'TEST');

      const lines: any[] = Array.isArray(r.item_lines) ? r.item_lines : [];
      for (const ln of lines) {
        const q = Math.round(Number(ln.qty) || 0);
        const hh = Math.round(Number(ln.item_hh) || 0);
        if (q <= 0 && hh <= 0) continue;
        const pb = getOrCreateProduct(b, ln.product_id, ln.product_name || ln.raw_column);
        pb.daily_qty += q;
        pb.daily_hh += hh;
      }
    }

    for (const [k, stSet] of dailyStatusesByKey.entries()) {
      const b = buckets.get(k);
      if (!b) continue;
      b.daily_status_used =
        stSet.size > 1 ? 'MIXED' : stSet.has('FINAL') ? 'FINAL' : 'TEST';
    }

    // =========================================================================
    // 2. AGGREGATE GDT V2 SUMMARY STORE (Filtered to [fromDate, toDate] if daily_breakdown exists)
    // =========================================================================
    const bestSummaryByMan = new Map<string, { ident: ReturnType<typeof resolveManifestIdentity>; row: any; score: number; timeMs: number }>();

    for (const sr of summaryRows || []) {
      const score = scoreRecordStatus(sr.record_status, statusMode);
      if (score <= 0) continue;

      const manBreak: any[] = Array.isArray(sr.manifest_breakdown) ? sr.manifest_breakdown : [];
      if (manBreak.length > 0) {
        // Multi-manifest summary sheet: expand each manifest row
        for (const mb of manBreak) {
          const ident = resolveManifestIdentity(
            mb.manifest_id,
            mb.manifest_name,
            sr.distribution_point_id
          );
          if (dpFilter !== 'ALL' && ident.dp_id !== dpFilter) continue;
          const timeMs = new Date(sr.finalized_at || sr.updated_at || 0).getTime();
          const prev = bestSummaryByMan.get(ident.key);
          const syntheticRow = {
            ...sr,
            total_hh: mb.total_hh,
            total_qty: mb.total_qty,
            daily_breakdown: [mb],
          };
          if (!prev || score > prev.score || (score === prev.score && timeMs > prev.timeMs)) {
            bestSummaryByMan.set(ident.key, { ident, row: syntheticRow, score, timeMs });
          }
        }
        continue;
      }

      const ident = resolveManifestIdentity(
        sr.manifest_id,
        sr.manifest_name,
        sr.distribution_point_id
      );
      if (dpFilter !== 'ALL' && ident.dp_id !== dpFilter) continue;

      const timeMs = new Date(sr.finalized_at || sr.updated_at || 0).getTime();
      const prev = bestSummaryByMan.get(ident.key);
      if (!prev || score > prev.score || (score === prev.score && timeMs > prev.timeMs)) {
        bestSummaryByMan.set(ident.key, { ident, row: sr, score, timeMs });
      }
    }

    for (const entry of bestSummaryByMan.values()) {
      const b = getOrCreateBucket(entry.ident);
      const sr = entry.row;
      b.has_summary = true;
      b.summary_status_used = sr.record_status === 'FINAL' ? 'FINAL' : 'TEST';
      b.summary_period =
        sr.period_from && sr.period_to ? `${sr.period_from} → ${sr.period_to}` : null;

      const dailyBreak: any[] = Array.isArray(sr.daily_breakdown) ? sr.daily_breakdown : [];
      if (dailyBreak.length > 0) {
        for (const day of dailyBreak) {
          const dStr = String(day.report_date || '').split('T')[0];
          if (dStr && (dStr < fromDate || dStr > toDate)) continue;
          b.summary_hh += Math.round(Number(day.total_hh) || 0);
          b.summary_qty += Math.round(Number(day.total_qty) || 0);

          const items: any[] = Array.isArray(day.items) ? day.items : [];
          for (const it of items) {
            const q = Math.round(Number(it.qty) || 0);
            const hh = Math.round(Number(it.item_hh) || 0);
            if (q <= 0 && hh <= 0) continue;
            const pb = getOrCreateProduct(b, it.product_id, it.product_name || it.raw_column);
            pb.summary_qty += q;
            pb.summary_hh += hh;
          }
        }
      } else {
        b.summary_hh += Math.round(Number(sr.total_hh) || 0);
        b.summary_qty += Math.round(Number(sr.total_qty) || 0);
      }
    }

    // =========================================================================
    // 3. AGGREGATE SUBMITTED DISTRIBUTION REPORTS (`distributions` + `distribution_items`)
    // =========================================================================
    const distDatesByManKey = new Map<string, Set<string>>();

    for (const dist of distRows || []) {
      const distDpId = dist.distribution_point_id ? String(dist.distribution_point_id) : null;
      if (dpFilter !== 'ALL' && distDpId !== dpFilter) continue;

      const distDate = String(dist.distribution_date || '').split('T')[0];
      const items: any[] = Array.isArray(dist.distribution_items) ? dist.distribution_items : [];

      const byManInDist = new Map<string, any[]>();
      for (const it of items) {
        if (!it.manifest_id) continue;
        const mid = String(it.manifest_id);
        if (!byManInDist.has(mid)) byManInDist.set(mid, []);
        byManInDist.get(mid)!.push(it);
      }

      for (const [mid, mItems] of byManInDist.entries()) {
        const ident = resolveManifestIdentity(mid, null, distDpId);
        if (dpFilter !== 'ALL' && ident.dp_id !== dpFilter) continue;

        const b = getOrCreateBucket(ident);
        b.has_dist = true;
        if (!distDatesByManKey.has(b.key)) distDatesByManKey.set(b.key, new Set());
        if (distDate) distDatesByManKey.get(b.key)!.add(distDate);

        // Manifest HH for this transaction: prefer manifest_total_hh, else max item total_hh
        const explicitManHh = mItems.find(
          (x) => typeof x.manifest_total_hh === 'number' && x.manifest_total_hh > 0
        );
        const txnManHh = explicitManHh
          ? Math.round(Number(explicitManHh.manifest_total_hh))
          : mItems.reduce((mx, x) => Math.max(mx, Math.round(Number(x.total_hh) || 0)), 0);

        b.dist_hh += txnManHh;

        for (const it of mItems) {
          const q = Math.round(Number(it.quantity) || 0);
          const hh = Math.round(Number(it.total_hh) || 0);
          if (q <= 0 && hh <= 0) continue;
          b.dist_qty += q;
          const pb = getOrCreateProduct(b, it.product_id, null);
          pb.dist_qty += q;
          pb.dist_hh += hh;
        }
      }
    }

    for (const [k, dSet] of distDatesByManKey.entries()) {
      const b = buckets.get(k);
      if (b) b.dist_days_count = dSet.size;
    }

    // =========================================================================
    // 4. COMPUTE 3-WAY VARIANCE & STATUS PER MANIFEST & PER PRODUCT
    // =========================================================================
    const rows = Array.from(buckets.values())
      .map((b) => {
        const productRows = Array.from(b.products.values())
          .map((p) => {
            const diffDailyVsDist = p.daily_qty - p.dist_qty;
            const diffDailyVsSummary = b.has_summary ? p.daily_qty - p.summary_qty : null;
            const diffSummaryVsDist = b.has_summary ? p.summary_qty - p.dist_qty : null;
            const isProductMatched =
              diffDailyVsDist === 0 &&
              (diffDailyVsSummary === null || diffDailyVsSummary === 0) &&
              (diffSummaryVsDist === null || diffSummaryVsDist === 0);

            return {
              ...p,
              diff_daily_vs_dist: diffDailyVsDist,
              diff_daily_vs_summary: diffDailyVsSummary,
              diff_summary_vs_dist: diffSummaryVsDist,
              is_matched: isProductMatched,
            };
          })
          .sort((a, b2) => a.product_name.localeCompare(b2.product_name));

        const diffDailyVsDist = b.daily_qty - b.dist_qty;
        const diffDailyVsSummary = b.has_summary ? b.daily_qty - b.summary_qty : null;
        const diffSummaryVsDist = b.has_summary ? b.summary_qty - b.dist_qty : null;
        const anyProductMismatch = productRows.some((p) => !p.is_matched);

        let status: ReconcileStatus = 'MATCHED';
        const gdtHasData = b.daily_qty > 0 || b.summary_qty > 0;
        const distHasData = b.dist_qty > 0;

        if (gdtHasData && !distHasData) {
          status = 'MISSING_SUBMITTED';
        } else if (!gdtHasData && distHasData) {
          status = 'MISSING_GDT';
        } else if (
          diffDailyVsDist !== 0 ||
          (diffDailyVsSummary !== null && diffDailyVsSummary !== 0) ||
          (diffSummaryVsDist !== null && diffSummaryVsDist !== 0) ||
          anyProductMismatch
        ) {
          status = 'MISMATCH';
        } else {
          status = 'MATCHED';
        }

        return {
          key: b.key,
          manifest_id: b.manifest_id,
          manifest_name: b.manifest_name,
          manifest_type: b.manifest_type,
          dp_id: b.dp_id,
          dp_name: b.dp_name,
          status,
          has_daily: b.has_daily,
          daily_days_count: b.daily_days_count,
          daily_status_used: b.daily_status_used,
          daily_hh: b.daily_hh,
          daily_qty: b.daily_qty,
          has_summary: b.has_summary,
          summary_status_used: b.summary_status_used,
          summary_period: b.summary_period,
          summary_hh: b.summary_hh,
          summary_qty: b.summary_qty,
          has_dist: b.has_dist,
          dist_days_count: b.dist_days_count,
          dist_hh: b.dist_hh,
          dist_qty: b.dist_qty,
          diff_daily_vs_dist: diffDailyVsDist,
          diff_daily_vs_summary: diffDailyVsSummary,
          diff_summary_vs_dist: diffSummaryVsDist,
          products: productRows,
        };
      })
      .filter((r) => r.daily_qty > 0 || r.summary_qty > 0 || r.dist_qty > 0);

    const statusRank: Record<ReconcileStatus, number> = {
      MISMATCH: 0,
      MISSING_SUBMITTED: 1,
      MISSING_GDT: 2,
      MATCHED: 3,
    };

    rows.sort((a, b) => {
      if (statusRank[a.status] !== statusRank[b.status]) {
        return statusRank[a.status] - statusRank[b.status];
      }
      const dpA = a.dp_id ? dpOrderById.get(a.dp_id) ?? 999 : 999;
      const dpB = b.dp_id ? dpOrderById.get(b.dp_id) ?? 999 : 999;
      if (dpA !== dpB) return dpA - dpB;
      return a.manifest_name.localeCompare(b.manifest_name);
    });

    const summary_stats = {
      total_manifests: rows.length,
      matched_count: rows.filter((r) => r.status === 'MATCHED').length,
      mismatch_count: rows.filter((r) => r.status === 'MISMATCH').length,
      missing_submitted_count: rows.filter((r) => r.status === 'MISSING_SUBMITTED').length,
      missing_gdt_count: rows.filter((r) => r.status === 'MISSING_GDT').length,
      total_daily_qty: rows.reduce((s, r) => s + r.daily_qty, 0),
      total_summary_qty: rows.reduce((s, r) => s + r.summary_qty, 0),
      total_dist_qty: rows.reduce((s, r) => s + r.dist_qty, 0),
    };

    return NextResponse.json(
      {
        ok: true,
        from_date: fromDate,
        to_date: toDate,
        status_mode: statusMode,
        summary_stats,
        rows,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || '3-Way Reconciliation failed.' },
      { status: 500 }
    );
  }
}