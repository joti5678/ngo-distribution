import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const AUTH_COOKIE_NAME = 'dp_auth_token';
const SESSION_IDLE_MS = 45 * 60 * 1000;

interface VerifiedPayload {
  uid: string;
  sid?: string;
  email: string;
  role: string;
  exp: number;
}

interface MenuRow {
  id: string;
  path: string;
  parent_id: string | null;
  is_parent: boolean;
  is_active: boolean;
}

function normalizePath(path?: string | null): string {
  const cleaned = String(path || '').trim();
  if (!cleaned) return '';
  if (cleaned === '/') return '/';
  return cleaned.replace(/\/+$/, '');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function verifyTokenEdge(token?: string | null): Promise<VerifiedPayload | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const secret =
    process.env.AUTH_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!secret) return null;

  try {
    const enc = new TextEncoder();
    const keyHash = await crypto.subtle.digest(
      'SHA-256',
      enc.encode(`dp-auth-session-v1:${secret}`)
    );
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      keyHash,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const sigBuffer = await crypto.subtle.sign('HMAC', hmacKey, enc.encode(encoded));
    const expectedSig = bytesToBase64Url(new Uint8Array(sigBuffer));

    if (sig.length !== expectedSig.length) return null;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) {
      diff |= sig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
    }
    if (diff !== 0) return null;

    const parsed = JSON.parse(base64UrlToUtf8(encoded)) as VerifiedPayload;
    if (!parsed?.uid || !parsed?.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;

    return parsed;
  } catch {
    return null;
  }
}

