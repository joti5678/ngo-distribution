import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import {
  buildGmt6SortableIso,
  getProductCatalogOrder,
  getTodayGmt6,
  isWarehousePermitted,
  resolveWarehouseAuth,
} from '@/lib/warehouseServer';

export const maxDuration = 60;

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

    // Optional lightweight live-stock lookup for Edit Modal capacity check
    const checkWh = (req.nextUrl.searchParams.get('checkWh') || '').trim();
    const checkProd = (req.nextUrl.searchParams.get('checkProd') || '').trim();
    if (checkWh && checkProd) {
      if (!isWarehousePermitted(auth, checkWh)) {
        return NextResponse.json(
          { error: 'Not authorized to view stock for this warehouse.' },
          { status: 403 }
        );
      }
      const { data: invRow, error: invErr } = await supabase
        .from('inventory')
        .select('quantity')
        .eq('warehouse_id', checkWh)
        .eq('product_id', checkProd)
        .order('last_updated', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (invErr) throw invErr;

      return NextResponse.json(
        { ok: true, current_stock: Math.max(0, Number(invRow?.quantity) || 0) },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          is_super_admin: false,
          no_wh_assigned: true,
          user_name: auth.userName,
          warehouses: [],
          inventory: [],
          damage_logs: [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    let whQuery = supabase
      .from('warehouses')
      .select('id, name, code')
      .order('name', { ascending: true });

    let invQuery = supabase
      .from('inventory')
      .select('id, warehouse_id, product_id, quantity, last_updated')
      .gt('quantity', 0);

    let logsQuery = supabase
      .from('inventory_transactions')
      .select(
        `
        *,
        warehouses (name, code),
        products (name, code, unit_type, product_type)
      `
      )
      .eq('transaction_type', 'DAMAGE')
      .order('created_at', { ascending: false })
      .limit(500);

    if (!auth.isSuperAdmin) {
      whQuery = whQuery.in('id', auth.assignedWhIds);
      invQuery = invQuery.in('warehouse_id', auth.assignedWhIds);
      logsQuery = logsQuery.in('warehouse_id', auth.assignedWhIds);
    }

    const [
      { data: warehouses, error: whErr },
      { data: rawProducts, error: prodErr },
      { data: invRows, error: invErr },
      { data: damageLogs, error: logErr },
    ] = await Promise.all([whQuery, supabase.from('products').select('*'), invQuery, logsQuery]);

    if (whErr) throw whErr;
    if (prodErr) throw prodErr;
    if (invErr) throw invErr;
    if (logErr) throw logErr;

    const prodById = new Map<
      string,
      {
        id: string;
        name: string;
        code: string;
        unit_type: string;
        product_type: string;
        sort_order: number;
      }
    >();
    for (const p of rawProducts || []) {
      prodById.set(p.id, {
        id: p.id,
        name: p.name || 'Unknown Product',
        code: p.code || '',
        unit_type: p.unit_type || 'pcs',
        product_type: p.product_type || 'NFI',
        sort_order: getProductCatalogOrder(p),
      });
    }

    // Order available stock strictly by Database Product Catalog sequence
    const inventory = (invRows || [])
      .map((row: any) => ({
        id: row.id,
        warehouse_id: row.warehouse_id,
        product_id: row.product_id,
        quantity: Math.max(0, Number(row.quantity) || 0),
        last_updated: row.last_updated || null,
        products: prodById.get(row.product_id) || {
          id: row.product_id,
          name: 'Unknown Product',
          code: '',
          unit_type: 'pcs',
          product_type: 'NFI',
          sort_order: 0,
        },
      }))
      .sort((a, b) => {
        const seqA = a.products.sort_order || 0;
        const seqB = b.products.sort_order || 0;
        if (seqA !== seqB) {
          if (seqA <= 0) return 1;
          if (seqB <= 0) return -1;
          return seqA - seqB;
        }
        return a.products.name.localeCompare(b.products.name);
      });

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        is_super_admin: auth.isSuperAdmin,
        no_wh_assigned: false,
        user_name: auth.userName,
        warehouses: warehouses || [],
        inventory,
        damage_logs: damageLogs || [],
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load gap & damage data.' },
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

    if (action === 'create') {
      const warehouseId = String(payload?.warehouse_id || '').trim();
      if (!warehouseId) {
        return NextResponse.json({ error: 'Affected warehouse is required.' }, { status: 400 });
      }
      if (!isWarehousePermitted(auth, warehouseId)) {
        return NextResponse.json(
          { error: 'You are not authorized to log gap/damage for this warehouse.' },
          { status: 403 }
        );
      }

      const items = Array.isArray(payload?.items)
        ? payload.items
            .map((i: any) => ({
              product_id: String(i.product_id || '').trim(),
              quantity: Math.floor(Number(i.quantity) || 0),
            }))
            .filter((i: any) => i.product_id && i.quantity > 0)
        : [];

      if (items.length === 0) {
        return NextResponse.json(
          { error: 'Add at least one item with loss quantity greater than 0.' },
          { status: 400 }
        );
      }

      const incidentType = String(payload?.incident_type || 'Damaged / Broken').trim();
      const reportedBy = String(payload?.reported_by || '').trim();
      const detailRemarks = String(payload?.remarks || '').trim();
      const reportInfo = reportedBy ? ` (Reported by: ${reportedBy})` : '';
      const finalRemarks = `[${incidentType}]${reportInfo}${
        detailRemarks ? ` - ${detailRemarks}` : ''
      }`.trim();

      const createdAtIso = buildGmt6SortableIso(payload?.entry_date);

      const { data, error } = await supabase.rpc('rpc_warehouse_damage_create', {
        p_payload: {
          client_request_id: payload?.client_request_id || null,
          warehouse_id: warehouseId,
          reference_no: payload?.reference_no ? String(payload.reference_no).trim() : null,
          remarks: finalRemarks,
          created_by: auth.userId,
          created_by_email: auth.userEmail,
          created_at: createdAtIso,
          items,
        },
      });

      if (error) {
        return NextResponse.json(
          { error: error.message || 'Failed to record gap/damage.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        data,
        message: data?.idempotent
          ? 'Duplicate submission prevented — gap/damage record was already saved.'
          : `Recorded ${data?.inserted_count || items.length} loss item(s) and deducted stock atomically.`,
      });
    }

    if (action === 'edit') {
      const txnId = String(payload?.transaction_id || '').trim();
      const newQty = Math.floor(Number(payload?.quantity) || 0);
      const newRemarks = String(payload?.remarks || '').trim();

      if (!txnId || newQty <= 0) {
        return NextResponse.json(
          { error: 'Valid transaction ID and quantity greater than 0 are required.' },
          { status: 400 }
        );
      }

      const { data: existing, error: findErr } = await supabase
        .from('inventory_transactions')
        .select('id, warehouse_id, transaction_type')
        .eq('id', txnId)
        .maybeSingle();

      if (findErr || !existing || existing.transaction_type !== 'DAMAGE') {
        return NextResponse.json({ error: 'Gap/Damage record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, existing.warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to edit records for this warehouse.' },
          { status: 403 }
        );
      }

      const { data, error } = await supabase.rpc('rpc_warehouse_damage_edit', {
        p_payload: {
          transaction_id: txnId,
          quantity: newQty,
          remarks: newRemarks || null,
          updated_by: auth.userId,
          updated_by_email: auth.userEmail,
        },
      });

      if (error) {
        return NextResponse.json(
          { error: error.message || 'Failed to update gap/damage record.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        data,
        message: 'Gap/Damage record updated and warehouse stock re-adjusted atomically.',
      });
    }

    if (action === 'revert') {
      const txnId = String(payload?.transaction_id || '').trim();
      if (!txnId) {
        return NextResponse.json({ error: 'Transaction ID is required.' }, { status: 400 });
      }

      const { data: existing, error: findErr } = await supabase
        .from('inventory_transactions')
        .select('id, warehouse_id, transaction_type')
        .eq('id', txnId)
        .maybeSingle();

      if (findErr || !existing || existing.transaction_type !== 'DAMAGE') {
        return NextResponse.json({ error: 'Gap/Damage record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, existing.warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to revert records for this warehouse.' },
          { status: 403 }
        );
      }

      const { data, error } = await supabase.rpc('rpc_warehouse_damage_revert', {
        p_payload: { transaction_id: txnId },
      });

      if (error) {
        return NextResponse.json(
          { error: error.message || 'Failed to revert record.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        data,
        message: 'Incident record deleted and deducted stock restored safely.',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Gap & Damage operation failed.' },
      { status: 500 }
    );
  }
}