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

async function fetchLiveInventoryQty(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  warehouseId: string,
  productId: string
): Promise<number> {
  const { data } = await supabase
    .from('inventory')
    .select('quantity')
    .eq('warehouse_id', warehouseId)
    .eq('product_id', productId)
    .order('last_updated', { ascending: false })
    .limit(1)
    .maybeSingle();
  return Math.max(0, Number(data?.quantity) || 0);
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
      const currQty = await fetchLiveInventoryQty(supabase, checkWh, checkProd);
      return NextResponse.json(
        { ok: true, current_stock: currQty },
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

    let archiveQuery = supabase
      .from('system_deleted_archive')
      .select('*')
      .eq('module_type', 'WAREHOUSE_DAMAGE')
      .order('deleted_at', { ascending: false })
      .limit(250);

    if (!auth.isSuperAdmin) {
      whQuery = whQuery.in('id', auth.assignedWhIds);
      invQuery = invQuery.in('warehouse_id', auth.assignedWhIds);
      logsQuery = logsQuery.in('warehouse_id', auth.assignedWhIds);
      archiveQuery = archiveQuery.in('warehouse_id', auth.assignedWhIds);
    }

    const [
      { data: warehouses, error: whErr },
      { data: rawProducts, error: prodErr },
      { data: invRows, error: invErr },
      { data: damageLogs, error: logErr },
      archiveRes,
    ] = await Promise.all([
      whQuery,
      supabase.from('products').select('*'),
      invQuery,
      logsQuery,
      archiveQuery,
    ]);

    if (whErr) throw whErr;
    if (prodErr) throw prodErr;
    if (invErr) throw invErr;
    if (logErr) throw logErr;

    const whById = new Map<string, { name: string; code: string | null }>();
    for (const w of warehouses || []) {
      whById.set(w.id, { name: w.name, code: w.code || null });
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

    // Fetch saved Final Stock balances from side table
    const activeRaw = damageLogs || [];
    const balanceByTxnId = new Map<string, number>();
    const activeIds = activeRaw.map((t: any) => t.id).filter(Boolean);
    if (activeIds.length > 0) {
      try {
        const { data: balRows, error: balErr } = await supabase
          .from('warehouse_txn_balances')
          .select('txn_id, balance_after')
          .in('txn_id', activeIds);
        if (!balErr && Array.isArray(balRows)) {
          for (const br of balRows) {
            balanceByTxnId.set(String(br.txn_id), Number(br.balance_after));
          }
        }
      } catch {
        // Ignore if side table not yet populated
      }
    }

    const activeLogs = activeRaw.map((t: any) => ({
      ...t,
      status: 'Completed',
      balance_after: balanceByTxnId.has(String(t.id))
        ? balanceByTxnId.get(String(t.id))
        : null,
      cancelled_at: null,
      cancelled_by_email: null,
    }));

    const archivedRows =
      !archiveRes.error && Array.isArray(archiveRes.data) ? archiveRes.data : [];
    const cancelledLogs = archivedRows.map((a: any) => {
      const snap = a.snapshot && typeof a.snapshot === 'object' ? a.snapshot : {};
      const prodMeta = prodById.get(a.product_id);
      return {
        id: a.original_id || a.id,
        archive_id: a.id,
        warehouse_id: a.warehouse_id,
        product_id: a.product_id,
        quantity: Number(a.quantity) || 0,
        reference_no: a.reference_no || null,
        remarks: a.remarks || null,
        created_at: a.original_created_at || a.deleted_at,
        created_by_email: a.original_created_by_email || null,
        updated_at: a.deleted_at,
        updated_by_email: a.deleted_by_email || null,
        status: 'Cancelled',
        balance_after:
          a.balance_after !== null && a.balance_after !== undefined
            ? Number(a.balance_after)
            : null,
        cancelled_at: a.deleted_at,
        cancelled_by_email: a.deleted_by_email || null,
        warehouses: snap.warehouses || whById.get(a.warehouse_id) || null,
        products:
          snap.products ||
          (prodMeta
            ? {
                name: prodMeta.name,
                code: prodMeta.code || null,
                unit_type: prodMeta.unit_type || 'pcs',
                product_type: prodMeta.product_type || 'NFI',
              }
            : null),
      };
    });

    const combinedLogs = [...activeLogs, ...cancelledLogs]
      .sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      )
      .slice(0, 650);

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        is_super_admin: auth.isSuperAdmin,
        no_wh_assigned: false,
        user_name: auth.userName,
        warehouses: warehouses || [],
        inventory,
        damage_logs: combinedLogs,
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

      // Snapshot post-deduction Final Stock into warehouse_txn_balances side table
      const finalStocks: Record<string, number> = {};
      if (!data?.idempotent) {
        try {
          const prodIds = Array.from(new Set(items.map((i: any) => i.product_id)));
          const [{ data: invRows }, { data: recentRows }] = await Promise.all([
            supabase
              .from('inventory')
              .select('product_id, quantity')
              .eq('warehouse_id', warehouseId)
              .in('product_id', prodIds),
            supabase
              .from('inventory_transactions')
              .select('id, product_id')
              .eq('warehouse_id', warehouseId)
              .eq('transaction_type', 'DAMAGE')
              .eq('created_at', createdAtIso)
              .in('product_id', prodIds),
          ]);

          for (const row of invRows || []) {
            finalStocks[String(row.product_id)] = Math.max(0, Number(row.quantity) || 0);
          }

          if (Array.isArray(recentRows) && recentRows.length > 0) {
            const balUpserts = recentRows.map((r: any) => ({
              txn_id: r.id,
              module_type: 'DAMAGE',
              balance_after: finalStocks[String(r.product_id)] ?? 0,
              updated_at: new Date().toISOString(),
            }));
            await supabase
              .from('warehouse_txn_balances')
              .upsert(balUpserts, { onConflict: 'txn_id' });
          }
        } catch {
          // Side-table snapshot error must never fail a committed deduction
        }
      }

      return NextResponse.json({
        ok: true,
        data,
        final_stocks: finalStocks,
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
        .select('id, warehouse_id, product_id, quantity, remarks, transaction_type')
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

      const finalStock = await fetchLiveInventoryQty(
        supabase,
        existing.warehouse_id,
        existing.product_id
      );

      try {
        await supabase.from('warehouse_txn_balances').upsert(
          {
            txn_id: txnId,
            module_type: 'DAMAGE',
            balance_after: finalStock,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'txn_id' }
        );
      } catch {
        // ignore side-table snapshot errors
      }

      const oldQty = Number(existing.quantity) || 0;
      return NextResponse.json({
        ok: true,
        data,
        old_quantity: oldQty,
        new_quantity: newQty,
        // Loss increased => stock decreased (-); Loss decreased => stock restored (+)
        stock_delta: oldQty - newQty,
        balance_after: finalStock,
        message: 'Gap/Damage record updated and warehouse stock re-adjusted atomically.',
      });
    }

    if (action === 'revert') {
      const txnId = String(payload?.transaction_id || '').trim();
      if (!txnId) {
        return NextResponse.json({ error: 'Transaction ID is required.' }, { status: 400 });
      }

      // Snapshot full details BEFORE reverting so we can archive cleanly
      const { data: existing, error: findErr } = await supabase
        .from('inventory_transactions')
        .select(
          `
          *,
          warehouses (name, code),
          products (name, code, unit_type, product_type)
        `
        )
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

      const finalStock = await fetchLiveInventoryQty(
        supabase,
        existing.warehouse_id,
        existing.product_id
      );

      // Archive into separate system_deleted_archive table (keeps inventory_transactions 100% clean)
      try {
        await Promise.all([
          supabase.from('system_deleted_archive').insert({
            module_type: 'WAREHOUSE_DAMAGE',
            original_id: existing.id,
            warehouse_id: existing.warehouse_id,
            product_id: existing.product_id,
            quantity: Number(existing.quantity) || 0,
            balance_after: finalStock,
            reference_no: existing.reference_no || null,
            remarks: existing.remarks || null,
            original_date: existing.created_at
              ? String(existing.created_at).split('T')[0]
              : getTodayGmt6(),
            original_created_at: existing.created_at,
            original_created_by_email: existing.created_by_email || null,
            deleted_by: auth.userId,
            deleted_by_email: auth.userEmail || null,
            snapshot: {
              warehouses: existing.warehouses || null,
              products: existing.products || null,
            },
          }),
          supabase.from('warehouse_txn_balances').delete().eq('txn_id', txnId),
        ]);
      } catch {
        // Archive error must never fail a committed stock restore
      }

      return NextResponse.json({
        ok: true,
        data,
        restored_quantity: Number(existing.quantity) || 0,
        balance_after: finalStock,
        message: 'Incident record cancelled, archived for reference, and stock restored safely.',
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