function clearAndRedirectLogin(req: NextRequest, reason?: string) {
  const loginUrl = new URL('/login', req.url);
  if (reason) loginUrl.searchParams.set('reason', reason);
  const res = NextResponse.redirect(loginUrl);
  res.cookies.set(AUTH_COOKIE_NAME, '', { path: '/', maxAge: 0 });
  res.cookies.set('user_session', '', { path: '/', maxAge: 0 });
  return res;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const normalizedPathname = normalizePath(pathname);

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  const isPublicPath = normalizedPathname === '/login' || normalizedPathname === '/';
  const rawToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const verified = await verifyTokenEdge(rawToken);

  if (!verified) {
    if (!isPublicPath) {
      return clearAndRedirectLogin(req);
    }
    const res = NextResponse.next();
    if (rawToken || req.cookies.get('user_session')?.value) {
      res.cookies.set(AUTH_COOKIE_NAME, '', { path: '/', maxAge: 0 });
      res.cookies.set('user_session', '', { path: '/', maxAge: 0 });
    }
    return res;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const dbHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
  };

  try {
    // ১. প্রোফাইল স্ট্যাটাস ও সেশন রিভোক/টাইমআউট সমান্তরালে যাচাই
    const profileReq = fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(
        verified.uid
      )}&select=id,status,role_id,role,user_roles(role_name)&limit=1`,
      { headers: dbHeaders, cache: 'no-store' }
    );

    const sessionReq = verified.sid
      ? fetch(
          `${supabaseUrl}/rest/v1/user_sessions?id=eq.${encodeURIComponent(
            verified.sid
          )}&select=revoked_at,expires_at,last_active_at&limit=1`,
          { headers: dbHeaders, cache: 'no-store' }
        )
      : Promise.resolve(null);

    const [profileRes, sessionRes] = await Promise.all([profileReq, sessionReq]);
    const profileRows = profileRes.ok ? await profileRes.json() : [];
    const profile = Array.isArray(profileRows) ? profileRows[0] : null;

    if (!profile || (profile.status && profile.status !== 'Active')) {
      return isPublicPath ? NextResponse.next() : clearAndRedirectLogin(req, 'inactive');
    }

    if (sessionRes && sessionRes.ok) {
      const sessRows = await sessionRes.json();
      const sess = Array.isArray(sessRows) ? sessRows[0] : null;
      const nowMs = Date.now();
      if (!sess || sess.revoked_at) {
        return isPublicPath ? NextResponse.next() : clearAndRedirectLogin(req, 'revoked');
      }
      const expMs = new Date(sess.expires_at).getTime();
      const lastActMs = new Date(sess.last_active_at).getTime();
      if (
        (!isNaN(expMs) && expMs <= nowMs) ||
        (!isNaN(lastActMs) && nowMs - lastActMs > SESSION_IDLE_MS)
      ) {
        return isPublicPath ? NextResponse.next() : clearAndRedirectLogin(req, 'timeout');
      }
    }

    if (isPublicPath) {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }

    // ২. সুপার অ্যাডমিন বাইপাস (ডাটাবেজের আসল রোল থেকে যাচাই)
    const roleObj = Array.isArray(profile.user_roles) ? profile.user_roles[0] : profile.user_roles;
    const roleName = String(roleObj?.role_name || profile.role || '').toUpperCase();
    const isSuperAdmin =
      roleName.includes('SUPER ADMIN') || roleName === 'ADMIN' || roleName.includes('WEB ADMIN');

    if (isSuperAdmin) {
      return NextResponse.next();
    }

    // ৩. সব লগইন করা ইউজারের জন্য সাধারণ রুট
    if (normalizedPathname === '/dashboard' || normalizedPathname === '/profile') {
      return NextResponse.next();
    }

    // ৪. রোল-ভিত্তিক মেনু অ্যাক্সেস যাচাই (Active + Inactive সব রুট এনে Hidden বাইপাস বন্ধ করা)
    const [menusRes, accessRes] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/app_menus?select=id,path,parent_id,is_parent,is_active`,
        { headers: dbHeaders, cache: 'no-store' }
      ),
      profile.role_id
        ? fetch(
            `${supabaseUrl}/rest/v1/role_route_access?role_id=eq.${encodeURIComponent(
              profile.role_id
            )}&select=menu_id`,
            { headers: dbHeaders, cache: 'no-store' }
          )
        : Promise.resolve(null),
    ]);

    const rawMenus = menusRes.ok ? await menusRes.json() : [];
    const access = accessRes && accessRes.ok ? await accessRes.json() : [];

    if (!Array.isArray(rawMenus) || rawMenus.length === 0 || !Array.isArray(access) || access.length === 0) {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }

    const allMenus: MenuRow[] = rawMenus.map((m: any) => ({
      id: String(m.id),
      path: normalizePath(m.path),
      parent_id: m.parent_id ? String(m.parent_id) : null,
      is_parent: Boolean(m.is_parent),
      is_active: m.is_active !== false,
    }));

    const menuById = new Map<string, MenuRow>();
    allMenus.forEach((m) => menuById.set(m.id, m));

    // সবসময় চাইল্ড পেজকে অগ্রাধিকার + দীর্ঘতম পাথ আগে ম্যাচ করা
    const childMenus = allMenus
      .filter((m) => !m.is_parent && m.path)
      .sort((a, b) => b.path.length - a.path.length);
    const parentMenus = allMenus
      .filter((m) => m.is_parent && m.path)
      .sort((a, b) => b.path.length - a.path.length);

    let matchedMenu: MenuRow | undefined =
      childMenus.find((m) => normalizedPathname === m.path) ||
      childMenus.find((m) => m.path !== '/' && normalizedPathname.startsWith(`${m.path}/`)) ||
      parentMenus.find((m) => normalizedPathname === m.path) ||
      parentMenus.find((m) => m.path !== '/' && normalizedPathname.startsWith(`${m.path}/`));

    if (!matchedMenu) {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }

    // মেনু বা তার প্যারেন্ট ফোল্ডার Hidden/Inactive থাকলে সরাসরি ব্লক
    if (!matchedMenu.is_active) {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }
    if (matchedMenu.parent_id) {
      const parentObj = menuById.get(matchedMenu.parent_id);
      if (parentObj && !parentObj.is_active) {
        return NextResponse.redirect(new URL('/dashboard', req.url));
      }
    }

    const allowedIds = new Set<string>(access.map((a: any) => String(a.menu_id)));
    const isExactAccess = allowedIds.has(matchedMenu.id);
    const isParentAccess =
      Boolean(matchedMenu.parent_id) && allowedIds.has(String(matchedMenu.parent_id));

    if (isExactAccess || isParentAccess) {
      return NextResponse.next();
    }

    return NextResponse.redirect(new URL('/dashboard', req.url));
  } catch (e) {
    console.error('Middleware Auth Error:', e);
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};