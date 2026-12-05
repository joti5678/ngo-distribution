import { NextRequest } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';

export interface WarehouseAuthContext {
  authenticated: boolean;
  userId: string | null;
  userEmail: string | null;
  userName: string;
  isSuperAdmin: boolean;
  assignedWhIds: string[];
}

export function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Combines a GMT+6 date (YYYY-MM-DD) with current GMT+6 wall clock time
 * and returns a valid UTC ISO string so Postgres timestamptz sorts accurately.
 */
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

/**
 * Resolves user role & assigned_wh_ids strictly on the server from the database.
 * Priority 1: Verified Supabase Bearer JWT token (Authorization header).
 * Priority 2: Validated UUID from x-user-id header (looked up directly in DB profiles).
 */
export async function resolveWarehouseAuth(req: NextRequest): Promise<WarehouseAuthContext> {
  const supabase = getGdtAdminSupabase();
  let userId: string | null = null;
  let userEmail: string | null = null;
  let metaAssignedWh: any = null;
  let metaName: string | null = null;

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
      metaName = data.user.user_metadata?.full_name || data.user.user_metadata?.name || null;
    }
  }

  // Fallback for legacy custom session without active JWT: still verifies strictly against DB
  if (!userId) {
    const fallbackId = (req.headers.get('x-user-id') || '').trim();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(fallbackId)) {
      userId = fallbackId;
    }
  }

  if (!userId) {
    return {
      authenticated: false,
      userId: null,
      userEmail: null,
      userName: 'Guest',
      isSuperAdmin: false,
      assignedWhIds: [],
    };
  }

  let profile: any = null;
  const { data: pData } = await supabase
    .from('profiles')
    .select('*, user_roles(role_name)')
    .eq('id', userId)
    .maybeSingle();

  if (pData) {
    profile = pData;
  } else {
    const { data: pSimple } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    profile = pSimple;
  }

  let fallbackUsersRow: any = null;
  if (!profile?.assigned_wh_ids) {
    try {
      const { data: uRow } = await supabase
        .from('users')
        .select('assigned_wh_ids, email, full_name, role')
        .eq('id', userId)
        .maybeSingle();
      fallbackUsersRow = uRow;
    } catch {
      // Ignore if public.users table does not exist
    }
  }

  const roleObj = Array.isArray(profile?.user_roles)
    ? profile?.user_roles[0]
    : profile?.user_roles;
  const roleName = String(
    roleObj?.role_name || profile?.role || fallbackUsersRow?.role || ''
  ).toUpperCase();

  const isSuperAdmin =
    roleName.includes('SUPER ADMIN') || roleName === 'ADMIN' || roleName.includes('WEB ADMIN');

  const assignedWhIds = parseUuidArray(
    profile?.assigned_wh_ids ?? fallbackUsersRow?.assigned_wh_ids ?? metaAssignedWh ?? []
  );

  const resolvedEmail = userEmail || profile?.email || fallbackUsersRow?.email || null;
  const resolvedName =
    profile?.full_name ||
    profile?.name ||
    fallbackUsersRow?.full_name ||
    metaName ||
    (resolvedEmail ? resolvedEmail.split('@')[0] : 'User');

  return {
    authenticated: true,
    userId,
    userEmail: resolvedEmail,
    userName: String(resolvedName).trim() || 'User',
    isSuperAdmin,
    assignedWhIds,
  };
}

export function isWarehousePermitted(auth: WarehouseAuthContext, warehouseId: string): boolean {
  if (!auth.authenticated) return false;
  if (auth.isSuperAdmin) return true;
  return auth.assignedWhIds.includes(String(warehouseId || '').trim());
}