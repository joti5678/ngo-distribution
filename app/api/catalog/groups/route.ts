import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import {
  getProductCatalogOrder,
  resolveWarehouseAuth,
  WarehouseAuthContext,
} from '@/lib/warehouseServer';

export const maxDuration = 60;

async function hasGroupsRouteAccess(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: WarehouseAuthContext
): Promise<boolean> {
  if (!auth.authenticated) return false;
  if (auth.isSuperAdmin) return true;
  if (!auth.roleId) return false;

  const [{ data: menus }, { data: access }] = await Promise.all([
    supabase.from('app_menus').select('id, path, parent_id').eq('is_active', true),
    supabase.from('role_route_access').select('menu_id').eq('role_id', auth.roleId),
  ]);

  if (!menus || !access || access.length === 0) return false;

  const sorted = [...menus].sort(
    (a: any, b: any) => String(b.path || '').length - String(a.path || '').length
  );
  const targetPath = '/catalog/groups';
  const currentMenu = sorted.find(
    (m: any) => targetPath === m.path || targetPath.startsWith(`${m.path}/`)
  );
  if (!currentMenu) return false;

  const allowedIds = new Set(access.map((a: any) => String(a.menu_id)));
  return (
    allowedIds.has(String(currentMenu.id)) ||
    (Boolean(currentMenu.parent_id) && allowedIds.has(String(currentMenu.parent_id)))
  );
}

async function fetchBagItemsForGroup(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  groupId: string
) {
  const { data, error } = await supabase
    .from('product_group_items')
    .select(`id, product_id, products (id, name, code, unit_type, product_type, is_open_stock)`)
    .eq('group_id', groupId);

  if (error) throw error;

  return (data || []).map((item: any) => {
    const prod = Array.isArray(item.products) ? item.products[0] : item.products;
    return {
      db_id: item.id,
      product_id: item.product_id,
      ...(prod || {}),
    };
  });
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
    const groupId = (req.nextUrl.searchParams.get('groupId') || '').trim();

    if (groupId) {
      const bagItems = await fetchBagItemsForGroup(supabase, groupId);
      return NextResponse.json(
        { ok: true, bag_items: bagItems },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const [{ data: groups, error: grpErr }, { data: rawProds, error: prodErr }] = await Promise.all([
      supabase
        .from('product_groups')
        .select('*, product_group_items(count)')
        .order('created_at', { ascending: false }),
      supabase.from('products').select('*').eq('status', 'Active'),
    ]);

    if (grpErr) throw grpErr;
    if (prodErr) throw prodErr;

    const products = (rawProds || [])
      .map((p: any) => ({
        id: p.id,
        name: p.name || 'Unknown Product',
        code: p.code || '',
        unit_type: p.unit_type || 'Piece',
        product_type: p.product_type || 'NFI',
        is_open_stock: Boolean(p.is_open_stock),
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

    const mappedGroups = (groups || []).map((g: any) => ({
      id: g.id,
      group_name: g.group_name,
      group_code: g.group_code,
      description: g.description,
      created_at: g.created_at,
      item_count: Array.isArray(g.product_group_items)
        ? Number(g.product_group_items[0]?.count || 0)
        : 0,
    }));

    return NextResponse.json(
      {
        ok: true,
        groups: mappedGroups,
        products,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load product packages.' },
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

    const supabase = getGdtAdminSupabase();
    const permitted = await hasGroupsRouteAccess(supabase, auth);
    if (!permitted) {
      return NextResponse.json(
        { error: 'You are not authorized to modify Product Packages.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, payload } = body || {};

    // ১. নতুন প্যাকেজ তৈরি
    if (action === 'create_group') {
      const group_name = String(payload?.group_name || '').trim();
      const group_code = String(payload?.group_code || '').trim();
      const description = String(payload?.description || '').trim();

      if (!group_name || !group_code) {
        return NextResponse.json(
          { error: 'Package Name and Package Code are required.' },
          { status: 400 }
        );
      }

      const { data: created, error } = await supabase
        .from('product_groups')
        .insert([{ group_name, group_code, description: description || null }])
        .select('*')
        .single();

      if (error || !created) {
        return NextResponse.json(
          { error: 'Failed to create package. Package Code must be unique.' },
          { status: 409 }
        );
      }

      return NextResponse.json({
        ok: true,
        group: { ...created, item_count: 0 },
        message: 'Package created successfully!',
      });
    }

    // ২. প্যাকেজ আপডেট
    if (action === 'update_group') {
      const id = String(payload?.id || '').trim();
      const group_name = String(payload?.group_name || '').trim();
      const group_code = String(payload?.group_code || '').trim();
      const description = String(payload?.description || '').trim();

      if (!id || !group_name || !group_code) {
        return NextResponse.json(
          { error: 'Package ID, Name, and Code are required.' },
          { status: 400 }
        );
      }

      const { data: updated, error } = await supabase
        .from('product_groups')
        .update({ group_name, group_code, description: description || null })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json(
          { error: 'Failed to update package. Package Code may already be in use.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        group: updated,
        message: 'Package updated successfully!',
      });
    }

    // ৩. প্যাকেজ ডিলিট
    if (action === 'delete_group') {
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Package ID is required.' }, { status: 400 });
      }

      await supabase.from('product_group_items').delete().eq('group_id', id);
      const { error } = await supabase.from('product_groups').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Package deleted.' });
    }

    // ৪. প্যাকেজ ব্যাগে প্রোডাক্ট যোগ
    if (action === 'add_item') {
      const group_id = String(payload?.group_id || '').trim();
      const product_id = String(payload?.product_id || '').trim();
      if (!group_id || !product_id) {
        return NextResponse.json(
          { error: 'Package ID and Product ID are required.' },
          { status: 400 }
        );
      }

      const { data: existing } = await supabase
        .from('product_group_items')
        .select('id')
        .eq('group_id', group_id)
        .eq('product_id', product_id)
        .maybeSingle();

      if (existing) {
        return NextResponse.json(
          { error: 'Product is already in this package.' },
          { status: 409 }
        );
      }

      const { error } = await supabase
        .from('product_group_items')
        .insert([{ group_id, product_id }]);
      if (error) throw error;

      const bag_items = await fetchBagItemsForGroup(supabase, group_id);
      return NextResponse.json({ ok: true, bag_items });
    }

    // ৫. প্যাকেজ ব্যাগ থেকে প্রোডাক্ট রিমুভ
    if (action === 'remove_item') {
      const group_id = String(payload?.group_id || '').trim();
      const db_id = String(payload?.db_id || '').trim();
      if (!group_id || !db_id) {
        return NextResponse.json(
          { error: 'Package ID and Item ID are required.' },
          { status: 400 }
        );
      }

      const { error } = await supabase
        .from('product_group_items')
        .delete()
        .eq('id', db_id)
        .eq('group_id', group_id);
      if (error) throw error;

      const bag_items = await fetchBagItemsForGroup(supabase, group_id);
      return NextResponse.json({ ok: true, bag_items });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Product package operation failed.' },
      { status: 500 }
    );
  }
}