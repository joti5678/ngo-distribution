import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

const GLOBAL_CONFIG_ID = 'general_matrix_report';

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function gmt6EndOfDayIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999+06:00`).toISOString();
}

async function fetchAllTxnsUpToDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  warehouseIds: string[],
  endDate: string
) {
  if (warehouseIds.length === 0) return [];
  const allRows: any[] = [];
  const batchSize = 1000;
  const endIso = gmt6EndOfDayIso(endDate);
  let offset = 0;

  while (offset < 50000) {
    const { data, error } = await supabase
      .from('inventory_transactions')
      .select(
        'id, warehouse_id, product_id, transaction_type, quantity, remarks, transfer_id, created_at, stock_transfers(destination_type)'
      )
      .in('warehouse_id', warehouseIds)
      .lte('created_at', endIso)
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return allRows;
}

async function fetchAllDistsUpToDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  endDate: string
) {
  const allRows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 50000) {
    const { data, error } = await supabase
      .from('distributions')
      .select(
        'id, distribution_point_id, distribution_date, distribution_items(product_id, quantity, total_hh)'
      )
      .lte('distribution_date', endDate)
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return allRows;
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
    const mode = (req.nextUrl.searchParams.get('mode') || 'master').trim();

    // ১. ম্যাট্রিক্স ডেটা লোড (ট্রানজ্যাকশন ও ডিস্ট্রিবিউশন)
    if (mode === 'data') {
      const endDate = (req.nextUrl.searchParams.get('endDate') || getTodayGmt6())
        .split('T')[0]
        .trim();

      if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        return NextResponse.json({ error: 'Invalid endDate parameter.' }, { status: 400 });
      }

      const { data: dpRows, error: dpErr } = await supabase
        .from('distribution_points')
        .select('id, nfi_warehouse_id, lpg_warehouse_id');
      if (dpErr) throw dpErr;

      const whIdSet = new Set<string>();
      (dpRows || []).forEach((dp: any) => {
        if (dp.nfi_warehouse_id) whIdSet.add(String(dp.nfi_warehouse_id));
        if (dp.lpg_warehouse_id) whIdSet.add(String(dp.lpg_warehouse_id));
      });
      const connectedWhIds = Array.from(whIdSet);

      const [txns, dists] = await Promise.all([
        fetchAllTxnsUpToDate(supabase, connectedWhIds, endDate),
        fetchAllDistsUpToDate(supabase, endDate),
      ]);

      return NextResponse.json(
        {
          ok: true,
          txns,
          dists,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // ২. মাস্টার ডেটা + গ্লোবাল কনফিগারেশন লোড
    const [prodRes, dpRes, cfgRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, sort_order, status')
        .eq('status', 'Active')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('distribution_points')
        .select('id, name, code, nfi_warehouse_id, lpg_warehouse_id, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('report_builder_settings')
        .select('*')
        .eq('id', GLOBAL_CONFIG_ID)
        .maybeSingle(),
    ]);

    if (prodRes.error) throw prodRes.error;
    if (dpRes.error) throw dpRes.error;

    const todayGmt6 = getTodayGmt6();
    const monthStartGmt6 = `${todayGmt6.slice(0, 7)}-01`;

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        month_start_gmt6: monthStartGmt6,
        is_super_admin: auth.isSuperAdmin,
        products: prodRes.data || [],
        distribution_points: dpRes.data || [],
        config: cfgRes.data || null,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load General Matrix Report data.' },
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

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();
    const updatedBy = auth.userEmail || auth.userName || 'System';

    // ১. Report Settings সেভ (Common Master Password যাচাই বাধ্যতামূলক)
    if (action === 'save_report_settings') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const report_settings = {
        hideZeroes: Boolean(payload?.report_settings?.hideZeroes ?? true),
      };
      const product_columns =
        payload?.product_columns && typeof payload.product_columns === 'object'
          ? payload.product_columns
          : {};

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: GLOBAL_CONFIG_ID,
            report_settings,
            product_columns,
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'Report Data Settings verified & saved globally for all users!',
      });
    }

    // ২. Matrix Theme Colors সেভ
    if (action === 'save_theme') {
      const header_theme =
        payload?.header_theme && typeof payload.header_theme === 'object'
          ? payload.header_theme
          : {};
      const section_theme =
        payload?.section_theme && typeof payload.section_theme === 'object'
          ? payload.section_theme
          : {};

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: GLOBAL_CONFIG_ID,
            header_theme,
            section_theme,
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'Matrix theme colors saved globally for all users!',
      });
    }

    // ৩. DP Group Save / Delete
    if (action === 'save_dp_groups') {
      const dp_groups =
        payload?.dp_groups && typeof payload.dp_groups === 'object' ? payload.dp_groups : {};

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: GLOBAL_CONFIG_ID,
            dp_groups,
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'DP Group updated globally for all users!',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to save report configuration.' },
      { status: 500 }
    );
  }
}