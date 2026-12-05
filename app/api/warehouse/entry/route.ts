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

    const todayGmt6 = getTodayGmt6();

    if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          is_super_admin: false,
          no_wh_assigned: true,
          user_name: auth.userName,
          warehouses: [],
          products: [],
          partners: [],
          transactions: [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const supabase = getGdtAdminSupabase();

    let whQuery = supabase
      .from('warehouses')
      .select('id, name, code')
      .order('name', { ascending: true });

    let txnQuery = supabase
      .from('inventory_transactions')
      .select(
        `
        *,
        warehouses (name, code),
        products (name, code, unit_type, product_type),
        partners (name)
      `
      )
      .eq('transaction_type', 'IN')
      .is('transfer_id', null)
      .order('created_at', { ascending: false })
      .limit(600);

    if (!auth.isSuperAdmin) {
      whQuery = whQuery.in('id', auth.assignedWhIds);
      txnQuery = txnQuery.in('warehouse_id', auth.assignedWhIds);
    }

    const [
      { data: warehouses, error: whErr },
      { data: rawProducts, error: prodErr },
      { data: partners, error: partErr },
      { data: rawTxns, error: txnErr },
    ] = await Promise.all([
      whQuery,
      supabase.from('products').select('*'),
      supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
      txnQuery,
    ]);

    if (whErr) throw whErr;
    if (prodErr) throw prodErr;
    if (partErr) throw partErr;
    if (txnErr) throw txnErr;

    // Sort products strictly by Database Product Catalog sequence
    const products = (rawProducts || [])
      .map((p: any) => ({
        id: p.id,
        name: p.name || 'Unknown Product',
        code: p.code || '',
        unit_type: p.unit_type || 'pcs',
        product_type: p.product_type || 'NFI',
        sort_order: getProductCatalogOrder(p),
      }))
      .sort((a, b) => {
        if (a.sort_order !== b.sort_order) {
          if (a.sort_order <= 0) return 1;
          if (b.sort_order <= 0) return -1;
          return a.sort_order - b.sort_order;
        }
        return a.name.localeCompare(b.name);
      });

    // Exclude any legacy transfer-labeled rows while preserving entries with NULL remarks
    const transactions = (rawTxns || [])
      .filter((t: any) => !String(t.remarks || '').toLowerCase().includes('transfer'))
      .slice(0, 500);

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        is_super_admin: auth.isSuperAdmin,
        no_wh_assigned: false,
        user_name: auth.userName,
        warehouses: warehouses || [],
        products,
        partners: partners || [],
        transactions,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load stock entry data.' },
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
        return NextResponse.json({ error: 'Receiving warehouse is required.' }, { status: 400 });
      }
      if (!isWarehousePermitted(auth, warehouseId)) {
        return NextResponse.json(
          { error: 'You are not authorized to record stock for this warehouse.' },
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
          { error: 'Add at least one valid product with quantity greater than 0.' },
          { status: 400 }
        );
      }

      const sourceType = String(payload?.source_type || 'DONOR_PARTNER');
      const sourceLabel =
        sourceType === 'CONTINGENCY'
          ? 'Contingency Stock'
          : sourceType === 'BULK_ENTRY'
          ? 'Initial Bulk Entry'
          : 'Donor/Partner';

      const cleanRemarks = String(payload?.remarks || '').trim() || `Received via ${sourceLabel}`;
      const createdAtIso = buildGmt6SortableIso(payload?.entry_date);

      const { data, error } = await supabase.rpc('rpc_warehouse_entry_create', {
        p_payload: {
          client_request_id: payload?.client_request_id || null,
          warehouse_id: warehouseId,
          partner_id: sourceType === 'DONOR_PARTNER' ? payload?.partner_id || null : null,
          reference_no: payload?.reference_no || null,
          remarks: cleanRemarks,
          created_by: auth.userId,
          created_by_email: auth.userEmail,
          created_at: createdAtIso,
          items,
        },
      });

      if (error) {
        return NextResponse.json({ error: error.message || 'Stock entry failed.' }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        data,
        message: data?.idempotent
          ? 'Duplicate submission prevented — stock entry was already saved.'
          : `Successfully recorded ${data?.inserted_count || items.length} product(s) into warehouse stock.`,
      });
    }

    if (action === 'edit') {
      const txnId = String(payload?.transaction_id || '').trim();
      const newQty = Math.floor(Number(payload?.quantity) || 0);
      if (!txnId || newQty <= 0) {
        return NextResponse.json(
          { error: 'Valid transaction ID and quantity greater than 0 are required.' },
          { status: 400 }
        );
      }

      // Server-side ownership check before invoking atomic RPC
      const { data: existing, error: findErr } = await supabase
        .from('inventory_transactions')
        .select('id, warehouse_id, transaction_type, transfer_id')
        .eq('id', txnId)
        .maybeSingle();

      if (findErr || !existing) {
        return NextResponse.json({ error: 'Transaction record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, existing.warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to edit transactions for this warehouse.' },
          { status: 403 }
        );
      }

      const rpcPayload: Record<string, any> = {
        transaction_id: txnId,
        quantity: newQty,
        updated_by: auth.userId,
        updated_by_email: auth.userEmail,
      };
      if (payload && 'remarks' in payload) rpcPayload.remarks = payload.remarks;
      if (payload && 'reference_no' in payload) rpcPayload.reference_no = payload.reference_no;

      const { data, error } = await supabase.rpc('rpc_warehouse_entry_edit', {
        p_payload: rpcPayload,
      });

      if (error) {
        return NextResponse.json({ error: error.message || 'Edit failed.' }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        data,
        message: 'Entry quantity and warehouse stock updated atomically.',
      });
    }

    if (action === 'revert') {
      const txnId = String(payload?.transaction_id || '').trim();
      if (!txnId) {
        return NextResponse.json({ error: 'Transaction ID is required.' }, { status: 400 });
      }

      const { data: existing, error: findErr } = await supabase
        .from('inventory_transactions')
        .select('id, warehouse_id')
        .eq('id', txnId)
        .maybeSingle();

      if (findErr || !existing) {
        return NextResponse.json({ error: 'Transaction record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, existing.warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to revert transactions for this warehouse.' },
          { status: 403 }
        );
      }

      const { data, error } = await supabase.rpc('rpc_warehouse_entry_revert', {
        p_payload: { transaction_id: txnId },
      });

      if (error) {
        return NextResponse.json({ error: error.message || 'Revert failed.' }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        data,
        message: 'Entry deleted and warehouse stock reverted safely.',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Warehouse entry request failed.' },
      { status: 500 }
    );
  }
}