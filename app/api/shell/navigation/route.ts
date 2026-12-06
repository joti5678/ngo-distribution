import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { authenticated: false, error: 'Session expired or unauthorized.' },
        { status: 401, headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const supabase = getGdtAdminSupabase();

    const [brandRes, menusRes, accessRes] = await Promise.all([
      supabase
        .from('app_settings')
        .select('settings')
        .eq('id', 'login_page_design')
        .maybeSingle(),
      supabase
        .from('app_menus')
        .select('id, title, path, icon_name, is_parent, parent_id, sort_order, is_active')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      auth.isSuperAdmin || !auth.roleId
        ? Promise.resolve({ data: [], error: null })
        : supabase
            .from('role_route_access')
            .select('menu_id')
            .eq('role_id', auth.roleId),
    ]);

    if (menusRes.error) throw menusRes.error;
    if (accessRes.error) throw accessRes.error;

    const designSettings = brandRes.data?.settings || {};
    const rawLogoText = String(designSettings.logoText || '').trim();
    const logoType = designSettings.logoType === 'image' ? 'image' : 'text';
    const logoUrl = String(designSettings.logoUrl || '').trim();

    const branding = {
      appName: rawLogoText,
      logoText: rawLogoText ? rawLogoText.substring(0, 2).toUpperCase() : '',
      logoType,
      logoUrl,
    };

    const allMenus = menusRes.data || [];
    const allParents = allMenus.filter((m: any) => m.is_parent);
    const allowedIds = new Set<string>(
      (accessRes.data || []).map((a: any) => String(a.menu_id))
    );

    const processedMenus: any[] = [];

    for (const parent of allParents) {
      const children = allMenus.filter((m: any) => m.parent_id === parent.id);
      let visibleChildren: any[] = [];
      let isVisible = false;

      if (auth.isSuperAdmin) {
        isVisible = true;
        visibleChildren = children;
      } else if (allowedIds.has(String(parent.id))) {
        isVisible = true;
        visibleChildren = children;
      } else {
        visibleChildren = children.filter((c: any) => allowedIds.has(String(c.id)));
        if (visibleChildren.length > 0) {
          isVisible = true;
        }
      }

      if (isVisible) {
        processedMenus.push({
          id: parent.id,
          title: parent.title,
          path: parent.path,
          icon_name: parent.icon_name || '',
          children: visibleChildren.map((c: any) => ({
            id: c.id,
            title: c.title,
            path: c.path,
          })),
        });
      }
    }

    return NextResponse.json(
      {
        ok: true,
        authenticated: true,
        branding,
        user: {
          id: auth.userId,
          full_name: auth.userName,
          email: auth.userEmail || '',
          role_name: auth.roleName,
          is_super_admin: auth.isSuperAdmin,
          assigned_dp_count: auth.assignedDpIds.length,
          assigned_wh_count: auth.assignedWhIds.length,
        },
        menus: processedMenus,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load navigation.' },
      { status: 500 }
    );
  }
}