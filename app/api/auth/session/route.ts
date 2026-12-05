import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import {
  AUTH_COOKIE_NAME,
  SESSION_IDLE_MS,
  getVerifiedSessionFromRequest,
} from '@/lib/authSession';

function clearCookiesResponse(reason: string, status = 401) {
  const isProd = process.env.NODE_ENV === 'production';
  const res = NextResponse.json({ authenticated: false, reason }, { status });
  res.cookies.set(AUTH_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 0,
  });
  res.cookies.set('user_session', '', {
    httpOnly: false,
    sameSite: 'strict',
    secure: isProd,
    path: '/',
    maxAge: 0,
  });
  return res;
}

async function inspectSession(req: NextRequest, touchActivity: boolean) {
  const signed = getVerifiedSessionFromRequest(req);
  if (!signed?.uid) {
    return clearCookiesResponse('no_valid_session');
  }

  const supabase = getGdtAdminSupabase();
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, email, full_name, designation, status, role_id, user_roles(role_name)')
    .eq('id', signed.uid)
    .maybeSingle();

  if (!profile || (profile.status && profile.status !== 'Active')) {
    return clearCookiesResponse('account_inactive');
  }

  const nowMs = Date.now();
  let absoluteRemainingMs = Math.max(0, signed.exp * 1000 - nowMs);
  let idleRemainingMs = SESSION_IDLE_MS;

  if (signed.sid) {
    const { data: sess } = await supabase
      .from('user_sessions')
      .select('id, last_active_at, expires_at, revoked_at')
      .eq('id', signed.sid)
      .maybeSingle();

    if (!sess || sess.revoked_at) {
      return clearCookiesResponse('session_revoked');
    }

    const expMs = new Date(sess.expires_at).getTime();
    if (isNaN(expMs) || expMs <= nowMs) {
      await supabase
        .from('user_sessions')
        .update({ revoked_at: new Date().toISOString(), revoke_reason: 'absolute_timeout' })
        .eq('id', sess.id)
        .is('revoked_at', null);
      return clearCookiesResponse('absolute_timeout');
    }

    const lastActMs = new Date(sess.last_active_at).getTime();
    if (!isNaN(lastActMs) && nowMs - lastActMs > SESSION_IDLE_MS) {
      await supabase
        .from('user_sessions')
        .update({ revoked_at: new Date().toISOString(), revoke_reason: 'idle_timeout' })
        .eq('id', sess.id)
        .is('revoked_at', null);
      return clearCookiesResponse('idle_timeout');
    }

    absoluteRemainingMs = Math.max(0, expMs - nowMs);

    if (touchActivity) {
      await supabase
        .from('user_sessions')
        .update({ last_active_at: new Date(nowMs).toISOString() })
        .eq('id', sess.id);
      idleRemainingMs = Math.min(SESSION_IDLE_MS, absoluteRemainingMs);
    } else {
      const elapsed = isNaN(lastActMs) ? 0 : Math.max(0, nowMs - lastActMs);
      idleRemainingMs = Math.min(Math.max(0, SESSION_IDLE_MS - elapsed), absoluteRemainingMs);
    }
  }

  const roleObj = Array.isArray((profile as any).user_roles)
    ? (profile as any).user_roles[0]
    : (profile as any).user_roles;

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        designation: profile.designation,
        role_name: roleObj?.role_name || signed.role || 'User',
      },
      idle_remaining_ms: idleRemainingMs,
      absolute_remaining_ms: absoluteRemainingMs,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function GET(req: NextRequest) {
  return inspectSession(req, false);
}

export async function POST(req: NextRequest) {
  return inspectSession(req, true);
}