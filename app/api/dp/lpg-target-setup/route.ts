import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

const MONTH_ORDER: Record<string, number> = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseMonthSortKey(monthLabel: string): number {
  const parts = String(monthLabel || '').trim().split(/\s+/);
  if (parts.length === 2) {
    const m = MONTH_ORDER[parts[0]] || 0;
    const y = parseInt(parts[1], 10) || 0;
    return y * 100 + m;
  }
  return 0;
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
    const requestedMonth = (req.nextUrl.searchParams.get('month') || '').trim();

    // Mode 1: Fetch saved daily targets & backlog rows for a specific month
    if (requestedMonth) {
      const [tRes, bRes] = await Promise.all([
        supabase
          .from('lpg_refill_targets')
          .select('target_date, target_month, dp_id, pdf_dp_name, target_quantity, final_target')
          .eq('target_month', requestedMonth)
          .order('target_date', { ascending: true }),
        supabase
          .from('lpg_monthly_backlogs')
          .select('target_month, dp_id, pdf_dp_name, backlog_quantity')
          .eq('target_month', requestedMonth),
      ]);

      if (tRes.error) throw tRes.error;
      if (bRes.error) throw bRes.error;

      return NextResponse.json(
        {
          ok: true,
          month: requestedMonth,
          targets: tRes.data || [],
          backlogs: bRes.data || [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // Mode 2: Initial setup metadata (DPs, saved DP mappings, and all available saved months)
    const [dpRes, mapRes, tMonthsRes, bMonthsRes] = await Promise.all([
      supabase
        .from('distribution_points')
        .select('id, name, code, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase.from('dp_name_mapping').select('pdf_dp_name, mapped_dp_id'),
      supabase
        .from('lpg_refill_targets')
        .select('target_month')
        .order('target_date', { ascending: false })
        .limit(5000),
      supabase.from('lpg_monthly_backlogs').select('target_month').limit(2000),
    ]);

    if (dpRes.error) throw dpRes.error;
    if (mapRes.error) throw mapRes.error;
    if (tMonthsRes.error) throw tMonthsRes.error;
    if (bMonthsRes.error) throw bMonthsRes.error;

    const monthSet = new Set<string>();
    (tMonthsRes.data || []).forEach((r: any) => {
      if (r.target_month) monthSet.add(String(r.target_month).trim());
    });
    (bMonthsRes.data || []).forEach((r: any) => {
      if (r.target_month) monthSet.add(String(r.target_month).trim());
    });

    const availableMonths = Array.from(monthSet).sort(
      (a, b) => parseMonthSortKey(b) - parseMonthSortKey(a)
    );

    return NextResponse.json(
      {
        ok: true,
        is_super_admin: auth.isSuperAdmin,
        user_name: auth.userName,
        distribution_points: dpRes.data || [],
        saved_mappings: mapRes.data || [],
        available_months: availableMonths,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load LPG target setup data.' },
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

    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can upload or overwrite LPG monthly targets.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, payload } = body || {};

    if (action !== 'save_targets') {
      return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }

    const targetMonth = String(payload?.target_month || '').trim();
    if (!targetMonth) {
      return NextResponse.json({ error: 'Target month is required.' }, { status: 400 });
    }

    const rawTargets = Array.isArray(payload?.targets) ? payload.targets : [];
    const rawBacklogs = Array.isArray(payload?.backlogs) ? payload.backlogs : [];
    const rawMappings = Array.isArray(payload?.mappings) ? payload.mappings : [];

    if (rawTargets.length === 0) {
      return NextResponse.json(
        { error: 'At least one daily target row is required.' },
        { status: 400 }
      );
    }

    // Strictly validate every row BEFORE modifying existing database rows
    const targetInserts: {
      target_date: string;
      target_month: string;
      dp_id: string;
      pdf_dp_name: string;
      target_quantity: number;
      final_target: number;
    }[] = [];

    for (const item of rawTargets) {
      const targetDate = String(item?.target_date || '').split('T')[0].trim();
      const dpId = String(item?.dp_id || '').trim();
      const pdfDpName = String(item?.pdf_dp_name || '').trim();
      const qty = Math.max(0, Math.floor(Number(item?.target_quantity) || 0));

      if (!DATE_REGEX.test(targetDate)) {
        return NextResponse.json(
          { error: `Invalid target date format: "${targetDate}". Expected YYYY-MM-DD.` },
          { status: 400 }
        );
      }
      if (!UUID_REGEX.test(dpId)) {
        return NextResponse.json(
          { error: `Invalid mapped System DP for "${pdfDpName || 'Unknown DP'}".` },
          { status: 400 }
        );
      }

      targetInserts.push({
        target_date: targetDate,
        target_month: targetMonth,
        dp_id: dpId,
        pdf_dp_name: pdfDpName,
        target_quantity: qty,
        final_target: qty,
      });
    }

    const backlogInserts: {
      target_month: string;
      dp_id: string;
      pdf_dp_name: string;
      backlog_quantity: number;
    }[] = [];

    for (const b of rawBacklogs) {
      const dpId = String(b?.dp_id || '').trim();
      const pdfDpName = String(b?.pdf_dp_name || '').trim();
      const qty = Math.max(0, Math.floor(Number(b?.backlog_quantity) || 0));

      if (!UUID_REGEX.test(dpId)) {
        return NextResponse.json(
          { error: `Invalid mapped System DP in backlog for "${pdfDpName || 'Unknown DP'}".` },
          { status: 400 }
        );
      }

      backlogInserts.push({
        target_month: targetMonth,
        dp_id: dpId,
        pdf_dp_name: pdfDpName,
        backlog_quantity: qty,
      });
    }

    const mappingInserts = rawMappings
      .map((m: any) => ({
        pdf_dp_name: String(m?.pdf_dp_name || '').trim(),
        mapped_dp_id: String(m?.mapped_dp_id || '').trim(),
      }))
      .filter((m: any) => m.pdf_dp_name && UUID_REGEX.test(m.mapped_dp_id));

    const supabase = getGdtAdminSupabase();

    // Replace targets & backlogs cleanly for this month
    const { error: delTErr } = await supabase
      .from('lpg_refill_targets')
      .delete()
      .eq('target_month', targetMonth);
    if (delTErr) throw delTErr;

    const { error: delBErr } = await supabase
      .from('lpg_monthly_backlogs')
      .delete()
      .eq('target_month', targetMonth);
    if (delBErr) throw delBErr;

    const { error: insTErr } = await supabase.from('lpg_refill_targets').insert(targetInserts);
    if (insTErr) throw insTErr;

    if (backlogInserts.length > 0) {
      const { error: insBErr } = await supabase
        .from('lpg_monthly_backlogs')
        .insert(backlogInserts);
      if (insBErr) throw insBErr;
    }

    if (mappingInserts.length > 0) {
      const { error: mapErr } = await supabase
        .from('dp_name_mapping')
        .upsert(mappingInserts, { onConflict: 'pdf_dp_name' });
      if (mapErr) throw mapErr;
    }

    return NextResponse.json({
      ok: true,
      target_month: targetMonth,
      saved_target_rows: targetInserts.length,
      saved_backlog_rows: backlogInserts.length,
      message: `Saved ${targetInserts.length} daily target entries for ${targetMonth}.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to save LPG target data.' },
      { status: 500 }
    );
  }
}