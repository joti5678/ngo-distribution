import { NextRequest } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { SESSION_IDLE_MS, getVerifiedSessionFromRequest } from '@/lib/authSession';

export interface WarehouseAuthContext {
  authenticated: boolean;
  userId: string | null;
  userEmail: string | null;
  userName: string;
  roleId: string | null;
  roleName: string;
  isSuperAdmin: boolean;
  assignedWhIds: string[];
  assignedDpIds: string[];
}

export function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function buildGmt6SortableIso(dateStr?: string | null): string {
  const cleanDate = String(dateStr || '').split('T')[0].trim() || getTodayGmt6();
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const hh = String(nowGmt6.getUTCHours()).padStart(2, '0');
  const mi = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ss = String(nowGmt6.getUTCSeconds()).padStart(2, '0');
  const parsed = new Date(`${cleanDate}T${hh}:${mi}:${ss}+06:00`);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export function getProductCatalogOrder(p: any): number {
  const raw =
    p?.sort_order ??
    p?.display_order ??
    p?.sequence ??
    p?.seq ??
    p?.order_index ??
    p?.serial_no ??
    p?.position ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function parseUuidArray(rawIds: any): string[] {
  let ids: string[] = [];
  if (typeof rawIds === 'string') {
    try {
      const parsed = JSON.parse(rawIds);
      if (Array.isArray(parsed)) ids = parsed;
      else if (parsed) ids = [String(parsed)];
    } catch {
      ids = rawIds.includes(',') ? rawIds.split(',') : [rawIds];
    }
  } else if (Array.isArray(rawIds)) {
    ids = rawIds;
  } else if (rawIds && typeof rawIds === 'object') {
    ids = Object.values(rawIds);
  }
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return Array.from(
    new Set(ids.map((id) => String(id || '').trim()).filter((id) => uuidRegex.test(id)))
  );
}

const UNAUTHENTICATED: WarehouseAuthContext = {
  authenticated: false,
  userId: null,
  userEmail: null,
  userName: 'Guest',
  roleId: null,
  roleName: 'Guest',
  isSuperAdmin: false,
  assignedWhIds: [],
  assignedDpIds: [],
};

export async function resolveWarehouseAuth(req: NextRequest): Promise<WarehouseAuthContext> {
  const supabase = getGdtAdminSupabase();
  let userId: string | null = null;
  let userEmail: string | null = null;
  let sessionId: string | null = null;
  let metaAssignedWh: any = null;
  let metaAssignedDp: any = null;
  let metaName: string | null = null;

  // অগ্রাধিকার ১: সার্ভার-সাইন্ড HttpOnly কুকি
  const signedSession = getVerifiedSessionFromRequest(req);
  if (signedSession?.uid) {
    userId = signedSession.uid;
    userEmail = signedSession.email || null;
    sessionId = signedSession.sid || null;
  }

  // অগ্রাধিকার ২: Supabase Auth Bearer JWT (যদি থাকে)
  if (!userId) {
    const authHeader = req.headers.get('authorization') || '';
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';

    if (bearerToken) {
      const { data, error } = await supabase.auth.getUser(bearerToken);
      if (!error && data?.user) {
        userId = data.user.id;
        userEmail = data.user.email || null;
        metaAssignedWh = data.user.user_metadata?.assigned_wh_ids ?? null;
        metaAssignedDp = data.user.user_metadata?.assigned_dp_ids ?? null;
        metaName = data.user.user_metadata?.full_name || data.user.user_metadata?.name || null;
      }
    }
  }

  // অগ্রাধিকার ৩: পুরনো ট্রানজিশনাল হেডার
  if (!userId) {
    const fallbackId = (req.headers.get('x-user-id') || '').trim();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(fallbackId)) {
      userId = fallbackId;
    }
  }

  if (!userId) return UNAUTHENTICATED;

  // সেশন আইডি থাকলে রিভোক/Idle/Absolute মেয়াদ যাচাই
  if (sessionId) {
    const { data: sess } = await supabase
      .from('user_sessions')
      .select('id, last_active_at, expires_at, revoked_at')
      .eq('id', sessionId)
      .maybeSingle();

    const nowMs = Date.now();
    if (!sess || sess.revoked_at) return UNAUTHENTICATED;
    const expMs = new Date(sess.expires_at).getTime();
    const lastActMs = new Date(sess.last_active_at).getTime();
    if (!isNaN(expMs) && expMs <= nowMs) return UNAUTHENTICATED;
    if (!isNaN(lastActMs) && nowMs - lastActMs > SESSION_IDLE_MS) return UNAUTHENTICATED;

    // ২ মিনিটের বেশি হলে সাইলেন্টলি last_active_at আপডেট
    if (!isNaN(lastActMs) && nowMs - lastActMs > 2 * 60 * 1000) {
      supabase
        .from('user_sessions')
        .update({ last_active_at: new Date(nowMs).toISOString() })
        .eq('id', sess.id)
        .then(() => {});
    }
  }

  const [profileRes, whMapRes, dpMapRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, user_roles(role_name)')
      .eq('id', userId)
      .maybeSingle(),
    supabase.from('user_warehouses').select('warehouse_id').eq('user_id', userId),
    supabase.from('user_dps').select('dp_id').eq('user_id', userId),
  ]);

  const profile: any = profileRes.data || null;
  if (!profile || (profile.status && profile.status !== 'Active')) {
    return UNAUTHENTICATED;
  }

  const roleObj = Array.isArray(profile?.user_roles)
    ? profile.user_roles[0]
    : profile?.user_roles;
  const rawRoleName = String(roleObj?.role_name || profile?.role || 'User').trim();
  const roleUpper = rawRoleName.toUpperCase();

  const isSuperAdmin =
    roleUpper.includes('SUPER ADMIN') || roleUpper === 'ADMIN' || roleUpper.includes('WEB ADMIN');

  const relWhIds = (whMapRes.data || []).map((r: any) => r.warehouse_id);
  const relDpIds = (dpMapRes.data || []).map((r: any) => r.dp_id);

  const assignedWhIds = parseUuidArray([
    ...relWhIds,
    ...parseUuidArray(profile?.assigned_wh_ids ?? metaAssignedWh ?? []),
  ]);

  const assignedDpIds = parseUuidArray([
    ...relDpIds,
    ...parseUuidArray(profile?.assigned_dp_ids ?? metaAssignedDp ?? []),
  ]);

  const resolvedEmail = userEmail || profile?.email || null;
  const resolvedName =
    profile?.full_name ||
    profile?.name ||
    metaName ||
    (resolvedEmail ? resolvedEmail.split('@')[0] : 'User');

  return {
    authenticated: true,
    userId,
    userEmail: resolvedEmail,
    userName: String(resolvedName).trim() || 'User',
    roleId: profile?.role_id ? String(profile.role_id) : null,
    roleName: rawRoleName,
    isSuperAdmin,
    assignedWhIds,
    assignedDpIds,
  };
}

export function isWarehousePermitted(auth: WarehouseAuthContext, warehouseId: string): boolean {
  if (!auth.authenticated) return false;
  if (auth.isSuperAdmin) return true;
  return auth.assignedWhIds.includes(String(warehouseId || '').trim());
}

export function isDpPermitted(auth: WarehouseAuthContext, dpId: string): boolean {
  if (!auth.authenticated) return false;
  if (auth.isSuperAdmin) return true;
  return auth.assignedDpIds.includes(String(dpId || '').trim());
}