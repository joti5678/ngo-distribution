import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

function isCoreAdminRoleName(roleName?: string | null): boolean {
  const up = String(roleName || '').trim().toUpperCase();
  return up.includes('SUPER ADMIN') || up === 'ADMIN' || up.includes('WEB ADMIN');
}

function sanitizeRoutePath(
  rawPath: string
): { ok: true; path: string } | { ok: false; error: string } {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return { ok: false, error: 'URL path is required.' };
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return { ok: false, error: 'External URLs or protocol schemes are not allowed.' };
  }
  if (trimmed.includes('..') || /\s/.test(trimmed)) {
    return { ok: false, error: 'URL path cannot contain spaces or ".." segments.' };
  }
  let normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  normalized = normalized.replace(/\/{2,}/g, '/');
  if (normalized.length > 1) {
    normalized = normalized.replace(/\/+$/, '');
  }
  return { ok: true, path: normalized };
}

async function replaceRolePermissions(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  roleId: string,
  rawMenuIds: string[]
) {
  const uniqueIds = Array.from(new Set(rawMenuIds.map(String).filter(Boolean)));

  let validMenuIds: string[] = [];
  if (uniqueIds.length > 0) {
    const { data: validRows, error: valErr } = await supabase
      .from('app_menus')
      .select('id')
      .in('id', uniqueIds);
    if (valErr) throw valErr;
    validMenuIds = (validRows || []).map((r: any) => String(r.id));
  }

  const { data: prevRows } = await supabase
    .from('role_route_access')
    .select('menu_id')
    .eq('role_id', roleId);
  const prevMenuIds = (prevRows || []).map((r: any) => String(r.menu_id));

  const { error: delErr } = await supabase
    .from('role_route_access')
    .delete()
    .eq('role_id', roleId);
  if (delErr) throw delErr;

  if (validMenuIds.length > 0) {
    const { error: insErr } = await supabase
      .from('role_route_access')
      .insert(validMenuIds.map((menu_id) => ({ role_id: roleId, menu_id })));
    if (insErr) {
      if (prevMenuIds.length > 0) {
        await supabase
          .from('role_route_access')
          .insert(prevMenuIds.map((menu_id) => ({ role_id: roleId, menu_id })));
      }
      throw insErr;
    }
  }

  return validMenuIds;
}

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
      supabase
        .from('profiles')
        .select('id, full_name, email, status, role_id, role')
        .order('full_name', { ascending: true }),
      supabase.from('role_route_access').select('role_id, menu_id'),
    ]);

    if (rolesRes.error) throw rolesRes.error;
    if (menusRes.error) throw menusRes.error;

    const roleNameById = new Map<string, string>();
    for (const r of rolesRes.data || []) {
      roleNameById.set(String(r.id), String(r.role_name || '').trim());
    }

    const usersByRole = new Map<
      string,
      {
        id: string;
        full_name: string;
        email: string;
        status: string;
        legacy_role: string | null;
        is_role_mismatched: boolean;
      }[]
    >();

    const staleProfiles: {
      id: string;
      full_name: string;
      email: string;
      role_id: string;
      expected_role_name: string;
      stored_legacy_role: string | null;
    }[] = [];

    for (const p of profilesRes.data || []) {
      if (!p.role_id) continue;
      const rid = String(p.role_id);
      const expectedName = roleNameById.get(rid) || '';
      const storedLegacy = p.role ? String(p.role).trim() : null;
      const isMismatched = Boolean(expectedName && storedLegacy !== expectedName);

      if (isMismatched) {
        staleProfiles.push({
          id: String(p.id),
          full_name: String(p.full_name || p.email || 'User'),
          email: String(p.email || ''),
          role_id: rid,
          expected_role_name: expectedName,
          stored_legacy_role: storedLegacy,
        });
      }

      const arr = usersByRole.get(rid) || [];
      arr.push({
        id: String(p.id),
        full_name: String(p.full_name || p.email || 'User'),
        email: String(p.email || ''),
        status: String(p.status || 'Active'),
        legacy_role: storedLegacy,
        is_role_mismatched: isMismatched,
      });
      usersByRole.set(rid, arr);
    }

    const menuIdsByRole = new Map<string, string[]>();
    for (const a of accessCountsRes.data || []) {
      if (!a.role_id || !a.menu_id) continue;
      const rid = String(a.role_id);
      const arr = menuIdsByRole.get(rid) || [];
      arr.push(String(a.menu_id));
      menuIdsByRole.set(rid, arr);
    }

    const enrichedRoles = (rolesRes.data || []).map((r: any) => {
      const rid = String(r.id);
      const assignedUsers = usersByRole.get(rid) || [];
      const allowedMenuIds = menuIdsByRole.get(rid) || [];
      return {
        ...r,
        is_core_admin: isCoreAdminRoleName(r.role_name),
        user_count: assignedUsers.length,
        mismatched_user_count: assignedUsers.filter((u) => u.is_role_mismatched).length,
        permission_count: allowedMenuIds.length,
        allowed_menu_ids: allowedMenuIds,
        assigned_users: assignedUsers,
      };
    });

    return NextResponse.json(
      {
        ok: true,
        roles: enrichedRoles,
        menus: menusRes.data || [],
        stale_profile_count: staleProfiles.length,
        stale_profiles: staleProfiles,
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
      const initialMenuIds: string[] = Array.isArray(payload?.menu_ids)
        ? payload.menu_ids.map(String).filter(Boolean)
        : [];

      if (!role_name) {
        return NextResponse.json({ error: 'Role name is required.' }, { status: 400 });
      }
      if (isCoreAdminRoleName(role_name)) {
        return NextResponse.json(
          { error: 'Reserved Admin / Super Admin role names cannot be created manually.' },
          { status: 400 }
        );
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

      let savedMenuIds: string[] = [];
      if (initialMenuIds.length > 0 && created?.id) {
        savedMenuIds = await replaceRolePermissions(supabase, String(created.id), initialMenuIds);
      }

      return NextResponse.json({
        ok: true,
        role: {
          ...created,
          is_core_admin: false,
          user_count: 0,
          mismatched_user_count: 0,
          permission_count: savedMenuIds.length,
          allowed_menu_ids: savedMenuIds,
          assigned_users: [],
        },
        message: `Role "${role_name}" created${
          savedMenuIds.length > 0 ? ` with ${savedMenuIds.length} route rule(s)` : ''
        }!`,
      });
    }

    if (action === 'update_role') {
      const id = String(payload?.id || '').trim();
      const role_name = String(payload?.role_name || '').trim();
      const description = String(payload?.description || '').trim() || null;
      const hasMenuIdsPayload = Array.isArray(payload?.menu_ids);

      if (!id || !role_name) {
        return NextResponse.json({ error: 'Role ID and name are required.' }, { status: 400 });
      }

      const { data: existingRole } = await supabase
        .from('user_roles')
        .select('id, role_name')
        .eq('id', id)
        .maybeSingle();
      if (!existingRole) {
        return NextResponse.json({ error: 'Role not found.' }, { status: 404 });
      }

      const isExistingCore = isCoreAdminRoleName(existingRole.role_name);
      if (isExistingCore) {
        // Core Admin role names stay locked, but description can still be updated safely
        if (role_name.toLowerCase() !== String(existingRole.role_name || '').trim().toLowerCase()) {
          return NextResponse.json(
            { error: 'Core Admin / Super Admin role names are locked and cannot be renamed.' },
            { status: 403 }
          );
        }
        const { data: updatedCore, error: coreErr } = await supabase
          .from('user_roles')
          .update({ description })
          .eq('id', id)
          .select('*')
          .single();
        if (coreErr) throw coreErr;

        // Keep legacy profiles.role synced to exact role_name
        await supabase
          .from('profiles')
          .update({ role: existingRole.role_name })
          .eq('role_id', id);

        return NextResponse.json({
          ok: true,
          role: updatedCore,
          message: 'Core role description updated & synced!',
        });
      }

      if (isCoreAdminRoleName(role_name)) {
        return NextResponse.json(
          { error: 'Cannot rename a standard role to a reserved Admin role name.' },
          { status: 400 }
        );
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

      // CRITICAL FIX: Keep profiles.role 100% synced with user_roles.role_name for all users of this role
      const { error: syncErr } = await supabase
        .from('profiles')
        .update({ role: role_name })
        .eq('role_id', id);
      if (syncErr) throw syncErr;

      let savedMenuIds: string[] | undefined = undefined;
      if (hasMenuIdsPayload) {
        savedMenuIds = await replaceRolePermissions(supabase, id, payload.menu_ids);
      }

      return NextResponse.json({
        ok: true,
        role: updated,
        allowed_menu_ids: savedMenuIds,
        message: `Role "${role_name}" saved & synced across all assigned user profiles!`,
      });
    }

    // 1-Click DB Repair: Sync stale profiles.role text values to match user_roles.role_name
    if (action === 'sync_all_profile_roles') {
      const [{ data: allRoles, error: rErr }, { data: allProfiles, error: pErr }] =
        await Promise.all([
          supabase.from('user_roles').select('id, role_name'),
          supabase.from('profiles').select('id, role_id, role'),
        ]);
      if (rErr) throw rErr;
      if (pErr) throw pErr;

      const roleNameById = new Map<string, string>();
      for (const r of allRoles || []) {
        roleNameById.set(String(r.id), String(r.role_name || '').trim());
      }

      let syncedCount = 0;
      const updatesByRoleId = new Map<string, string>();

      for (const p of allProfiles || []) {
        if (!p.role_id) continue;
        const rid = String(p.role_id);
        const expected = roleNameById.get(rid);
        if (!expected) continue;
        if (String(p.role || '').trim() !== expected) {
          syncedCount += 1;
          updatesByRoleId.set(rid, expected);
        }
      }

      for (const [rid, expectedName] of updatesByRoleId.entries()) {
        const { error: updErr } = await supabase
          .from('profiles')
          .update({ role: expectedName })
          .eq('role_id', rid);
        if (updErr) throw updErr;
      }

      return NextResponse.json({
        ok: true,
        synced_count: syncedCount,
        message:
          syncedCount > 0
            ? `Synced ${syncedCount} mismatched user profile(s) to match their current role names!`
            : 'All user profiles are already 100% synced with their role names!',
      });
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
      if (isCoreAdminRoleName(target.role_name)) {
        return NextResponse.json(
          { error: 'Cannot delete a core Admin / Super Admin role!' },
          { status: 403 }
        );
      }

      const { count: assignedUsersCount } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role_id', id);
      if ((assignedUsersCount || 0) > 0) {
        return NextResponse.json(
          {
            error: `Cannot delete "${target.role_name}" because ${assignedUsersCount} user(s) are still assigned to it. Reassign those users first.`,
          },
          { status: 409 }
        );
      }

      await supabase.from('role_route_access').delete().eq('role_id', id);
      const { error } = await supabase.from('user_roles').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: `Role "${target.role_name}" deleted.` });
    }

    // ================= ROUTES / MENUS =================
    if (action === 'create_menu') {
      const title = String(payload?.title || '').trim();
      const pathCheck = sanitizeRoutePath(String(payload?.path || ''));
      const is_parent = Boolean(payload?.is_parent);
      const parent_id = !is_parent ? String(payload?.parent_id || '').trim() || null : null;
      const icon_name = is_parent ? String(payload?.icon_name || 'Folder').trim() : null;

      if (!title) {
        return NextResponse.json({ error: 'Title is required.' }, { status: 400 });
      }
      if (!pathCheck.ok) {
        return NextResponse.json({ error: pathCheck.error }, { status: 400 });
      }
      const path = pathCheck.path;

      if (!is_parent) {
        if (!parent_id) {
          return NextResponse.json(
            { error: 'Please select a Parent Menu folder for this sub-page.' },
            { status: 400 }
          );
        }
        const { data: parentRow } = await supabase
          .from('app_menus')
          .select('id, is_parent')
          .eq('id', parent_id)
          .maybeSingle();
        if (!parentRow || !parentRow.is_parent) {
          return NextResponse.json(
            { error: 'Selected Parent Menu folder is invalid.' },
            { status: 400 }
          );
        }
        const { data: dupChild } = await supabase
          .from('app_menus')
          .select('id, title')
          .eq('is_parent', false)
          .eq('path', path)
          .limit(1)
          .maybeSingle();
        if (dupChild) {
          return NextResponse.json(
            { error: `A sub-page with path "${path}" already exists ("${dupChild.title}").` },
            { status: 409 }
          );
        }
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
      const pathCheck = sanitizeRoutePath(String(payload?.path || ''));
      const is_parent = Boolean(payload?.is_parent);
      const parent_id = !is_parent ? String(payload?.parent_id || '').trim() || null : null;
      const icon_name = is_parent ? String(payload?.icon_name || 'Folder').trim() : null;

      if (!id || !title) {
        return NextResponse.json({ error: 'ID and title are required.' }, { status: 400 });
      }
      if (!pathCheck.ok) {
        return NextResponse.json({ error: pathCheck.error }, { status: 400 });
      }
      const path = pathCheck.path;

      if (!is_parent) {
        if (!parent_id || parent_id === id) {
          return NextResponse.json(
            { error: 'Please select a valid Parent Menu folder.' },
            { status: 400 }
          );
        }
        const { data: dupChild } = await supabase
          .from('app_menus')
          .select('id, title')
          .eq('is_parent', false)
          .eq('path', path)
          .neq('id', id)
          .limit(1)
          .maybeSingle();
        if (dupChild) {
          return NextResponse.json(
            { error: `Another sub-page already uses path "${path}" ("${dupChild.title}").` },
            { status: 409 }
          );
        }
      }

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

      const { data: childRows } = await supabase
        .from('app_menus')
        .select('id')
        .eq('parent_id', id);
      const childIds = (childRows || []).map((c: any) => String(c.id));
      const allIdsToRemove = [id, ...childIds];

      await supabase.from('role_route_access').delete().in('menu_id', allIdsToRemove);
      if (childIds.length > 0) {
        const { error: childDelErr } = await supabase
          .from('app_menus')
          .delete()
          .in('id', childIds);
        if (childDelErr) throw childDelErr;
      }

      const { error } = await supabase.from('app_menus').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message:
          childIds.length > 0
            ? `Folder and ${childIds.length} sub-page(s) deleted permanently.`
            : 'Menu item deleted permanently.',
      });
    }

    // ================= ROLE ROUTE ACCESS MATRIX =================
    if (action === 'save_role_access') {
      const role_id = String(payload?.role_id || '').trim();
      const rawMenuIds: string[] = Array.isArray(payload?.menu_ids) ? payload.menu_ids : [];

      if (!role_id) {
        return NextResponse.json({ error: 'Role ID is required.' }, { status: 400 });
      }

      const { data: roleRow } = await supabase
        .from('user_roles')
        .select('id, role_name')
        .eq('id', role_id)
        .maybeSingle();
      if (!roleRow) {
        return NextResponse.json({ error: 'Selected role not found.' }, { status: 404 });
      }
      if (isCoreAdminRoleName(roleRow.role_name)) {
        return NextResponse.json(
          { error: 'Core Admin / Super Admin role permissions are locked.' },
          { status: 403 }
        );
      }

      const saved = await replaceRolePermissions(supabase, role_id, rawMenuIds);

      return NextResponse.json({
        ok: true,
        saved_count: saved.length,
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