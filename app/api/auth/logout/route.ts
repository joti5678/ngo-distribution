import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { AUTH_COOKIE_NAME, getVerifiedSessionFromRequest } from '@/lib/authSession';

export async function POST(req: NextRequest) {
  try {
    let reason = 'user_logout';
    try {
      const body = await req.json();
      if (body?.reason) reason = String(body.reason).slice(0, 60);
    } catch {
      // বডি না থাকলেও চলবে
    }

    const signed = getVerifiedSessionFromRequest(req);
    if (signed?.sid) {
      try {
        const supabase = getGdtAdminSupabase();
        await supabase
          .from('user_sessions')
          .update({
            revoked_at: new Date().toISOString(),
            revoke_reason: reason,
          })
          .eq('id', signed.sid)
          .is('revoked_at', null);
      } catch {
        // সেশন টেবিল আপডেটে সমস্যা হলেও কুকি ক্লিয়ার হবে
      }
    }

    const isProd = process.env.NODE_ENV === 'production';
    const response = NextResponse.json({ ok: true, message: 'Logged out securely.' });

    response.cookies.set(AUTH_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: 0,
    });

    response.cookies.set('user_session', '', {
      httpOnly: false,
      sameSite: 'strict',
      secure: isProd,
      path: '/',
      maxAge: 0,
    });

    return response;
  } catch {
    return NextResponse.json({ ok: true });
  }
}