import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

function isBcryptHash(val: string): boolean {
  return /^\$2[aby]\$\d{2}\$.{53}$/.test(val);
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

    const [profileRes, dpLinksRes, whLinksRes, sessionsRes, totalDpsRes, totalWhsRes] =
      await Promise.all([
        supabase
          .from('profiles')
          .select(
            `
            id, email, full_name, phone, designation, role_id, status, created_at,
            user_roles (id, role_name, description)
          `
          )
          .eq('id', auth.userId)
          .maybeSingle(),
        supabase.from('user_dps').select('dp_id').eq('user_id', auth.userId),
        supabase.from('user_warehouses').select('warehouse_id').eq('user_id', auth.userId),
        supabase
          .from('user_sessions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', auth.userId)
          .is('revoked_at', null),
        supabase.from('distribution_points').select('id', { count: 'exact', head: true }),
        supabase.from('warehouses').select('id', { count: 'exact', head: true }),
      ]);

    if (profileRes.error || !profileRes.data) {
      return NextResponse.json({ error: 'Profile record not found.' }, { status: 404 });
    }

    const dpIds = Array.from(
      new Set((dpLinksRes.data || []).map((r: any) => String(r.dp_id)).filter(Boolean))
    );
    const whIds = Array.from(
      new Set((whLinksRes.data || []).map((r: any) => String(r.warehouse_id)).filter(Boolean))
    );

    const [assignedDpsRes, assignedWhsRes] = await Promise.all([
      auth.isSuperAdmin
        ? supabase
            .from('distribution_points')
            .select('id, name, code, location_name')
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true })
        : dpIds.length > 0
        ? supabase
            .from('distribution_points')
            .select('id, name, code, location_name')
            .in('id', dpIds)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      auth.isSuperAdmin
        ? supabase
            .from('warehouses')
            .select('id, name, code, location_name')
            .order('name', { ascending: true })
        : whIds.length > 0
        ? supabase
            .from('warehouses')
            .select('id, name, code, location_name')
            .in('id', whIds)
            .order('name', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]);

    const rawProfile: any = profileRes.data;
    const roleObj = Array.isArray(rawProfile.user_roles)
      ? rawProfile.user_roles[0]
      : rawProfile.user_roles;

    return NextResponse.json(
      {
        ok: true,
        profile: {
          id: rawProfile.id,
          email: rawProfile.email || '',
          full_name: rawProfile.full_name || '',
          phone: rawProfile.phone || '',
          designation: rawProfile.designation || '',
          status: rawProfile.status || 'Active',
          created_at: rawProfile.created_at || null,
          role_name: roleObj?.role_name || auth.roleName || 'User',
          role_description: roleObj?.description || '',
          is_super_admin: auth.isSuperAdmin,
        },
        access: {
          has_full_access: auth.isSuperAdmin,
          total_system_dps: totalDpsRes.count || 0,
          total_system_whs: totalWhsRes.count || 0,
          assigned_dps: assignedDpsRes.data || [],
          assigned_warehouses: assignedWhsRes.data || [],
          active_session_count: sessionsRes.count || 1,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load profile data.' },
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

    const body = await req.json();
    const { action, payload } = body || {};
    const supabase = getGdtAdminSupabase();

    if (action === 'update_profile') {
      const full_name = String(payload?.full_name || '').trim();
      const phone = String(payload?.phone || '').trim() || null;
      const designation = String(payload?.designation || '').trim() || null;

      if (full_name.length < 2) {
        return NextResponse.json(
          { error: 'Full Name must be at least 2 characters.' },
          { status: 400 }
        );
      }

      const { data: updated, error } = await supabase
        .from('profiles')
        .update({ full_name, phone, designation })
        .eq('id', auth.userId)
        .select('id, email, full_name, phone, designation, status')
        .single();

      if (error) throw error;

      return NextResponse.json({
        ok: true,
        profile: updated,
        message: 'Profile details updated successfully!',
      });
    }

    if (action === 'change_password') {
      const currentPassword = String(payload?.current_password || '');
      const newPassword = String(payload?.new_password || '');
      const confirmPassword = String(payload?.confirm_password || '');

      if (!currentPassword || !newPassword) {
        return NextResponse.json(
          { error: 'Current password and new password are required.' },
          { status: 400 }
        );
      }
      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: 'New password must be at least 8 characters long.' },
          { status: 400 }
        );
      }
      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: 'New password and confirmation do not match.' },
          { status: 400 }
        );
      }
      if (currentPassword === newPassword) {
        return NextResponse.json(
          { error: 'New password must be different from your current password.' },
          { status: 400 }
        );
      }

      const { data: userRow, error: fetchErr } = await supabase
        .from('profiles')
        .select('id, password_hash')
        .eq('id', auth.userId)
        .maybeSingle();

      if (fetchErr || !userRow?.password_hash) {
        return NextResponse.json(
          { error: 'Unable to verify your current account credentials.' },
          { status: 404 }
        );
      }

      const stored = String(userRow.password_hash);
      const isValidCurrent = isBcryptHash(stored)
        ? bcrypt.compareSync(currentPassword, stored)
        : currentPassword === stored;

      if (!isValidCurrent) {
        return NextResponse.json(
          { error: 'Current password is incorrect!' },
          { status: 403 }
        );
      }

      const nextHash = bcrypt.hashSync(newPassword, bcrypt.genSaltSync(10));
      const { error: updErr } = await supabase
        .from('profiles')
        .update({ password_hash: nextHash })
        .eq('id', auth.userId);

      if (updErr) throw updErr;

      return NextResponse.json({
        ok: true,
        message: 'Password updated securely!',
      });
    }

    if (action === 'logout_all_sessions') {
      const { error } = await supabase
        .from('user_sessions')
        .update({
          revoked_at: new Date().toISOString(),
          revoked_by: auth.userId,
          revoke_reason: 'user_logout_all_devices',
        })
        .eq('user_id', auth.userId)
        .is('revoked_at', null);

      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'All active sessions revoked. Redirecting to login...',
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Profile action failed.' },
      { status: 500 }
    );
  }
}