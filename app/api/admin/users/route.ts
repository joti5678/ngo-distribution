import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import { extractClientIp, getVerifiedSessionFromRequest } from '@/lib/authSession';
import { parseUserAgent, writeSecurityAuditLog } from '@/lib/auditLogger';
import { USER_BADGE_MAP } from '@/lib/userBadges';

export const maxDuration = 60;

const VALID_STATUSES = new Set(['Active', 'Pending', 'Hold', 'Inactive']);

function isCoreAdminRole(roleName?: string | null): boolean {
  const up = String(roleName || '').trim().toUpperCase();
  return up.includes('SUPER ADMIN') || up === 'ADMIN' || up.includes('WEB ADMIN');
}

function sanitizeBadgeKey(raw?: unknown): string | null {
  const key = String(raw || '').trim();
  if (!key) return null;
  return USER_BADGE_MAP[key] ? key : null;
}

async function resolveRoleNameById(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  roleId: string
): Promise<string | null> {
  if (!roleId) return null;
  const { data } = await supabase
    .from('user_roles')
    .select('role_name')
    .eq('id', roleId)
    .maybeSingle();
  return data?.role_name ? String(data.role_name).trim() : null;
}

function classifySessionStatus(
  sess: any,
  nowMs: number
): { is_active: boolean; status_label: string } {
  const expMs = sess?.expires_at ? new Date(sess.expires_at).getTime() : 0;
  const isExpired = !expMs || isNaN(expMs) || expMs <= nowMs;

  if (!sess?.revoked_at && !isExpired) {
    return { is_active: true, status_label: 'Active' };
  }

  const reason = String(sess?.revoke_reason || '').toLowerCase();
  if (reason.includes('force_logout_device')) {
    return { is_active: false, status_label: 'Device Force Revoked' };
  }
  if (reason.includes('force_logout')) {
    return { is_active: false, status_label: 'Force Revoked (All)' };
  }
  if (reason.includes('password_reset')) {
    return { is_active: false, status_label: 'Revoked (Pwd Reset)' };
  }
  if (reason.startsWith('status_')) {
    return { is_active: false, status_label: 'Revoked (Status Change)' };
  }
  if (reason.includes('idle')) {
    return { is_active: false, status_label: 'Idle Timeout' };
  }
  if (reason.includes('absolute') || isExpired) {
    return { is_active: false, status_label: 'Shift Expired' };
  }
  if (reason.includes('logout')) {
    return { is_active: false, status_label: 'Logged Out' };
  }
  return { is_active: false, status_label: 'Ended' };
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
    const mode = (req.nextUrl.searchParams.get('mode') || '').trim();
    const signed = getVerifiedSessionFromRequest(req);
    const currentSid = signed?.sid ? String(signed.sid) : null;
    const nowMs = Date.now();

    // মোড ১: নির্দিষ্ট ইউজারের ডিভাইস সেশন হিস্ট্রি + ফরেনসিক অডিট লগ
    if (mode === 'user_logs') {
      const targetUserId = (req.nextUrl.searchParams.get('userId') || '').trim();
      if (!targetUserId) {
        return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });
      }

      const { data: rawSessions, error: sessErr } = await supabase
        .from('user_sessions')
        .select(
          'id, user_id, user_email, user_name, role_name, ip_address, user_agent, created_at, last_active_at, expires_at, revoked_at, revoke_reason'
        )
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(1000);

      if (sessErr) throw sessErr;

      let auditLogs: any[] = [];
      try {
        const { data: logsData, error: logErr } = await supabase
          .from('security_audit_logs')
          .select('*')
          .or(`target_user_id.eq.${targetUserId},actor_user_id.eq.${targetUserId}`)
          .order('created_at', { ascending: false })
          .limit(500);
        if (!logErr && Array.isArray(logsData)) {
          auditLogs = logsData;
        }
      } catch {
        auditLogs = [];
      }

      const sessions = (rawSessions || []).map((s: any) => {
        const device = parseUserAgent(s.user_agent);
        const { is_active, status_label } = classifySessionStatus(s, nowMs);
        return {
          id: String(s.id),
          user_id: String(s.user_id),
          ip_address: s.ip_address || 'Unknown IP',
          user_agent: s.user_agent || 'Unknown Device',
          device_type: device.device_type,
          os: device.os,
          browser: device.browser,
          device_label: device.label,
          created_at: s.created_at,
          last_active_at: s.last_active_at || s.created_at,
          expires_at: s.expires_at,
          revoked_at: s.revoked_at || null,
          revoke_reason: s.revoke_reason || null,
          is_active,
          status_label,
          is_current_session: Boolean(currentSid && String(s.id) === currentSid),
        };
      });

      const activeSessions = sessions.filter((s) => s.is_active);

      return NextResponse.json(
        {
          ok: true,
          current_session_id: currentSid,
          active_sessions: activeSessions,
          sessions,
          audit_logs: auditLogs,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // মোড ২: গ্লোবাল ফরেনসিক সিকিউরিটি অডিট লগ
    if (mode === 'global_audit_logs') {
      let logs: any[] = [];
      let tableMissing = false;
      try {
        const { data, error } = await supabase
          .from('security_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1000);
        if (error) {
          tableMissing = true;
        } else {
          logs = data || [];
        }
      } catch {
        tableMissing = true;
      }

      return NextResponse.json(
        {
          ok: true,
          table_missing: tableMissing,
          logs,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // মোড ৩: মূল ইউজার রেজিস্ট্রি + badge_key + লাইভ ডিভাইস কাউন্ট ও Last Login সামারি
    const [rolesRes, dpsRes, whsRes, usersRes, recentSessionsRes] = await Promise.all([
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
          id, email, full_name, phone, designation, role_id, role, badge_key, status, created_at,
          user_roles (id, role_name),
          user_warehouses (warehouse_id),
          user_dps (dp_id)
        `
        )
        .order('created_at', { ascending: false }),
      supabase
        .from('user_sessions')
        .select('id, user_id, ip_address, user_agent, created_at, last_active_at, expires_at, revoked_at')
        .order('created_at', { ascending: false })
        .limit(5000),
    ]);

    if (usersRes.error) throw usersRes.error;

    const sessionStatsByUser = new Map<
      string,
      {
        active_device_count: number;
        total_login_count: number;
        last_login_at: string | null;
        last_active_at: string | null;
        last_login_ip: string | null;
        last_device_label: string | null;
      }
    >();

    for (const s of recentSessionsRes.data || []) {
      const uid = String(s.user_id || '').trim();
      if (!uid) continue;
      let rec = sessionStatsByUser.get(uid);
      if (!rec) {
        const parsed = parseUserAgent(s.user_agent);
        rec = {
          active_device_count: 0,
          total_login_count: 0,
          last_login_at: s.created_at || null,
          last_active_at: s.last_active_at || s.created_at || null,
          last_login_ip: s.ip_address || null,
          last_device_label: parsed.label,
        };
        sessionStatsByUser.set(uid, rec);
      }
      rec.total_login_count += 1;
      const { is_active } = classifySessionStatus(s, nowMs);
      if (is_active) {
        rec.active_device_count += 1;
      }
    }

    let staleRoleCount = 0;

    const mappedUsers = (usersRes.data || []).map((u: any) => {
      const roleObj = Array.isArray(u.user_roles) ? u.user_roles[0] : u.user_roles;
      const expectedRoleName = roleObj?.role_name ? String(roleObj.role_name).trim() : '';
      const storedLegacyRole = u.role ? String(u.role).trim() : null;
      const isRoleMismatched = Boolean(expectedRoleName && storedLegacyRole !== expectedRoleName);
      if (isRoleMismatched) staleRoleCount += 1;

      const sStat = sessionStatsByUser.get(String(u.id));

      return {
        id: u.id,
        email: u.email,
        full_name: u.full_name || '',
        phone: u.phone || '',
        designation: u.designation || '',
        role_id: u.role_id || '',
        badge_key: u.badge_key ? String(u.badge_key).trim() : null,
        legacy_role: storedLegacyRole,
        is_role_mismatched: isRoleMismatched,
        status: u.status || 'Active',
        created_at: u.created_at,
        user_roles: roleObj || null,
        assigned_wh_ids: (u.user_warehouses || []).map((w: any) => String(w.warehouse_id)),
        assigned_dp_ids: (u.user_dps || []).map((d: any) => String(d.dp_id)),
        active_device_count: sStat?.active_device_count || 0,
        total_login_count: sStat?.total_login_count || 0,
        last_login_at: sStat?.last_login_at || null,
        last_active_at: sStat?.last_active_at || null,
        last_login_ip: sStat?.last_login_ip || null,
        last_device_label: sStat?.last_device_label || null,
      };
    });

    return NextResponse.json(
      {
        ok: true,
        current_user_id: auth.userId,
        current_session_id: currentSid,
        stale_role_count: staleRoleCount,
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
  const clientIp = extractClientIp(req);
  const userAgent = (req.headers.get('user-agent') || 'Unknown Device').slice(0, 300);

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
    const signed = getVerifiedSessionFromRequest(req);
    const currentSid = signed?.sid ? String(signed.sid) : null;

    const verifyMasterWithAudit = async (attemptedAction: string, targetEmail?: string | null) => {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        await writeSecurityAuditLog(supabase, {
          event_type: 'WRONG_MASTER_PWD',
          severity: 'CRITICAL',
          actor_user_id: auth.userId,
          actor_email: auth.userEmail,
          actor_name: auth.userName,
          target_email: targetEmail || null,
          ip_address: clientIp,
          user_agent: userAgent,
          summary: `Invalid Common Master Password entered during "${attemptedAction}".`,
        });
        return false;
      }
      return true;
    };

    // ১. নতুন ইউজার তৈরি
    if (action === 'create_user') {
      const email = String(payload?.email || '').trim().toLowerCase();
      const full_name = String(payload?.full_name || '').trim();
      const phone = String(payload?.phone || '').trim() || null;
      const designation = String(payload?.designation || '').trim() || null;
      const role_id = String(payload?.role_id || '').trim();
      const badge_key = sanitizeBadgeKey(payload?.badge_key);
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

      const resolvedRoleName = await resolveRoleNameById(supabase, role_id);
      if (!resolvedRoleName) {
        return NextResponse.json(
          { error: 'Selected role does not exist in the system.' },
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

      const newUserId = crypto.randomUUID();
      const password_hash = bcrypt.hashSync(password, bcrypt.genSaltSync(10));
      const { error: insErr } = await supabase.from('profiles').insert([
        {
          id: newUserId,
          email,
          full_name,
          phone,
          designation,
          role_id,
          role: resolvedRoleName,
          badge_key,
          status,
          password_hash,
        },
      ]);

      if (insErr) throw insErr;

      await writeSecurityAuditLog(supabase, {
        event_type: 'USER_CREATED',
        severity: 'INFO',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: newUserId,
        target_email: email,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Created user "${full_name}" (${email}) with role "${resolvedRoleName}".`,
      });

      return NextResponse.json({
        ok: true,
        message: `New secured user "${full_name}" (${resolvedRoleName}) created successfully!`,
      });
    }

    // ২. ইউজার এডিট + ঐচ্ছিক হার্ড পাসওয়ার্ড রিসেট
    if (action === 'update_user') {
      const id = String(payload?.id || '').trim();
      const { data: targetRow } = await supabase
        .from('profiles')
        .select('email, full_name')
        .eq('id', id)
        .maybeSingle();

      if (!(await verifyMasterWithAudit('update_user', targetRow?.email || null))) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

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

      const resolvedRoleName = await resolveRoleNameById(supabase, role_id);
      if (!resolvedRoleName) {
        return NextResponse.json(
          { error: 'Selected role does not exist in the system.' },
          { status: 400 }
        );
      }

      if (id === auth.userId && status !== 'Active') {
        return NextResponse.json(
          { error: 'You cannot deactivate your own active Super Admin account.' },
          { status: 400 }
        );
      }

      if (id === auth.userId && !isCoreAdminRole(resolvedRoleName)) {
        return NextResponse.json(
          { error: 'You cannot remove Admin / Super Admin role from your own logged-in account.' },
          { status: 400 }
        );
      }

      const updateData: Record<string, any> = {
        full_name,
        phone,
        designation,
        role_id,
        role: resolvedRoleName,
        status,
      };

      if (payload && 'badge_key' in payload) {
        updateData.badge_key = sanitizeBadgeKey(payload.badge_key);
      }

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

      if (status !== 'Active' || resetPassword) {
        await supabase
          .from('user_sessions')
          .update({
            revoked_at: new Date().toISOString(),
            revoked_by: auth.userId,
            revoke_reason: resetPassword
              ? 'admin_password_reset'
              : `status_${status.toLowerCase()}`,
          })
          .eq('user_id', id)
          .is('revoked_at', null);
      }

      await writeSecurityAuditLog(supabase, {
        event_type: resetPassword ? 'USER_PASSWORD_RESET' : 'USER_UPDATED',
        severity: resetPassword ? 'WARN' : 'INFO',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: id,
        target_email: targetRow?.email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Updated user "${full_name}" (Role: ${resolvedRoleName}, Status: ${status}${
          resetPassword ? ', Password Hard-Reset' : ''
        }).`,
      });

      return NextResponse.json({
        ok: true,
        message: `User "${full_name}" updated (${resolvedRoleName}) successfully!`,
      });
    }

    // ২বি. স্পোর্টি ইউজার ব্যাজ ও ডেজিগনেশন পরিবর্তন (Badge Studio থেকে ১-ক্লিক সেভ)
    if (action === 'update_badge') {
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });

      const rawKey = payload?.badge_key ? String(payload.badge_key).trim() : '';
      if (rawKey && !USER_BADGE_MAP[rawKey]) {
        return NextResponse.json({ error: 'Selected badge is invalid.' }, { status: 400 });
      }
      const nextBadgeKey = rawKey ? rawKey : null;
      const hasDesignation = Boolean(payload && 'designation' in payload);
      const nextDesignation = hasDesignation
        ? String(payload.designation || '').trim() || null
        : undefined;

      const { data: targetRow } = await supabase
        .from('profiles')
        .select('email, full_name, designation')
        .eq('id', id)
        .maybeSingle();

      const updateFields: Record<string, any> = { badge_key: nextBadgeKey };
      if (hasDesignation) {
        updateFields.designation = nextDesignation;
      }

      const { error: updErr } = await supabase
        .from('profiles')
        .update(updateFields)
        .eq('id', id);
      if (updErr) throw updErr;

      const badgeLabel = nextBadgeKey ? USER_BADGE_MAP[nextBadgeKey].label : 'Default Theme';
      await writeSecurityAuditLog(supabase, {
        event_type: 'USER_BADGE_UPDATED',
        severity: 'INFO',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: id,
        target_email: targetRow?.email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Updated badge theme for "${targetRow?.full_name || id}" to "${badgeLabel}"${
          hasDesignation ? ` (Designation: "${nextDesignation || 'None'}")` : ''
        }.`,
      });

      return NextResponse.json({
        ok: true,
        badge_key: nextBadgeKey,
        designation: hasDesignation ? nextDesignation || '' : targetRow?.designation || '',
        message: hasDesignation
          ? `Saved "${badgeLabel}" theme & designation!`
          : nextBadgeKey
          ? `Badge theme updated to "${badgeLabel}"!`
          : 'Badge reset to default theme!',
      });
    }

    // ৩. ইউজার স্ট্যাটাস পরিবর্তন
    if (action === 'update_status') {
      const id = String(payload?.id || '').trim();
      const nextStatus = String(payload?.status || '').trim();
      const { data: targetRow } = await supabase
        .from('profiles')
        .select('email, full_name')
        .eq('id', id)
        .maybeSingle();

      if (!(await verifyMasterWithAudit('update_status', targetRow?.email || null))) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      if (!id || !VALID_STATUSES.has(nextStatus)) {
        return NextResponse.json(
          { error: 'Valid User ID and status are required.' },
          { status: 400 }
        );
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

      await writeSecurityAuditLog(supabase, {
        event_type: 'USER_STATUS_CHANGED',
        severity: nextStatus === 'Active' ? 'INFO' : 'WARN',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: id,
        target_email: targetRow?.email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Changed status of "${targetRow?.full_name || id}" to "${nextStatus}".`,
      });

      return NextResponse.json({ ok: true, message: `User status updated to ${nextStatus}.` });
    }

    // ৪এ. নির্দিষ্ট একটি ডিভাইস সেশন ফোর্স লগআউট
    if (action === 'force_logout_device') {
      const sessionId = String(payload?.session_id || '').trim();
      const targetUserId = String(payload?.user_id || '').trim();

      const { data: sessRow } = await supabase
        .from('user_sessions')
        .select('id, user_id, user_email, ip_address, user_agent, revoked_at')
        .eq('id', sessionId)
        .maybeSingle();

      if (!(await verifyMasterWithAudit('force_logout_device', sessRow?.user_email || null))) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      if (!sessionId || !sessRow) {
        return NextResponse.json({ error: 'Session record not found.' }, { status: 404 });
      }

      if (currentSid && sessionId === currentSid) {
        return NextResponse.json(
          { error: 'Use the Logout button in the sidebar to sign out of your current device.' },
          { status: 400 }
        );
      }

      const { error: revErr } = await supabase
        .from('user_sessions')
        .update({
          revoked_at: new Date().toISOString(),
          revoked_by: auth.userId,
          revoke_reason: 'admin_force_logout_device',
        })
        .eq('id', sessionId)
        .is('revoked_at', null);
      if (revErr) throw revErr;

      const devInfo = parseUserAgent(sessRow.user_agent);
      await writeSecurityAuditLog(supabase, {
        event_type: 'FORCE_LOGOUT_DEVICE',
        severity: 'WARN',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: targetUserId || sessRow.user_id || null,
        target_email: sessRow.user_email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Force logged out single device (${devInfo.label}, IP: ${
          sessRow.ip_address || 'unknown'
        }) for ${sessRow.user_email || 'user'}.`,
        metadata: { session_id: sessionId, target_ip: sessRow.ip_address || null },
      });

      return NextResponse.json({
        ok: true,
        message: `Device (${devInfo.label}) has been force logged out.`,
      });
    }

    // ৪বি. ইউজারের সব ডিভাইস একসাথে ফোর্স লগআউট
    if (action === 'force_logout') {
      const id = String(payload?.id || '').trim();
      const { data: targetRow } = await supabase
        .from('profiles')
        .select('email, full_name')
        .eq('id', id)
        .maybeSingle();

      if (!(await verifyMasterWithAudit('force_logout_all', targetRow?.email || null))) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      if (!id) return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });
      if (id === auth.userId) {
        return NextResponse.json(
          { error: 'Use the Logout button in the sidebar to sign out of your own session.' },
          { status: 400 }
        );
      }

      const { error: revErr } = await supabase
        .from('user_sessions')
        .update({
          revoked_at: new Date().toISOString(),
          revoked_by: auth.userId,
          revoke_reason: 'admin_force_logout',
        })
        .eq('user_id', id)
        .is('revoked_at', null);
      if (revErr) throw revErr;

      await writeSecurityAuditLog(supabase, {
        event_type: 'FORCE_LOGOUT_ALL',
        severity: 'WARN',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: id,
        target_email: targetRow?.email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Force logged out ALL active devices for "${targetRow?.full_name || id}".`,
      });

      return NextResponse.json({
        ok: true,
        message: 'All active sessions for this user have been revoked immediately.',
      });
    }

    // ৫. ইউজার ডিলিট
    if (action === 'delete_user') {
      const id = String(payload?.id || '').trim();
      const { data: targetUser } = await supabase
        .from('profiles')
        .select('id, email, full_name, user_roles(role_name)')
        .eq('id', id)
        .maybeSingle();

      if (!(await verifyMasterWithAudit('delete_user', targetUser?.email || null))) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      if (!id) return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });

      if (id === auth.userId) {
        return NextResponse.json(
          { error: 'You cannot delete your own currently logged-in Super Admin account.' },
          { status: 400 }
        );
      }

      if (!targetUser) {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }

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

      await writeSecurityAuditLog(supabase, {
        event_type: 'USER_DELETED',
        severity: 'CRITICAL',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: id,
        target_email: targetUser.email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Permanently deleted user "${targetUser.full_name || targetUser.email}".`,
      });

      return NextResponse.json({ ok: true, message: 'User deleted permanently.' });
    }

    // ৬. Facility Access (DP & Warehouse অ্যাসাইনমেন্ট)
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

      const { data: targetRow } = await supabase
        .from('profiles')
        .select('email, full_name')
        .eq('id', userId)
        .maybeSingle();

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

      await writeSecurityAuditLog(supabase, {
        event_type: 'FACILITY_ACCESS_UPDATED',
        severity: 'INFO',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        target_user_id: userId,
        target_email: targetRow?.email || null,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Updated facility access for "${targetRow?.full_name || userId}" (${
          dpIds.length
        } DPs, ${whIds.length} WHs).`,
      });

      return NextResponse.json({
        ok: true,
        assigned_dp_ids: dpIds,
        assigned_wh_ids: whIds,
        message: 'Facility access saved securely to database!',
      });
    }

    // ৭. সব প্রোফাইলের পুরনো profiles.role কলাম সিঙ্ক
    if (action === 'sync_profile_roles') {
      const [{ data: allRoles }, { data: allProfiles }] = await Promise.all([
        supabase.from('user_roles').select('id, role_name'),
        supabase.from('profiles').select('id, role_id, role'),
      ]);
      const roleNameById = new Map<string, string>(
        (allRoles || []).map((r: any) => [String(r.id), String(r.role_name || '').trim()])
      );

      let synced = 0;
      const toSyncByRoleId = new Map<string, string>();
      for (const p of allProfiles || []) {
        if (!p.role_id) continue;
        const rid = String(p.role_id);
        const expected = roleNameById.get(rid);
        if (expected && String(p.role || '').trim() !== expected) {
          synced += 1;
          toSyncByRoleId.set(rid, expected);
        }
      }

      for (const [rid, expectedName] of toSyncByRoleId.entries()) {
        const { error: updErr } = await supabase
          .from('profiles')
          .update({ role: expectedName })
          .eq('role_id', rid);
        if (updErr) throw updErr;
      }

      return NextResponse.json({
        ok: true,
        synced_count: synced,
        message:
          synced > 0
            ? `Synced ${synced} user profile(s) to match their latest role names!`
            : 'All user profiles are already synced!',
      });
    }

    // ৮. পুরনো অডিট লগ প্রুন
    if (action === 'prune_audit_logs') {
      if (!(await verifyMasterWithAudit('prune_audit_logs'))) {
        return NextResponse.json({ error: 'Incorrect Common Master Password!' }, { status: 403 });
      }

      const days = Math.max(7, Math.min(3650, Number(payload?.older_than_days) || 60));
      const cutoffIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

      await supabase.from('security_audit_logs').delete().lt('created_at', cutoffIso);
      await supabase
        .from('user_sessions')
        .delete()
        .lt('created_at', cutoffIso)
        .not('revoked_at', 'is', null);

      await writeSecurityAuditLog(supabase, {
        event_type: 'AUDIT_LOGS_PRUNED',
        severity: 'WARN',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Pruned security audit logs & closed sessions older than ${days} day(s).`,
      });

      return NextResponse.json({
        ok: true,
        message: `Cleaned logs and closed sessions older than ${days} days.`,
      });
    }

    // ৯. বাল্ক ইউজার আপলোড
    if (action === 'bulk_upload') {
      const rows = Array.isArray(payload?.rows) ? payload.rows : [];
      if (rows.length === 0) {
        return NextResponse.json({ error: 'No valid users to process.' }, { status: 400 });
      }

      const [{ data: existingProfiles }, { data: allRoles }] = await Promise.all([
        supabase.from('profiles').select('id, email'),
        supabase.from('user_roles').select('id, role_name'),
      ]);

      const emailMap = new Map(
        (existingProfiles || []).map((p: any) => [String(p.email || '').toLowerCase(), p.id])
      );
      const roleNameById = new Map(
        (allRoles || []).map((r: any) => [String(r.id), String(r.role_name || '').trim()])
      );

      let inserted = 0;
      let updated = 0;
      let failed = 0;

      for (const row of rows) {
        const act = String(row?.action || 'Skip');
        const email = String(row?.email || '').trim().toLowerCase();
        const full_name = String(row?.full_name || '').trim();
        const role_id = String(row?.role_id || '').trim();
        const resolvedRoleName = roleNameById.get(role_id);
        if (act === 'Skip' || !email || !full_name || !role_id || !resolvedRoleName) continue;

        const basePayload = {
          email,
          full_name,
          designation: row?.designation ? String(row.designation).trim() : null,
          phone: row?.phone ? String(row.phone).trim() : null,
          role_id,
          role: resolvedRoleName,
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

      await writeSecurityAuditLog(supabase, {
        event_type: 'BULK_USER_UPLOAD',
        severity: 'INFO',
        actor_user_id: auth.userId,
        actor_email: auth.userEmail,
        actor_name: auth.userName,
        ip_address: clientIp,
        user_agent: userAgent,
        summary: `Bulk user upload completed (Inserted: ${inserted}, Updated: ${updated}, Failed: ${failed}).`,
      });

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