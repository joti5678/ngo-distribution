import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

interface UsageStat {
  line_count: number;
  txn_count: number;
  total_qty: number;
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
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can access manifest alignment.' },
        { status: 403 }
      );
    }

    const supabase = getGdtAdminSupabase();

    const { data: distItems, error: distErr } = await supabase
      .from('distribution_items')
      .select('manifest_id, distribution_id, quantity');

    if (distErr) throw distErr;

    const usageAcc = new Map<
      string,
      { line_count: number; txnIds: Set<string>; total_qty: number }
    >();

    for (const row of distItems || []) {
      const mId = row.manifest_id;
      if (!mId) continue;
      let cur = usageAcc.get(mId);
      if (!cur) {
        cur = { line_count: 0, txnIds: new Set<string>(), total_qty: 0 };
        usageAcc.set(mId, cur);
      }
      cur.line_count += 1;
      if (row.distribution_id) cur.txnIds.add(String(row.distribution_id));
      cur.total_qty += Number(row.quantity) || 0;
    }

    const usage_by_manifest: Record<string, UsageStat> = {};
    for (const [mId, stat] of usageAcc.entries()) {
      usage_by_manifest[mId] = {
        line_count: stat.line_count,
        txn_count: stat.txnIds.size,
        total_qty: stat.total_qty,
      };
    }

    const portal_manifest_suggestions: {
      site_id: string;
      manifest_name: string;
      report_name: string | null;
    }[] = [];

    try {
      const { data: liveRows } = await supabase
        .from('gdt_live_results')
        .select('site_id, manifest_name, report_name')
        .order('created_at', { ascending: false })
        .limit(500);

      const seen = new Set<string>();
      for (const r of liveRows || []) {
        const sId = String(r.site_id || '').trim();
        const mName = String(r.manifest_name || '').trim();
        if (!sId || !mName) continue;
        const key = `${sId}::${mName.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        portal_manifest_suggestions.push({
          site_id: sId,
          manifest_name: mName,
          report_name: r.report_name ? String(r.report_name).trim() : null,
        });
      }
    } catch {
      // Ignore optional suggestion lookup failures
    }

    return NextResponse.json(
      {
        ok: true,
        usage_by_manifest,
        portal_manifest_suggestions,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load manifest alignment metadata.' },
      { status: 500 }
    );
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
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can align or merge manifests.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      mode,
      manual_manifest_id,
      target_manifest_id,
      portal_site_id,
      portal_manifest_name,
      source_daily_report_name,
      report_category,
      rename_title,
    } = body || {};

    if (!manual_manifest_id) {
      return NextResponse.json({ error: 'Manual manifest ID is required.' }, { status: 400 });
    }

    const cleanMode = String(mode || 'merge_into_auto').trim().toLowerCase();

    if (cleanMode === 'merge_into_auto') {
      if (!target_manifest_id) {
        return NextResponse.json(
          { error: 'Please select a target Auto-Scanned manifest to merge into.' },
          { status: 400 }
        );
      }
      if (target_manifest_id === manual_manifest_id) {
        return NextResponse.json(
          { error: 'Manual manifest and target manifest cannot be the same.' },
          { status: 400 }
        );
      }
    } else if (cleanMode === 'link_to_portal') {
      if (!portal_site_id || !String(portal_manifest_name || '').trim()) {
        return NextResponse.json(
          { error: 'Portal site and exact portal manifest name are required.' },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: `Unsupported alignment mode: ${cleanMode}` },
        { status: 400 }
      );
    }

    const supabase = getGdtAdminSupabase();

    const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_align_manual_manifest', {
      p_payload: {
        mode: cleanMode,
        manual_manifest_id,
        target_manifest_id: target_manifest_id || null,
        portal_site_id: portal_site_id || null,
        portal_manifest_name: portal_manifest_name ? String(portal_manifest_name).trim() : null,
        source_daily_report_name: source_daily_report_name
          ? String(source_daily_report_name).trim()
          : null,
        report_category: report_category || null,
        rename_title: Boolean(rename_title),
      },
    });

    if (rpcErr) {
      return NextResponse.json(
        { error: rpcErr.message || 'Alignment transaction rolled back safely.' },
        { status: 500 }
      );
    }

    const movedLines = Number(rpcRes?.moved_distribution_lines || 0);
    const mergedProds = Number(rpcRes?.merged_products || 0);
    const movedProds = Number(rpcRes?.moved_products || 0);

    const message =
      cleanMode === 'merge_into_auto'
        ? `Aligned "${rpcRes?.manual_title || 'Manual'}" → "${
            rpcRes?.target_title || 'Auto'
          }" (${movedLines} report line(s) transferred, ${mergedProds} product(s) merged, ${movedProds} added).`
        : `Linked "${rpcRes?.target_title || 'Manifest'}" directly to GDT portal "${
            rpcRes?.portal_manifest_name || ''
          }".`;

    return NextResponse.json(
      {
        ok: true,
        result: rpcRes,
        message,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Server error during manifest alignment.' },
      { status: 500 }
    );
  }
}