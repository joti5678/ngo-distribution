import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 });
    }

    const supabase = getGdtAdminSupabase();
    const roleId = (req.nextUrl.searchParams.get('roleId') || '').trim();

    // নির্দিষ্ট রোলের অনুমোদিত মেনু আইডি রিটার্ন
    if (roleId) {
      const { data: accessRows, error: accErr } = await supabase
        .from('role_route_access')
        .select('menu_id')
        .eq('role_id', roleId);
      if (accErr) throw accErr;

      return NextResponse.json(
        {
          ok: true,
          allowed_menu_ids: (accessRows || []).map((r: any) => String(r.menu_id)),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const [rolesRes, menusRes, profilesRes, accessCountsRes] = await Promise.all([
      supabase.from('user_roles').select('*').order('created_at', { ascending: true }),
      supabase.from('app_menus').select('*').order('sort_order', { ascending: true }),
      supabase.from('profiles').select('id, role_id'),
      supabase.from('role_route_access').select('role_id, menu_id'),
    ]);

    if (rolesRes.error) throw rolesRes.error;
    if (menusRes.error) throw menusRes.error;

    const userCountByRole = new Map<string, number>();
    for (const p of profilesRes.data || []) {
      if (!p.role_id) continue;
      userCountByRole.set(String(p.role_id), (userCountByRole.get(String(p.role_id)) || 0) + 1);
    }

    const permCountByRole = new Map<string, number>();
    for (const a of accessCountsRes.data || []) {
      if (!a.role_id) continue;
      permCountByRole.set(String(a.role_id), (permCountByRole.get(String(a.role_id)) || 0) + 1);
    }

    const enrichedRoles = (rolesRes.data || []).map((r: any) => ({
      ...r,
      user_count: userCountByRole.get(String(r.id)) || 0,
      permission_count: permCountByRole.get(String(r.id)) || 0,
    }));

    return NextResponse.json(
      {
        ok: true,
        roles: enrichedRoles,
        menus: menusRes.data || [],
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load access control data.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 });
    }

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    // ================= ROLES =================
    if (action === 'create_role') {
      const role_name = String(payload?.role_name || '').trim();
      const description = String(payload?.description || '').trim() || null;
      if (!role_name) {
        return NextResponse.json({ error: 'Role name is required.' }, { status: 400 });
      }

      const { data: dup } = await supabase
        .from('user_roles')
        .select('id')
        .ilike('role_name', role_name)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: 'A role with this name already exists.' },
          { status: 409 }
        );
      }

      const { data: created, error } = await supabase
        .from('user_roles')
        .insert([{ role_name, description }])
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        role: { ...created, user_count: 0, permission_count: 0 },
        message: 'New role created successfully!',
      });
    }

    if (action === 'update_role') {
      const id = String(payload?.id || '').trim();
      const role_name = String(payload?.role_name || '').trim();
      const description = String(payload?.description || '').trim() || null;
      if (!id || !role_name) {
        return NextResponse.json({ error: 'Role ID and name are required.' }, { status: 400 });
      }

      const { data: dup } = await supabase
        .from('user_roles')
        .select('id')
        .ilike('role_name', role_name)
        .neq('id', id)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: 'Another role with this name already exists.' },
          { status: 409 }
        );
      }

      const { data: updated, error } = await supabase
        .from('user_roles')
        .update({ role_name, description })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({ ok: true, role: updated, message: 'Role updated successfully!' });
    }

    if (action === 'delete_role') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      const { data: target } = await supabase
        .from('user_roles')
        .select('id, role_name')
        .eq('id', id)
        .maybeSingle();

      if (!target) return NextResponse.json({ error: 'Role not found.' }, { status: 404 });
      if (String(target.role_name || '').trim().toUpperCase() === 'SUPER ADMIN') {
        return NextResponse.json(
          { error: 'Cannot delete the core Super Admin role!' },
          { status: 400 }
        );
      }

      const { error } = await supabase.from('user_roles').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: `Role "${target.role_name}" deleted.` });
    }

    // ================= ROUTES / MENUS =================
    if (action === 'create_menu') {
      const title = String(payload?.title || '').trim();
      const rawPath = String(payload?.path || '').trim();
      const is_parent = Boolean(payload?.is_parent);
      const parent_id = !is_parent ? String(payload?.parent_id || '').trim() || null : null;
      const icon_name = is_parent ? String(payload?.icon_name || 'Folder').trim() : null;

      if (!title || !rawPath) {
        return NextResponse.json({ error: 'Title and URL path are required.' }, { status: 400 });
      }
      const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      if (!is_parent && !parent_id) {
        return NextResponse.json(
          { error: 'Please select a Parent Menu folder for this sub-page.' },
          { status: 400 }
        );
      }

      const { data: maxRows } = await supabase
        .from('app_menus')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1);
      const nextOrder = (Number(maxRows?.[0]?.sort_order) || 0) + 10;

      const { data: created, error } = await supabase
        .from('app_menus')
        .insert([
          {
            title,
            path,
            is_parent,
            parent_id,
            icon_name,
            is_active: true,
            sort_order: nextOrder,
          },
        ])
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        menu: created,
        message: `${is_parent ? 'Menu Folder' : 'Sub-Page'} created successfully!`,
      });
    }

    if (action === 'update_menu') {
      const id = String(payload?.id || '').trim();
      const title = String(payload?.title || '').trim();
      const rawPath = String(payload?.path || '').trim();
      const is_parent = Boolean(payload?.is_parent);
      const parent_id = !is_parent ? String(payload?.parent_id || '').trim() || null : null;
      const icon_name = is_parent ? String(payload?.icon_name || 'Folder').trim() : null;

      if (!id || !title || !rawPath) {
        return NextResponse.json({ error: 'ID, title, and URL path are required.' }, { status: 400 });
      }
      const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

      const { data: updated, error } = await supabase
        .from('app_menus')
        .update({ title, path, is_parent, parent_id, icon_name })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({ ok: true, menu: updated, message: 'Menu updated successfully!' });
    }

    if (action === 'toggle_menu_active') {
      const id = String(payload?.id || '').trim();
      const is_active = Boolean(payload?.is_active);
      if (!id) return NextResponse.json({ error: 'Menu ID is required.' }, { status: 400 });

      const { error } = await supabase.from('app_menus').update({ is_active }).eq('id', id);
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: `Menu marked ${is_active ? 'Active' : 'Inactive'}.`,
      });
    }

    if (action === 'reorder_menus') {
      const orderedIds: string[] = Array.isArray(payload?.ordered_ids)
        ? payload.ordered_ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (orderedIds.length === 0) return NextResponse.json({ ok: true });

      const results = await Promise.all(
        orderedIds.map((menuId, idx) =>
          supabase
            .from('app_menus')
            .update({ sort_order: (idx + 1) * 10 })
            .eq('id', menuId)
        )
      );
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) throw firstErr;

      return NextResponse.json({ ok: true, message: 'Sidebar menu sequence saved!' });
    }

    if (action === 'delete_menu') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Menu ID is required.' }, { status: 400 });

      const { error } = await supabase.from('app_menus').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Menu item deleted permanently.' });
    }

    // ================= ROLE ROUTE ACCESS MATRIX =================
    if (action === 'save_role_access') {
      const role_id = String(payload?.role_id || '').trim();
      const menuIds: string[] = Array.from(
        new Set((Array.isArray(payload?.menu_ids) ? payload.menu_ids : []).map(String).filter(Boolean))
      );

      if (!role_id) {
        return NextResponse.json({ error: 'Role ID is required.' }, { status: 400 });
      }

      await supabase.from('role_route_access').delete().eq('role_id', role_id);

      if (menuIds.length > 0) {
        const { error: insErr } = await supabase
          .from('role_route_access')
          .insert(menuIds.map((menu_id) => ({ role_id, menu_id })));
        if (insErr) throw insErr;
      }

      return NextResponse.json({
        ok: true,
        saved_count: menuIds.length,
        message: 'Access control security matrix saved!',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Access control operation failed.' },
      { status: 500 }
    );
  }
}