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

type StockMap = Record<string, number>;

interface WarehouseLiteRow {
  id: string;
  name: string;
  code: string | null;
}

interface PartnerLiteRow {
  id: string;
  name: string;
  type: string | null;
}

interface ProductMetaRow {
  id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
  sort_order: number;
}

interface ItemBalanceRow {
  source_balance_after: number | null;
  dest_balance_after: number | null;
}

async function fetchWarehouseStockMap(
  warehouseId: string,
  productIds: string[]
): Promise<StockMap> {
  const map: StockMap = {};
  if (!warehouseId || productIds.length === 0) return map;

  const supabase = getGdtAdminSupabase();
  const { data } = await supabase
    .from('inventory')
    .select('product_id, quantity')
    .eq('warehouse_id', warehouseId)
    .in('product_id', productIds);

  for (const row of data || []) {
    const pid = String(row.product_id);
    map[pid] = (map[pid] || 0) + Math.max(0, Number(row.quantity) || 0);
  }
  return map;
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

      const productIds: string[] = (items || [])
        .map((i: any) => String(i.product_id || ''))
        .filter(Boolean);
      const sourceStockMap: StockMap = {};
      const destStockMap: StockMap = {};

      if (productIds.length > 0) {
        const srcPromise = supabase
          .from('inventory')
          .select('product_id, quantity')
          .eq('warehouse_id', tr.from_warehouse_id)
          .in('product_id', productIds);

        const dstPromise =
          tr.destination_type === 'WH' && tr.to_warehouse_id
            ? supabase
                .from('inventory')
                .select('product_id, quantity')
                .eq('warehouse_id', tr.to_warehouse_id)
                .in('product_id', productIds)
            : Promise.resolve({ data: [], error: null });

        const [srcRes, dstRes] = await Promise.all([srcPromise, dstPromise]);
        if (srcRes.error) throw srcRes.error;
        if (dstRes.error) throw dstRes.error;

        for (const row of srcRes.data || []) {
          const pid = String(row.product_id);
          sourceStockMap[pid] =
            (sourceStockMap[pid] || 0) + Math.max(0, Number(row.quantity) || 0);
        }
        for (const row of dstRes.data || []) {
          const pid = String(row.product_id);
          destStockMap[pid] = (destStockMap[pid] || 0) + Math.max(0, Number(row.quantity) || 0);
        }
      }

      const mappedItems = (items || []).map((item: any) => {
        const prod = Array.isArray(item.products) ? item.products[0] : item.products;
        const pid = String(item.product_id);
        const origQty = Math.max(0, Number(item.quantity) || 0);
        const currentStock = sourceStockMap[pid] || 0;
        const destStock =
          tr.destination_type === 'WH' && tr.to_warehouse_id ? destStockMap[pid] || 0 : null;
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
      transferQuery = transferQuery.or(
        `from_warehouse_id.in.(${idStr}),to_warehouse_id.in.(${idStr})`
      );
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

    const whById: Record<string, WarehouseLiteRow> = {};
    for (const w of allWarehouses) {
      whById[String(w.id)] = { id: w.id, name: w.name, code: w.code || null };
    }

    const partnerById: Record<string, PartnerLiteRow> = {};
    for (const p of partners || []) {
      partnerById[String(p.id)] = { id: p.id, name: p.name, type: p.type || null };
    }

    const prodById: Record<string, ProductMetaRow> = {};
    for (const p of rawProducts || []) {
      prodById[String(p.id)] = {
        id: p.id,
        name: p.name || 'Unknown Product',
        code: p.code || '',
        unit_type: p.unit_type || 'pcs',
        product_type: p.product_type || 'NFI',
        sort_order: getProductCatalogOrder(p),
      };
    }

    // Lookup saved Final Stock snapshots for transfer items from side table
    const allTransferItemIds: string[] = [];
    for (const t of transferRows || []) {
      for (const it of t.stock_transfer_items || []) {
        if (it?.id) allTransferItemIds.push(String(it.id));
      }
    }

    const balByItemId: Record<string, ItemBalanceRow> = {};
    if (allTransferItemIds.length > 0) {
      try {
        const { data: balRows, error: balErr } = await supabase
          .from('warehouse_txn_balances')
          .select('txn_id, balance_after, dest_balance_after')
          .in('txn_id', allTransferItemIds);
        if (!balErr && Array.isArray(balRows)) {
          for (const br of balRows) {
            balByItemId[String(br.txn_id)] = {
              source_balance_after:
                br.balance_after !== null && br.balance_after !== undefined
                  ? Number(br.balance_after)
                  : null,
              dest_balance_after:
                br.dest_balance_after !== null && br.dest_balance_after !== undefined
                  ? Number(br.dest_balance_after)
                  : null,
            };
          }
        }
      } catch {
        // Ignore if side table has no rows yet
      }
    }

    // Order available source stock strictly by Database Product Catalog sequence
    const inventory = (invRows || [])
      .map((row: any) => ({
        id: row.id,
        warehouse_id: row.warehouse_id,
        product_id: row.product_id,
        quantity: Math.max(0, Number(row.quantity) || 0),
        last_updated: row.last_updated || null,
        products: prodById[String(row.product_id)] || {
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
      from_warehouse: whById[String(t.from_warehouse_id)] || null,
      to_warehouse: t.to_warehouse_id ? whById[String(t.to_warehouse_id)] || null : null,
      to_partner: t.to_partner_id ? partnerById[String(t.to_partner_id)] || null : null,
      stock_transfer_items: (t.stock_transfer_items || []).map((it: any) => {
        const bal = balByItemId[String(it.id)];
        return {
          ...it,
          source_balance_after: bal ? bal.source_balance_after : null,
          dest_balance_after: bal ? bal.dest_balance_after : null,
        };
      }),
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
          { error: 'Add at least one item with quantity greater than 0.' },
          { status: 400 }
        );
      }

      const transferDate =
        String(payload?.transfer_date || '').split('T')[0].trim() || getTodayGmt6();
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

      // Record post-transfer Final Stock into warehouse_txn_balances side table
      const sourceFinalStocks: StockMap = {};
      const destFinalStocks: StockMap = {};

      if (!data?.idempotent) {
        try {
          const prodIds: string[] = Array.from(new Set(items.map((i) => i.product_id)));
          const [srcMap, dstMap] = await Promise.all([
            fetchWarehouseStockMap(fromWhId, prodIds),
            destType === 'WH' && toWhId
              ? fetchWarehouseStockMap(toWhId, prodIds)
              : Promise.resolve({} as StockMap),
          ]);

          for (const pid of prodIds) {
            sourceFinalStocks[pid] = srcMap[pid] ?? 0;
            if (destType === 'WH' && toWhId) {
              destFinalStocks[pid] = dstMap[pid] ?? 0;
            }
          }

          let transferId: string | null = data?.transfer_id || data?.id || null;
          if (!transferId) {
            const { data: latestTr } = await supabase
              .from('stock_transfers')
              .select('id')
              .eq('from_warehouse_id', fromWhId)
              .eq('created_at', createdAtIso)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            transferId = latestTr?.id || null;
          }

          if (transferId) {
            const { data: trItems } = await supabase
              .from('stock_transfer_items')
              .select('id, product_id')
              .eq('transfer_id', transferId);

            if (Array.isArray(trItems) && trItems.length > 0) {
              const upserts = trItems.map((it: any) => ({
                txn_id: it.id,
                module_type: 'TRANSFER_ITEM',
                balance_after: sourceFinalStocks[String(it.product_id)] ?? 0,
                dest_balance_after:
                  destType === 'WH' && toWhId
                    ? destFinalStocks[String(it.product_id)] ?? 0
                    : null,
                updated_at: new Date().toISOString(),
              }));
              await supabase
                .from('warehouse_txn_balances')
                .upsert(upserts, { onConflict: 'txn_id' });
            }
          }
        } catch {
          // Side-table snapshot error must never fail a committed transfer
        }
      }

      return NextResponse.json({
        ok: true,
        data,
        final_stocks: {
          source: sourceFinalStocks,
          dest: destFinalStocks,
        },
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
        .select(
          `
          id, from_warehouse_id, to_warehouse_id, destination_type, status,
          stock_transfer_items (
            id, product_id, quantity,
            products (name, code, unit_type)
          )
        `
        )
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

      const items: { id: string; quantity: number }[] = Array.isArray(payload?.items)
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

      const editDate =
        String(payload?.transfer_date || '').split('T')[0].trim() || getTodayGmt6();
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

      const prevItems: any[] = Array.isArray(existing.stock_transfer_items)
        ? existing.stock_transfer_items
        : [];
      const newQtyByItemId: StockMap = {};
      for (const it of items) {
        newQtyByItemId[it.id] = it.quantity;
      }

      const rawProdIds: string[] = prevItems
        .map((pi: any) => String(pi.product_id || ''))
        .filter(Boolean);
      const prodIds: string[] = Array.from(new Set(rawProdIds));
      const isWhDest = existing.destination_type === 'WH' && Boolean(existing.to_warehouse_id);

      const [srcMap, dstMap] = await Promise.all([
        fetchWarehouseStockMap(existing.from_warehouse_id, prodIds),
        isWhDest
          ? fetchWarehouseStockMap(existing.to_warehouse_id!, prodIds)
          : Promise.resolve({} as StockMap),
      ]);

      const changes = prevItems.map((pi: any) => {
        const prod = Array.isArray(pi.products) ? pi.products[0] : pi.products;
        const oldQty = Math.max(0, Number(pi.quantity) || 0);
        const itemId = String(pi.id);
        const newQty = newQtyByItemId[itemId] ?? oldQty;
        const pid = String(pi.product_id);
        return {
          item_id: pi.id,
          product_id: pid,
          item_name: prod?.name || 'Product',
          item_code: prod?.code || null,
          unit: prod?.unit_type || 'pcs',
          old_qty: oldQty,
          new_qty: newQty,
          source_final_stock: srcMap[pid] ?? 0,
          dest_final_stock: isWhDest ? dstMap[pid] ?? 0 : null,
        };
      });

      try {
        if (changes.length > 0) {
          await supabase.from('warehouse_txn_balances').upsert(
            changes.map((c) => ({
              txn_id: c.item_id,
              module_type: 'TRANSFER_ITEM',
              balance_after: c.source_final_stock,
              dest_balance_after: c.dest_final_stock,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: 'txn_id' }
          );
        }
      } catch {
        // ignore side-table snapshot errors
      }

      return NextResponse.json({
        ok: true,
        data,
        changes,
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
        .select(
          `
          id, from_warehouse_id, to_warehouse_id, destination_type, status,
          stock_transfer_items (
            id, product_id, quantity,
            products (name, code, unit_type)
          )
        `
        )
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

      const prevItems: any[] = Array.isArray(existing.stock_transfer_items)
        ? existing.stock_transfer_items
        : [];
      const rawProdIds: string[] = prevItems
        .map((pi: any) => String(pi.product_id || ''))
        .filter(Boolean);
      const prodIds: string[] = Array.from(new Set(rawProdIds));
      const isWhDest = existing.destination_type === 'WH' && Boolean(existing.to_warehouse_id);

      const [srcMap, dstMap] = await Promise.all([
        fetchWarehouseStockMap(existing.from_warehouse_id, prodIds),
        isWhDest
          ? fetchWarehouseStockMap(existing.to_warehouse_id!, prodIds)
          : Promise.resolve({} as StockMap),
      ]);

      const changes = prevItems.map((pi: any) => {
        const prod = Array.isArray(pi.products) ? pi.products[0] : pi.products;
        const oldQty = Math.max(0, Number(pi.quantity) || 0);
        const pid = String(pi.product_id);
        return {
          item_id: pi.id,
          product_id: pid,
          item_name: prod?.name || 'Product',
          item_code: prod?.code || null,
          unit: prod?.unit_type || 'pcs',
          old_qty: oldQty,
          new_qty: 0,
          source_final_stock: srcMap[pid] ?? 0,
          dest_final_stock: isWhDest ? dstMap[pid] ?? 0 : null,
        };
      });

      try {
        if (changes.length > 0) {
          await supabase.from('warehouse_txn_balances').upsert(
            changes.map((c) => ({
              txn_id: c.item_id,
              module_type: 'TRANSFER_ITEM',
              balance_after: c.source_final_stock,
              dest_balance_after: c.dest_final_stock,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: 'txn_id' }
          );
        }
      } catch {
        // ignore side-table snapshot errors
      }

      return NextResponse.json({
        ok: true,
        data,
        changes,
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