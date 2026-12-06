import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

const VALID_STATUSES = new Set(['Active', 'Pending', 'Hold', 'Inactive']);

function isCoreAdminRole(roleName?: string | null): boolean {
  const up = String(roleName || '').trim().toUpperCase();
  return up.includes('SUPER ADMIN') || up === 'ADMIN' || up.includes('WEB ADMIN');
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

    const [rolesRes, dpsRes, whsRes, usersRes] = await Promise.all([
      supabase.from('user_roles').select('*').order('created_at', { ascending: true }),
      supabase
        .from('distribution_points')
        .select('id, name, code, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
      supabase
        .from('profiles')
        .select(
          `
          id, email, full_name, phone, designation, role_id, status, created_at,
          user_roles (id, role_name),
          user_warehouses (warehouse_id),
          user_dps (dp_id)
        `
        )
        .order('created_at', { ascending: false }),
    ]);

    if (usersRes.error) throw usersRes.error;

    const mappedUsers = (usersRes.data || []).map((u: any) => {
      const roleObj = Array.isArray(u.user_roles) ? u.user_roles[0] : u.user_roles;
      return {
        id: u.id,
        email: u.email,
        full_name: u.full_name || '',
        phone: u.phone || '',
        designation: u.designation || '',
        role_id: u.role_id || '',
        status: u.status || 'Active',
        created_at: u.created_at,
        user_roles: roleObj || null,
        assigned_wh_ids: (u.user_warehouses || []).map((w: any) => String(w.warehouse_id)),
        assigned_dp_ids: (u.user_dps || []).map((d: any) => String(d.dp_id)),
      };
    });

    return NextResponse.json(
      {
        ok: true,
        current_user_id: auth.userId,
        users: mappedUsers,
        roles: rolesRes.data || [],
        distribution_points: dpsRes.data || [],
        warehouses: whsRes.data || [],
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load user registry.' },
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

    // ১. নতুন ইউজার তৈরি (সার্ভারে bcrypt হ্যাশিং)
    if (action === 'create_user') {
      const email = String(payload?.email || '').trim().toLowerCase();
      const full_name = String(payload?.full_name || '').trim();
      const phone = String(payload?.phone || '').trim() || null;
      const designation = String(payload?.designation || '').trim() || null;
      const role_id = String(payload?.role_id || '').trim();
      const status = VALID_STATUSES.has(payload?.status) ? payload.status : 'Active';
      const password = String(payload?.password || '');

      if (!email || !full_name || !role_id) {
        return NextResponse.json(
          { error: 'Full Name, Email Address, and Role are required.' },
          { status: 400 }
        );
      }
      if (password.length < 8) {
        return NextResponse.json(
          { error: 'Password must be at least 8 characters long.' },
          { status: 400 }
        );
      }

      const { data: dup } = await supabase
        .from('profiles')
        .select('id')
        .ilike('email', email)
        .limit(1)
        .maybeSingle();

      if (dup) {
        return NextResponse.json(
          { error: 'A user with this email address already exists!' },
          { status: 409 }
        );
      }

      const password_hash = bcrypt.hashSync(password, bcrypt.genSaltSync(10));
      const { error: insErr } = await supabase.from('profiles').insert([
        {
          id: crypto.randomUUID(),
          email,
          full_name,
          phone,
          designation,
          role_id,
          status,
          password_hash,
        },
      ]);

      if (insErr) throw insErr;

      return NextResponse.json({ ok: true, message: 'New secured user created successfully!' });
    }

    // ২. ইউজার এডিট + ঐচ্ছিক হার্ড পাসওয়ার্ড রিসেট (Common Master Password যাচাইসহ)
    if (action === 'update_user') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      const full_name = String(payload?.full_name || '').trim();
      const phone = String(payload?.phone || '').trim() || null;
      const designation = String(payload?.designation || '').trim() || null;
      const role_id = String(payload?.role_id || '').trim();
      const status = VALID_STATUSES.has(payload?.status) ? payload.status : 'Active';
      const resetPassword = Boolean(payload?.reset_password);
      const newPassword = String(payload?.password || '');

      if (!id || !full_name || !role_id) {
        return NextResponse.json(
          { error: 'User ID, Full Name, and Role are required.' },
          { status: 400 }
        );
      }

      if (id === auth.userId && status !== 'Active') {
        return NextResponse.json(
          { error: 'You cannot deactivate your own active Super Admin account.' },
          { status: 400 }
        );
      }

      const updateData: Record<string, any> = {
        full_name,
        phone,
        designation,
        role_id,
        status,
      };

      if (resetPassword) {
        if (newPassword.length < 8) {
          return NextResponse.json(
            { error: 'New password must be at least 8 characters long.' },
            { status: 400 }
          );
        }
        updateData.password_hash = bcrypt.hashSync(newPassword, bcrypt.genSaltSync(10));
      }

      const { error: updErr } = await supabase.from('profiles').update(updateData).eq('id', id);
      if (updErr) throw updErr;

      // অ্যাকাউন্ট ইনঅ্যাক্টিভ/হোল্ড বা পাসওয়ার্ড রিসেট হলে চালু সেশন রিভোক
      if (status !== 'Active' || resetPassword) {
        await supabase
          .from('user_sessions')
          .update({
            revoked_at: new Date().toISOString(),
            revoked_by: auth.userId,
            revoke_reason: resetPassword ? 'admin_password_reset' : `status_${status.toLowerCase()}`,
          })
          .eq('user_id', id)
          .is('revoked_at', null);
      }

      return NextResponse.json({ ok: true, message: 'User configuration updated successfully!' });
    }

    // ৩. ইউজার স্ট্যাটাস পরিবর্তন (Common Master Password যাচাইসহ)
    if (action === 'update_status') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      const nextStatus = String(payload?.status || '').trim();

      if (!id || !VALID_STATUSES.has(nextStatus)) {
        return NextResponse.json({ error: 'Valid User ID and status are required.' }, { status: 400 });
      }
      if (id === auth.userId && nextStatus !== 'Active') {
        return NextResponse.json(
          { error: 'You cannot change your own account status away from Active.' },
          { status: 400 }
        );
      }

      const { error: updErr } = await supabase
        .from('profiles')
        .update({ status: nextStatus })
        .eq('id', id);
      if (updErr) throw updErr;

      if (nextStatus !== 'Active') {
        await supabase
          .from('user_sessions')
          .update({
            revoked_at: new Date().toISOString(),
            revoked_by: auth.userId,
            revoke_reason: `status_${nextStatus.toLowerCase()}`,
          })
          .eq('user_id', id)
          .is('revoked_at', null);
      }

      return NextResponse.json({ ok: true, message: `User status updated to ${nextStatus}.` });
    }

    // ৪. ইউজার ডিলিট (Common Master Password যাচাই + নিজের অ্যাকাউন্ট সুরক্ষা)
    if (action === 'delete_user') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });

      if (id === auth.userId) {
        return NextResponse.json(
          { error: 'You cannot delete your own currently logged-in Super Admin account.' },
          { status: 400 }
        );
      }

      const { data: targetUser } = await supabase
        .from('profiles')
        .select('id, user_roles(role_name)')
        .eq('id', id)
        .maybeSingle();

      if (!targetUser) {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }

      // সিস্টেমে কমপক্ষে ১ জন Super Admin থাকা নিশ্চিত করা
      const targetRoleObj = Array.isArray((targetUser as any).user_roles)
        ? (targetUser as any).user_roles[0]
        : (targetUser as any).user_roles;
      if (isCoreAdminRole(targetRoleObj?.role_name)) {
        const { data: allProfiles } = await supabase
          .from('profiles')
          .select('id, user_roles(role_name)');
        const adminCount = (allProfiles || []).filter((p: any) => {
          const ro = Array.isArray(p.user_roles) ? p.user_roles[0] : p.user_roles;
          return isCoreAdminRole(ro?.role_name);
        }).length;
        if (adminCount <= 1) {
          return NextResponse.json(
            { error: 'Cannot delete the last remaining Admin / Super Admin account.' },
            { status: 400 }
          );
        }
      }

      await supabase.from('user_sessions').delete().eq('user_id', id);
      await supabase.from('user_dps').delete().eq('user_id', id);
      await supabase.from('user_warehouses').delete().eq('user_id', id);

      const { error: delErr } = await supabase.from('profiles').delete().eq('id', id);
      if (delErr) throw delErr;

      return NextResponse.json({ ok: true, message: 'User deleted permanently.' });
    }

    // ৫. Facility Access (DP & Warehouse অ্যাসাইনমেন্ট)
    if (action === 'save_facilities') {
      const userId = String(payload?.user_id || '').trim();
      const dpIds: string[] = Array.from(
        new Set((Array.isArray(payload?.dp_ids) ? payload.dp_ids : []).map(String).filter(Boolean))
      );
      const whIds: string[] = Array.from(
        new Set((Array.isArray(payload?.wh_ids) ? payload.wh_ids : []).map(String).filter(Boolean))
      );

      if (!userId) {
        return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });
      }

      await Promise.all([
        supabase.from('user_warehouses').delete().eq('user_id', userId),
        supabase.from('user_dps').delete().eq('user_id', userId),
      ]);

      if (whIds.length > 0) {
        const { error: whErr } = await supabase
          .from('user_warehouses')
          .insert(whIds.map((whId) => ({ user_id: userId, warehouse_id: whId })));
        if (whErr) throw whErr;
      }

      if (dpIds.length > 0) {
        const { error: dpErr } = await supabase
          .from('user_dps')
          .insert(dpIds.map((dpId) => ({ user_id: userId, dp_id: dpId })));
        if (dpErr) throw dpErr;
      }

      return NextResponse.json({
        ok: true,
        assigned_dp_ids: dpIds,
        assigned_wh_ids: whIds,
        message: 'Facility access saved securely to database!',
      });
    }

    // ৬. বাল্ক ইউজার আপলোড (সার্ভার-সাইড bcrypt হ্যাশিং)
    if (action === 'bulk_upload') {
      const rows = Array.isArray(payload?.rows) ? payload.rows : [];
      if (rows.length === 0) {
        return NextResponse.json({ error: 'No valid users to process.' }, { status: 400 });
      }

      const { data: existingProfiles } = await supabase.from('profiles').select('id, email');
      const emailMap = new Map(
        (existingProfiles || []).map((p: any) => [String(p.email || '').toLowerCase(), p.id])
      );

      let inserted = 0;
      let updated = 0;
      let failed = 0;

      for (const row of rows) {
        const act = String(row?.action || 'Skip');
        const email = String(row?.email || '').trim().toLowerCase();
        const full_name = String(row?.full_name || '').trim();
        const role_id = String(row?.role_id || '').trim();
        if (act === 'Skip' || !email || !full_name || !role_id) continue;

        const basePayload = {
          email,
          full_name,
          designation: row?.designation ? String(row.designation).trim() : null,
          phone: row?.phone ? String(row.phone).trim() : null,
          role_id,
          status: 'Active',
        };

        const existingId = emailMap.get(email);
        if (act === 'Update' && existingId) {
          const { error } = await supabase
            .from('profiles')
            .update(basePayload)
            .eq('id', existingId);
          if (error) failed++;
          else updated++;
        } else if (act === 'Insert' && !existingId) {
          const rawPass = String(row?.password || '');
          if (rawPass.length < 8) {
            failed++;
            continue;
          }
          const password_hash = bcrypt.hashSync(rawPass, bcrypt.genSaltSync(10));
          const newId = crypto.randomUUID();
          const { error } = await supabase
            .from('profiles')
            .insert([{ id: newId, ...basePayload, password_hash }]);
          if (error) failed++;
          else {
            emailMap.set(email, newId);
            inserted++;
          }
        }
      }

      return NextResponse.json({
        ok: true,
        inserted,
        updated,
        failed,
        message: `Bulk Upload Complete! Inserted: ${inserted}, Updated: ${updated}, Failed: ${failed}`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'User management operation failed.' },
      { status: 500 }
    );
  }
}