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
    const section = (req.nextUrl.searchParams.get('section') || 'all').trim();

    if (section === 'dps') {
      const { data, error } = await supabase
        .from('distribution_points')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return NextResponse.json(
        { ok: true, distribution_points: data || [] },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (section === 'warehouses') {
      const { data, error } = await supabase
        .from('warehouses')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return NextResponse.json(
        { ok: true, warehouses: data || [] },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (section === 'connections') {
      const [dpRes, whRes] = await Promise.all([
        supabase
          .from('distribution_points')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('warehouses')
          .select('id, name, code, location_name')
          .order('name', { ascending: true }),
      ]);
      if (dpRes.error) throw dpRes.error;
      if (whRes.error) throw whRes.error;

      return NextResponse.json(
        {
          ok: true,
          distribution_points: dpRes.data || [],
          warehouses: whRes.data || [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (section === 'partners') {
      const { data, error } = await supabase
        .from('partners')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return NextResponse.json(
        { ok: true, partners: data || [] },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (section === 'page_designer') {
      const { data, error } = await supabase
        .from('app_settings')
        .select('settings, updated_at')
        .eq('id', 'login_page_design')
        .maybeSingle();
      if (error) throw error;
      return NextResponse.json(
        {
          ok: true,
          settings: data?.settings || null,
          updated_at: data?.updated_at || null,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const [dpRes, whRes, partnerRes, designRes] = await Promise.all([
      supabase
        .from('distribution_points')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('warehouses').select('*').order('created_at', { ascending: false }),
      supabase.from('partners').select('*').order('created_at', { ascending: false }),
      supabase
        .from('app_settings')
        .select('settings, updated_at')
        .eq('id', 'login_page_design')
        .maybeSingle(),
    ]);

    return NextResponse.json(
      {
        ok: true,
        distribution_points: dpRes.data || [],
        warehouses: whRes.data || [],
        partners: partnerRes.data || [],
        page_design: designRes.data?.settings || null,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load master setup data.' },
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

    // ================= DISTRIBUTION POINTS =================
    if (action === 'create_dp') {
      const name = String(payload?.name || '').trim();
      const code = String(payload?.code || '').trim();
      const location_name = String(payload?.location_name || '').trim() || null;
      const gps_coordinates = String(payload?.gps_coordinates || '').trim() || null;

      if (!name || !code) {
        return NextResponse.json({ error: 'DP Name and DP Code are required.' }, { status: 400 });
      }

      const { data: dup } = await supabase
        .from('distribution_points')
        .select('id')
        .ilike('code', code)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: `DP Code "${code}" already exists in database.` },
          { status: 409 }
        );
      }

      const { data: orderRows } = await supabase
        .from('distribution_points')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1);
      const nextSort = (Number(orderRows?.[0]?.sort_order) || 0) + 1;

      const { data: created, error } = await supabase
        .from('distribution_points')
        .insert([{ name, code, location_name, gps_coordinates, sort_order: nextSort }])
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: created,
        message: 'Distribution Point created successfully!',
      });
    }

    if (action === 'update_dp') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      const id = String(payload?.id || '').trim();
      const name = String(payload?.name || '').trim();
      const code = String(payload?.code || '').trim();
      const location_name = String(payload?.location_name || '').trim() || null;
      const gps_coordinates = String(payload?.gps_coordinates || '').trim() || null;

      if (!id || !name || !code) {
        return NextResponse.json({ error: 'DP ID, Name, and Code are required.' }, { status: 400 });
      }

      const { data: dup } = await supabase
        .from('distribution_points')
        .select('id')
        .ilike('code', code)
        .neq('id', id)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: `Another DP already uses code "${code}".` },
          { status: 409 }
        );
      }

      const { data: updated, error } = await supabase
        .from('distribution_points')
        .update({ name, code, location_name, gps_coordinates })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: updated,
        message: 'Distribution Point updated successfully!',
      });
    }

    if (action === 'bulk_create_dps') {
      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (items.length === 0) {
        return NextResponse.json({ error: 'No valid DPs to import.' }, { status: 400 });
      }

      const { data: orderRows } = await supabase
        .from('distribution_points')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1);
      let nextSort = Number(orderRows?.[0]?.sort_order) || 0;

      const inserts = items
        .map((it: any) => {
          const name = String(it?.name || '').trim();
          const code = String(it?.code || '').trim();
          if (!name || !code) return null;
          nextSort += 1;
          return {
            name,
            code,
            location_name: String(it?.location_name || '').trim() || null,
            gps_coordinates: String(it?.gps_coordinates || '').trim() || null,
            sort_order: nextSort,
          };
        })
        .filter(Boolean);

      const { data: inserted, error } = await supabase
        .from('distribution_points')
        .insert(inserts)
        .select('*');
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        items: inserted || [],
        message: `${(inserted || []).length} Distribution Point(s) added successfully!`,
      });
    }

    if (action === 'delete_dp') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'DP ID is required.' }, { status: 400 });

      await Promise.all([
        supabase.from('gdt_camps').update({ distribution_point_id: null }).eq('distribution_point_id', id),
        supabase.from('manifests').update({ distribution_point_id: null }).eq('distribution_point_id', id),
        supabase.from('user_dps').delete().eq('dp_id', id),
        supabase.from('dp_name_mapping').delete().eq('mapped_dp_id', id),
      ]);

      const { error } = await supabase.from('distribution_points').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Distribution Point deleted permanently.' });
    }

    // ================= WAREHOUSES =================
    if (action === 'create_wh') {
      const name = String(payload?.name || '').trim();
      const code = String(payload?.code || '').trim();
      const location_name = String(payload?.location_name || '').trim() || null;
      const gps_coordinates = String(payload?.gps_coordinates || '').trim() || null;

      if (!name || !code) {
        return NextResponse.json(
          { error: 'Warehouse Name and Code are required.' },
          { status: 400 }
        );
      }

      const { data: dup } = await supabase
        .from('warehouses')
        .select('id')
        .ilike('code', code)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: `Warehouse Code "${code}" already exists.` },
          { status: 409 }
        );
      }

      const { data: created, error } = await supabase
        .from('warehouses')
        .insert([{ name, code, location_name, gps_coordinates }])
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: created,
        message: 'Warehouse created successfully!',
      });
    }

    if (action === 'update_wh') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      const id = String(payload?.id || '').trim();
      const name = String(payload?.name || '').trim();
      const code = String(payload?.code || '').trim();
      const location_name = String(payload?.location_name || '').trim() || null;
      const gps_coordinates = String(payload?.gps_coordinates || '').trim() || null;

      if (!id || !name || !code) {
        return NextResponse.json(
          { error: 'Warehouse ID, Name, and Code are required.' },
          { status: 400 }
        );
      }

      const { data: dup } = await supabase
        .from('warehouses')
        .select('id')
        .ilike('code', code)
        .neq('id', id)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: `Another warehouse already uses code "${code}".` },
          { status: 409 }
        );
      }

      const { data: updated, error } = await supabase
        .from('warehouses')
        .update({ name, code, location_name, gps_coordinates })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: updated,
        message: 'Warehouse updated successfully!',
      });
    }

    if (action === 'bulk_create_whs') {
      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (items.length === 0) {
        return NextResponse.json({ error: 'No valid warehouses to import.' }, { status: 400 });
      }

      const inserts = items
        .map((it: any) => {
          const name = String(it?.name || '').trim();
          const code = String(it?.code || '').trim();
          if (!name || !code) return null;
          return {
            name,
            code,
            location_name: String(it?.location_name || '').trim() || null,
            gps_coordinates: String(it?.gps_coordinates || '').trim() || null,
          };
        })
        .filter(Boolean);

      const { data: inserted, error } = await supabase
        .from('warehouses')
        .insert(inserts)
        .select('*');
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        items: inserted || [],
        message: `${(inserted || []).length} Warehouse(s) added successfully!`,
      });
    }

    if (action === 'delete_wh') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Warehouse ID is required.' }, { status: 400 });

      await Promise.all([
        supabase
          .from('distribution_points')
          .update({ nfi_warehouse_id: null })
          .eq('nfi_warehouse_id', id),
        supabase
          .from('distribution_points')
          .update({ lpg_warehouse_id: null })
          .eq('lpg_warehouse_id', id),
        supabase.from('warehouse_mappings').delete().eq('system_wh_id', id),
        supabase.from('user_warehouses').delete().eq('warehouse_id', id),
      ]);

      const { error } = await supabase.from('warehouses').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Warehouse deleted permanently.' });
    }

    // ================= DP <-> WAREHOUSE CONNECTION =================
    if (action === 'update_dp_connection') {
      const dpId = String(payload?.dp_id || '').trim();
      const type = String(payload?.type || '').toUpperCase();
      const warehouseId = String(payload?.warehouse_id || '').trim() || null;

      if (!dpId || (type !== 'NFI' && type !== 'LPG')) {
        return NextResponse.json(
          { error: 'Valid DP ID and connection type (NFI/LPG) are required.' },
          { status: 400 }
        );
      }

      const patch =
        type === 'NFI' ? { nfi_warehouse_id: warehouseId } : { lpg_warehouse_id: warehouseId };

      const { data: updated, error } = await supabase
        .from('distribution_points')
        .update(patch)
        .eq('id', dpId)
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: updated,
        message: `${type} warehouse connection saved!`,
      });
    }

    // ================= PARTNERS =================
    if (action === 'create_partner') {
      const name = String(payload?.name || '').trim();
      const type = String(payload?.type || 'Partner').trim();
      const contact_person = String(payload?.contact_person || '').trim() || null;
      const email = String(payload?.email || '').trim() || null;
      const phone = String(payload?.phone || '').trim() || null;

      if (!name || !type) {
        return NextResponse.json(
          { error: 'Organization Name and Partner Type are required.' },
          { status: 400 }
        );
      }

      const { data: created, error } = await supabase
        .from('partners')
        .insert([{ name, type, contact_person, email, phone }])
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: created,
        message: 'Partner registered successfully!',
      });
    }

    if (action === 'update_partner') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      const id = String(payload?.id || '').trim();
      const name = String(payload?.name || '').trim();
      const type = String(payload?.type || 'Partner').trim();
      const contact_person = String(payload?.contact_person || '').trim() || null;
      const email = String(payload?.email || '').trim() || null;
      const phone = String(payload?.phone || '').trim() || null;

      if (!id || !name || !type) {
        return NextResponse.json(
          { error: 'Partner ID, Name, and Type are required.' },
          { status: 400 }
        );
      }

      const { data: updated, error } = await supabase
        .from('partners')
        .update({ name, type, contact_person, email, phone })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        item: updated,
        message: 'Partner updated successfully!',
      });
    }

    if (action === 'delete_partner') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Partner ID is required.' }, { status: 400 });

      const { error } = await supabase.from('partners').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Partner deleted permanently.' });
    }

    // ================= PAGE DESIGNER (LOGIN SCREEN SETTINGS) =================
    if (action === 'save_page_design') {
      const settings = payload?.settings;
      if (!settings || typeof settings !== 'object') {
        return NextResponse.json({ error: 'Design settings payload is required.' }, { status: 400 });
      }

      const { error } = await supabase.from('app_settings').upsert(
        [
          {
            id: 'login_page_design',
            settings,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'Page design published across Login & Sidebar!',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Master setup operation failed.' },
      { status: 500 }
    );
  }
}