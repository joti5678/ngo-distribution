import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import {
  buildGmt6SortableIso,
  getProductCatalogOrder,
  getTodayGmt6,
  isWarehousePermitted,
  resolveWarehouseAuth,
} from '@/lib/warehouseServer';

export const maxDuration = 60;

interface WhLookupRow {
  name: string;
  code: string | null;
}

interface ProdLookupRow {
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type: string | null;
}

async function fetchLiveInventoryQty(
  warehouseId: string,
  productId: string
): Promise<number> {
  const supabase = getGdtAdminSupabase();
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

    let archiveQuery = supabase
      .from('system_deleted_archive')
      .select('*')
      .eq('module_type', 'WAREHOUSE_ENTRY')
      .order('deleted_at', { ascending: false })
      .limit(250);

    if (!auth.isSuperAdmin) {
      whQuery = whQuery.in('id', auth.assignedWhIds);
      txnQuery = txnQuery.in('warehouse_id', auth.assignedWhIds);
      archiveQuery = archiveQuery.in('warehouse_id', auth.assignedWhIds);
    }

    const [
      { data: warehouses, error: whErr },
      { data: rawProducts, error: prodErr },
      { data: partners, error: partErr },
      { data: rawTxns, error: txnErr },
      archiveRes,
    ] = await Promise.all([
      whQuery,
      supabase.from('products').select('*'),
      supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
      txnQuery,
      archiveQuery,
    ]);

    if (whErr) throw whErr;
    if (prodErr) throw prodErr;
    if (partErr) throw partErr;
    if (txnErr) throw txnErr;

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

    const whById: Record<string, WhLookupRow> = {};
    for (const w of warehouses || []) {
      whById[String(w.id)] = { name: w.name, code: w.code || null };
    }

    const prodById: Record<string, ProdLookupRow> = {};
    for (const p of products) {
      prodById[String(p.id)] = {
        name: p.name,
        code: p.code || null,
        unit_type: p.unit_type || 'pcs',
        product_type: p.product_type || 'NFI',
      };
    }

    const partnerById: Record<string, { name: string }> = {};
    for (const pt of partners || []) {
      partnerById[String(pt.id)] = { name: pt.name };
    }

    const activeRaw = (rawTxns || [])
      .filter((t: any) => !String(t.remarks || '').toLowerCase().includes('transfer'))
      .slice(0, 500);

    const balanceByTxnId: Record<string, number> = {};
    const activeIds: string[] = activeRaw.map((t: any) => String(t.id || '')).filter(Boolean);
    if (activeIds.length > 0) {
      try {
        const { data: balRows, error: balErr } = await supabase
          .from('warehouse_txn_balances')
          .select('txn_id, balance_after')
          .in('txn_id', activeIds);
        if (!balErr && Array.isArray(balRows)) {
          for (const br of balRows) {
            balanceByTxnId[String(br.txn_id)] = Number(br.balance_after);
          }
        }
      } catch {
        // ignore if side table not created yet
      }
    }

    const activeTransactions = activeRaw.map((t: any) => ({
      ...t,
      status: 'Completed',
      balance_after:
        Object.prototype.hasOwnProperty.call(balanceByTxnId, String(t.id))
          ? balanceByTxnId[String(t.id)]
          : null,
      cancelled_at: null,
      cancelled_by_email: null,
    }));

    const archivedRows = !archiveRes.error && Array.isArray(archiveRes.data) ? archiveRes.data : [];
    const cancelledTransactions = archivedRows.map((a: any) => {
      const snap = a.snapshot && typeof a.snapshot === 'object' ? a.snapshot : {};
      return {
        id: a.original_id || a.id,
        archive_id: a.id,
        warehouse_id: a.warehouse_id,
        product_id: a.product_id,
        partner_id: a.partner_id || null,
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
        warehouses: snap.warehouses || whById[String(a.warehouse_id)] || null,
        products: snap.products || prodById[String(a.product_id)] || null,
        partners:
          snap.partners || (a.partner_id ? partnerById[String(a.partner_id)] || null : null),
      };
    });

    const combinedTransactions = [...activeTransactions, ...cancelledTransactions]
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
        products,
        partners: partners || [],
        transactions: combinedTransactions,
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
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    // Admin Master Password verification for Initial Bulk Entry
    if (action === 'verify_initial_bulk_password') {
      const candidatePwd = String(masterPassword || payload?.master_password || '').trim();
      if (!candidatePwd) {
        return NextResponse.json(
          { error: 'Common Master Password is required.' },
          { status: 400 }
        );
      }

      const validPwd = await verifyGlobalMasterPassword(candidatePwd);
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Admin authorization required.' },
          { status: 403 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: 'Initial Bulk Entry unlocked with Admin Master Password.',
      });
    }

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

      const sourceType = String(payload?.source_type || 'DONOR_PARTNER');
      const partnerId = String(payload?.partner_id || '').trim();

      if (sourceType === 'DONOR_PARTNER' && !partnerId) {
        return NextResponse.json(
          { error: 'Please select a Donor / Partner before saving stock.' },
          { status: 400 }
        );
      }

      if (sourceType === 'BULK_ENTRY') {
        const candidatePwd = String(masterPassword || payload?.master_password || '').trim();
        const validPwd = await verifyGlobalMasterPassword(candidatePwd);
        if (!validPwd) {
          return NextResponse.json(
            {
              error:
                'Common Master Password verification failed! Only Admin can submit Initial Bulk Entry.',
            },
            { status: 403 }
          );
        }
      }

      const items: { product_id: string; quantity: number }[] = Array.isArray(payload?.items)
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
          partner_id: sourceType === 'DONOR_PARTNER' ? partnerId : null,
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

      const finalStocks: Record<string, number> = {};
      if (!data?.idempotent) {
        try {
          const prodIds: string[] = Array.from(new Set(items.map((i) => i.product_id)));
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
              .eq('transaction_type', 'IN')
              .eq('created_at', createdAtIso)
              .in('product_id', prodIds),
          ]);

          for (const row of invRows || []) {
            finalStocks[String(row.product_id)] = Math.max(0, Number(row.quantity) || 0);
          }

          if (Array.isArray(recentRows) && recentRows.length > 0) {
            const balUpserts = recentRows.map((r: any) => ({
              txn_id: r.id,
              module_type: 'ENTRY',
              balance_after: finalStocks[String(r.product_id)] ?? 0,
              updated_at: new Date().toISOString(),
            }));
            await supabase
              .from('warehouse_txn_balances')
              .upsert(balUpserts, { onConflict: 'txn_id' });
          }
        } catch {
          // Side-table snapshot failure must never fail a committed stock entry
        }
      }

      return NextResponse.json({
        ok: true,
        data,
        final_stocks: finalStocks,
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

      const { data: existing, error: findErr } = await supabase
        .from('inventory_transactions')
        .select(
          'id, warehouse_id, product_id, quantity, remarks, reference_no, transaction_type, transfer_id'
        )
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

      const finalStock = await fetchLiveInventoryQty(existing.warehouse_id, existing.product_id);

      try {
        await supabase.from('warehouse_txn_balances').upsert(
          {
            txn_id: txnId,
            module_type: 'ENTRY',
            balance_after: finalStock,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'txn_id' }
        );
      } catch {
        // ignore side-table errors
      }

      const oldQty = Number(existing.quantity) || 0;
      return NextResponse.json({
        ok: true,
        data,
        old_quantity: oldQty,
        new_quantity: newQty,
        delta: newQty - oldQty,
        balance_after: finalStock,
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
        .select(
          `
          *,
          warehouses (name, code),
          products (name, code, unit_type, product_type),
          partners (name)
        `
        )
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

      const finalStock = await fetchLiveInventoryQty(existing.warehouse_id, existing.product_id);

      try {
        await Promise.all([
          supabase.from('system_deleted_archive').insert({
            module_type: 'WAREHOUSE_ENTRY',
            original_id: existing.id,
            warehouse_id: existing.warehouse_id,
            product_id: existing.product_id,
            partner_id: existing.partner_id || null,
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
              partners: existing.partners || null,
            },
          }),
          supabase.from('warehouse_txn_balances').delete().eq('txn_id', txnId),
        ]);
      } catch {
        // Archive failure should not undo a committed stock revert
      }

      return NextResponse.json({
        ok: true,
        data,
        reverted_quantity: Number(existing.quantity) || 0,
        balance_after: finalStock,
        message: 'Entry cancelled, archived for reference, and warehouse stock reverted safely.',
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