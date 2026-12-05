import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import {
  AUTH_COOKIE_NAME,
  SESSION_ABSOLUTE_SECONDS,
  createSessionToken,
  extractClientIp,
} from '@/lib/authSession';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body?.email || '').toLowerCase().trim();
    const password = String(body?.password || '');

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const { data: user, error } = await supabase
      .from('profiles')
      .select('*, user_roles(role_name)')
      .eq('email', email)
      .maybeSingle();

    if (error || !user) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    let isPasswordValid = false;
    try {
      if (user.password_hash) {
        isPasswordValid = bcrypt.compareSync(password, user.password_hash);
      }
    } catch {
      isPasswordValid = false;
    }

    // পুরনো আনহ্যাশড অ্যাকাউন্ট নিরাপদ bcrypt হ্যাশে আপগ্রেড
    if (!isPasswordValid && user.password_hash && password === user.password_hash) {
      isPasswordValid = true;
      try {
        const upgradedHash = bcrypt.hashSync(password, bcrypt.genSaltSync(10));
        await supabase
          .from('profiles')
          .update({ password_hash: upgradedHash })
          .eq('id', user.id);
      } catch {
        // আপগ্রেড ব্যর্থ হলেও লগইন চলবে
      }
    }

    if (!isPasswordValid) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    if (user.status === 'Pending') {
      return NextResponse.json(
        { error: 'Your account is pending Admin approval. Please wait.' },
        { status: 403 }
      );
    }

    if (user.status !== 'Active') {
      return NextResponse.json(
        { error: `Your account is currently ${user.status}. Please contact support.` },
        { status: 403 }
      );
    }

    const [whMapping, dpMapping] = await Promise.all([
      supabase.from('user_warehouses').select('warehouse_id').eq('user_id', user.id),
      supabase.from('user_dps').select('dp_id').eq('user_id', user.id),
    ]);

    const assignedWhIds = Array.from(
      new Set((whMapping.data || []).map((m: any) => String(m.warehouse_id)).filter(Boolean))
    );
    const assignedDpIds = Array.from(
      new Set((dpMapping.data || []).map((m: any) => String(m.dp_id)).filter(Boolean))
    );

    const { password_hash: _hiddenHash, ...safeProfile } = user;
    const roleObj = Array.isArray(user.user_roles) ? user.user_roles[0] : user.user_roles;
    const roleName = String(roleObj?.role_name || user.role || 'User');

    // user_sessions টেবিলে IP ও ডিভাইসসহ নতুন সেশন রেকর্ড তৈরি
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + SESSION_ABSOLUTE_SECONDS * 1000).toISOString();
    const clientIp = extractClientIp(req);
    const userAgent = (req.headers.get('user-agent') || 'Unknown Device').slice(0, 300);

    let sessionId: string | undefined = undefined;
    try {
      const { data: sessRow } = await supabase
        .from('user_sessions')
        .insert([
          {
            user_id: user.id,
            user_email: user.email,
            user_name: user.full_name || user.email,
            role_name: roleName,
            ip_address: clientIp,
            user_agent: userAgent,
            created_at: nowIso,
            last_active_at: nowIso,
            expires_at: expiresIso,
          },
        ])
        .select('id')
        .single();
      if (sessRow?.id) sessionId = String(sessRow.id);
    } catch (sessErr) {
      console.error('Session tracking insert warning:', sessErr);
    }

    const sessionUser = {
      ...safeProfile,
      assigned_wh_ids: assignedWhIds,
      assigned_dp_ids: assignedDpIds,
    };

    const signedToken = createSessionToken({
      uid: user.id,
      sid: sessionId,
      email: user.email,
      role: roleName,
      expSeconds: SESSION_ABSOLUTE_SECONDS,
    });

    const isProd = process.env.NODE_ENV === 'production';
    const response = NextResponse.json({
      ok: true,
      user: sessionUser,
      expires_at: expiresIso,
    });

    // ১. সিকিউর HttpOnly সাইন্ড কুকি (সর্বোচ্চ ১০ ঘণ্টা)
    response.cookies.set(AUTH_COOKIE_NAME, signedToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: SESSION_ABSOLUTE_SECONDS,
    });

    // ২. ফ্রন্টএন্ড ডিসপ্লের জন্য password_hash ছাড়া user_session কুকি
    response.cookies.set('user_session', JSON.stringify(sessionUser), {
      httpOnly: false,
      sameSite: 'strict',
      secure: isProd,
      path: '/',
      maxAge: SESSION_ABSOLUTE_SECONDS,
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'An error occurred during login.' },
      { status: 500 }
    );
  }
}