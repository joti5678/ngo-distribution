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

    // Optional lightweight live-capacity lookup when opening the Edit Transfer modal
    const editTransferId = (req.nextUrl.searchParams.get('editTransferId') || '').trim();
    if (editTransferId) {
      const { data: tr, error: trErr } = await supabase
        .from('stock_transfers')
        .select('id, from_warehouse_id, to_warehouse_id, destination_type, status')
        .eq('id', editTransferId)
        .maybeSingle();

      if (trErr || !tr) {
        return NextResponse.json({ error: 'Transfer record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, tr.from_warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to edit transfers from this warehouse.' },
          { status: 403 }
        );
      }

      const { data: items, error: itemErr } = await supabase
        .from('stock_transfer_items')
        .select('id, product_id, quantity, products(name, code, unit_type, product_type)')
        .eq('transfer_id', tr.id);

      if (itemErr) throw itemErr;

      const productIds = (items || []).map((i: any) => i.product_id).filter(Boolean);
      const sourceStockMap = new Map<string, number>();
      const destStockMap = new Map<string, number>();

      if (productIds.length > 0) {
        const invQueries: Promise<any>[] = [
          supabase
            .from('inventory')
            .select('product_id, quantity')
            .eq('warehouse_id', tr.from_warehouse_id)
            .in('product_id', productIds),
        ];

        if (tr.destination_type === 'WH' && tr.to_warehouse_id) {
          invQueries.push(
            supabase
              .from('inventory')
              .select('product_id, quantity')
              .eq('warehouse_id', tr.to_warehouse_id)
              .in('product_id', productIds)
          );
        }

        const [srcRes, dstRes] = await Promise.all(invQueries);
        if (srcRes?.error) throw srcRes.error;
        if (dstRes?.error) throw dstRes.error;

        for (const row of srcRes?.data || []) {
          sourceStockMap.set(
            row.product_id,
            (sourceStockMap.get(row.product_id) || 0) + Math.max(0, Number(row.quantity) || 0)
          );
        }
        for (const row of dstRes?.data || []) {
          destStockMap.set(
            row.product_id,
            (destStockMap.get(row.product_id) || 0) + Math.max(0, Number(row.quantity) || 0)
          );
        }
      }

      const mappedItems = (items || []).map((item: any) => {
        const prod = Array.isArray(item.products) ? item.products[0] : item.products;
        const origQty = Math.max(0, Number(item.quantity) || 0);
        const currentStock = sourceStockMap.get(item.product_id) || 0;
        const destStock =
          tr.destination_type === 'WH' && tr.to_warehouse_id
            ? destStockMap.get(item.product_id) || 0
            : null;
        return {
          id: item.id,
          product_id: item.product_id,
          quantity: origQty,
          original_qty: origQty,
          current_stock: currentStock,
          max_capacity: currentStock + origQty,
          dest_stock: destStock,
          products: prod || { name: 'Unknown', code: '-', unit_type: 'pcs', product_type: 'NFI' },
        };
      });

      return NextResponse.json(
        { ok: true, items: mappedItems },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // Non-admin with no assigned warehouses gets clean empty payload
    if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          is_super_admin: false,
          no_wh_assigned: true,
          user_name: auth.userName,
          warehouses: [],
          all_warehouses: [],
          partners: [],
          inventory: [],
          transfers: [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    let invQuery = supabase
      .from('inventory')
      .select('id, warehouse_id, product_id, quantity, last_updated')
      .gt('quantity', 0);

    let transferQuery = supabase
      .from('stock_transfers')
      .select(
        `
        *,
        stock_transfer_items (
          id, quantity, product_id,
          products (name, code, unit_type, product_type)
        )
      `
      )
      .order('created_at', { ascending: false })
      .limit(500);

    if (!auth.isSuperAdmin) {
      invQuery = invQuery.in('warehouse_id', auth.assignedWhIds);
      const idStr = auth.assignedWhIds.join(',');
      transferQuery = transferQuery.or(`from_warehouse_id.in.(${idStr}),to_warehouse_id.in.(${idStr})`);
    }

    const [
      { data: allWhs, error: whErr },
      { data: partners, error: partErr },
      { data: rawProducts, error: prodErr },
      { data: invRows, error: invErr },
      { data: transferRows, error: trErr },
    ] = await Promise.all([
      supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
      supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
      supabase.from('products').select('*'),
      invQuery,
      transferQuery,
    ]);

    if (whErr) throw whErr;
    if (partErr) throw partErr;
    if (prodErr) throw prodErr;
    if (invErr) throw invErr;
    if (trErr) throw trErr;

    const allWarehouses = allWhs || [];
    const assignedWarehouses = auth.isSuperAdmin
      ? allWarehouses
      : allWarehouses.filter((w: any) => auth.assignedWhIds.includes(String(w.id)));

    const whById = new Map<string, { id: string; name: string; code: string | null }>();
    for (const w of allWarehouses) {
      whById.set(w.id, { id: w.id, name: w.name, code: w.code || null });
    }

    const partnerById = new Map<string, { id: string; name: string; type: string | null }>();
    for (const p of partners || []) {
      partnerById.set(p.id, { id: p.id, name: p.name, type: p.type || null });
    }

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

    // Order available source stock strictly by Database Product Catalog sequence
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

    const transfers = (transferRows || []).map((t: any) => ({
      ...t,
      can_manage: auth.isSuperAdmin || auth.assignedWhIds.includes(String(t.from_warehouse_id)),
      from_warehouse: whById.get(t.from_warehouse_id) || null,
      to_warehouse: t.to_warehouse_id ? whById.get(t.to_warehouse_id) || null : null,
      to_partner: t.to_partner_id ? partnerById.get(t.to_partner_id) || null : null,
    }));

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        is_super_admin: auth.isSuperAdmin,
        no_wh_assigned: false,
        user_name: auth.userName,
        warehouses: assignedWarehouses,
        all_warehouses: allWarehouses,
        partners: partners || [],
        inventory,
        transfers,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load transfer module data.' },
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
      const fromWhId = String(payload?.from_warehouse_id || '').trim();
      const destType = String(payload?.destination_type || 'WH').trim().toUpperCase();
      const toWhId = destType === 'WH' ? String(payload?.to_warehouse_id || '').trim() : null;
      const toPartnerId =
        destType === 'PARTNER' ? String(payload?.to_partner_id || '').trim() : null;

      if (!fromWhId) {
        return NextResponse.json({ error: 'Source warehouse is required.' }, { status: 400 });
      }
      if (!isWarehousePermitted(auth, fromWhId)) {
        return NextResponse.json(
          { error: 'You are not authorized to issue transfers from this source warehouse.' },
          { status: 403 }
        );
      }
      if (destType === 'WH' && !toWhId) {
        return NextResponse.json({ error: 'Destination warehouse is required.' }, { status: 400 });
      }
      if (destType === 'WH' && toWhId === fromWhId) {
        return NextResponse.json(
          { error: 'Source and destination warehouse cannot be the same.' },
          { status: 400 }
        );
      }
      if (destType === 'PARTNER' && !toPartnerId) {
        return NextResponse.json({ error: 'Target partner is required.' }, { status: 400 });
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
          { error: 'Add at least one item with quantity greater than 0.' },
          { status: 400 }
        );
      }

      const transferDate = String(payload?.transfer_date || '').split('T')[0].trim() || getTodayGmt6();
      const createdAtIso = buildGmt6SortableIso(transferDate);

      const { data, error } = await supabase.rpc('rpc_warehouse_transfer_create', {
        p_payload: {
          client_request_id: payload?.client_request_id || null,
          from_warehouse_id: fromWhId,
          destination_type: destType,
          to_warehouse_id: toWhId,
          to_partner_id: toPartnerId,
          transfer_date: transferDate,
          created_at: createdAtIso,
          reference_no: payload?.reference_no ? String(payload.reference_no).trim() : null,
          remarks: payload?.remarks ? String(payload.remarks).trim() : null,
          created_by: auth.userId,
          created_by_email: auth.userEmail,
          items,
        },
      });

      if (error) {
        return NextResponse.json({ error: error.message || 'Transfer failed.' }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        data,
        message: data?.idempotent
          ? `Duplicate submission prevented — ${data?.txn_code || 'transfer'} was already completed.`
          : `Transfer completed atomically! System ID: ${data?.txn_code || ''}`,
      });
    }

    if (action === 'edit') {
      const transferId = String(payload?.transfer_id || '').trim();
      if (!transferId) {
        return NextResponse.json({ error: 'Transfer ID is required.' }, { status: 400 });
      }

      const { data: existing, error: findErr } = await supabase
        .from('stock_transfers')
        .select('id, from_warehouse_id, status')
        .eq('id', transferId)
        .maybeSingle();

      if (findErr || !existing) {
        return NextResponse.json({ error: 'Transfer record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, existing.from_warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to edit transfers from this source warehouse.' },
          { status: 403 }
        );
      }

      const items = Array.isArray(payload?.items)
        ? payload.items
            .map((i: any) => ({
              id: String(i.id || '').trim(),
              quantity: Math.floor(Number(i.quantity) || 0),
            }))
            .filter((i: any) => i.id && i.quantity > 0)
        : [];

      if (items.length === 0) {
        return NextResponse.json(
          { error: 'All transfer items must have a valid quantity greater than 0.' },
          { status: 400 }
        );
      }

      const editDate = String(payload?.transfer_date || '').split('T')[0].trim() || getTodayGmt6();
      const editTsIso = buildGmt6SortableIso(editDate);

      const { data, error } = await supabase.rpc('rpc_warehouse_transfer_edit', {
        p_payload: {
          transfer_id: transferId,
          transfer_date: editDate,
          created_at: editTsIso,
          remarks: payload?.remarks !== undefined ? String(payload.remarks || '').trim() : null,
          updated_by: auth.userId,
          updated_by_email: auth.userEmail,
          items,
        },
      });

      if (error) {
        return NextResponse.json(
          { error: error.message || 'Failed to update transfer.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        data,
        message: 'Transfer updated and stock re-adjusted atomically at both warehouses.',
      });
    }

    if (action === 'cancel') {
      const transferId = String(payload?.transfer_id || '').trim();
      if (!transferId) {
        return NextResponse.json({ error: 'Transfer ID is required.' }, { status: 400 });
      }

      const { data: existing, error: findErr } = await supabase
        .from('stock_transfers')
        .select('id, from_warehouse_id, status')
        .eq('id', transferId)
        .maybeSingle();

      if (findErr || !existing) {
        return NextResponse.json({ error: 'Transfer record not found.' }, { status: 404 });
      }
      if (!isWarehousePermitted(auth, existing.from_warehouse_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to cancel transfers from this source warehouse.' },
          { status: 403 }
        );
      }

      const { data, error } = await supabase.rpc('rpc_warehouse_transfer_cancel', {
        p_payload: {
          transfer_id: transferId,
          updated_by: auth.userId,
          updated_by_email: auth.userEmail,
        },
      });

      if (error) {
        return NextResponse.json(
          { error: error.message || 'Failed to cancel and revert transfer.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        data,
        message: 'Transfer cancelled and stock reverted safely back to source warehouse.',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Transfer operation failed.' },
      { status: 500 }
    );
  }
}