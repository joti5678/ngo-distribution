import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import {
  getProductCatalogOrder,
  getTodayGmt6,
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

    // Non-admin with no assigned warehouses gets clean empty list (never UUID 'none' crash)
    if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          is_super_admin: false,
          no_wh_assigned: true,
          warehouses: [],
          inventory: [],
          summary: {
            total_unique_items: 0,
            total_units: 0,
            low_stock_count: 0,
            warehouse_count: 0,
          },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const supabase = getGdtAdminSupabase();

    let whQuery = supabase
      .from('warehouses')
      .select('id, name, code')
      .order('name', { ascending: true });

    let invQuery = supabase
      .from('inventory')
      .select('id, warehouse_id, product_id, quantity, last_updated')
      .gt('quantity', 0);

    if (!auth.isSuperAdmin) {
      whQuery = whQuery.in('id', auth.assignedWhIds);
      invQuery = invQuery.in('warehouse_id', auth.assignedWhIds);
    }

    const [{ data: warehouses, error: whErr }, { data: invRows, error: invErr }, { data: rawProducts, error: prodErr }] =
      await Promise.all([whQuery, invQuery, supabase.from('products').select('*')]);

    if (whErr) throw whErr;
    if (invErr) throw invErr;
    if (prodErr) throw prodErr;

    const whById = new Map<string, { id: string; name: string; code: string | null }>();
    for (const w of warehouses || []) {
      whById.set(w.id, { id: w.id, name: w.name, code: w.code || null });
    }

    const prodById = new Map<
      string,
      {
        id: string;
        name: string;
        code: string | null;
        unit_type: string | null;
        product_type: string | null;
        sort_order: number;
      }
    >();
    for (const p of rawProducts || []) {
      prodById.set(p.id, {
        id: p.id,
        name: p.name || 'Unknown Product',
        code: p.code || null,
        unit_type: p.unit_type || null,
        product_type: p.product_type || null,
        sort_order: getProductCatalogOrder(p),
      });
    }

    const enrichedInventory = (invRows || [])
      .map((row: any) => {
        const wh = whById.get(row.warehouse_id) || null;
        const prod = prodById.get(row.product_id) || null;
        return {
          id: row.id,
          warehouse_id: row.warehouse_id,
          product_id: row.product_id,
          quantity: Number(row.quantity) || 0,
          last_updated: row.last_updated || null,
          warehouses: wh,
          products: prod,
        };
      })
      .sort((a, b) => {
        // Strictly follow Database Product Catalog sequence, then Product Name, then Warehouse Name
        const seqA = a.products?.sort_order || 0;
        const seqB = b.products?.sort_order || 0;
        if (seqA !== seqB) {
          if (seqA <= 0) return 1;
          if (seqB <= 0) return -1;
          return seqA - seqB;
        }
        const pCmp = (a.products?.name || '').localeCompare(b.products?.name || '');
        if (pCmp !== 0) return pCmp;
        return (a.warehouses?.name || '').localeCompare(b.warehouses?.name || '');
      });

    const totalUnits = enrichedInventory.reduce((sum, r) => sum + r.quantity, 0);
    const lowStockCount = enrichedInventory.filter((r) => r.quantity < 10).length;

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        is_super_admin: auth.isSuperAdmin,
        no_wh_assigned: false,
        warehouses: warehouses || [],
        inventory: enrichedInventory,
        summary: {
          total_unique_items: enrichedInventory.length,
          total_units: totalUnits,
          low_stock_count: lowStockCount,
          warehouse_count: (warehouses || []).length,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load warehouse stock.' },
      { status: 500 }
    );
  }
}