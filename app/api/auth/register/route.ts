import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getGdtAdminSupabase } from '@/lib/gdtServer';

const BLOCKED_ROLE_NAMES = new Set(['SUPER ADMIN', 'ADMIN', 'WEB ADMIN']);

export async function GET() {
  try {
    const supabase = getGdtAdminSupabase();
    const { data, error } = await supabase
      .from('user_roles')
      .select('id, role_name')
      .order('role_name', { ascending: true });

    if (error) throw error;

    const roles = (data || []).filter(
      (r: any) => !BLOCKED_ROLE_NAMES.has(String(r.role_name || '').trim().toUpperCase())
    );

    return NextResponse.json(
      { ok: true, roles },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load roles.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body?.email || '').toLowerCase().trim();
    const password = String(body?.password || '');
    const fullName = String(body?.full_name || '').trim();
    const phone = String(body?.phone || '').trim();
    const designation = String(body?.designation || '').trim();
    const roleId = String(body?.role_id || '').trim();

    if (!email || !fullName || !roleId) {
      return NextResponse.json(
        { error: 'Full name, email, and role are required.' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    const supabase = getGdtAdminSupabase();

    // সার্ভারে যাচাই: কেউ যেন নিজেকে Admin বা Super Admin হিসেবে রেজিস্টার না করতে পারে
    const { data: roleRow, error: roleErr } = await supabase
      .from('user_roles')
      .select('id, role_name')
      .eq('id', roleId)
      .maybeSingle();

    if (roleErr || !roleRow) {
      return NextResponse.json({ error: 'Selected role is invalid.' }, { status: 400 });
    }

    if (BLOCKED_ROLE_NAMES.has(String(roleRow.role_name || '').trim().toUpperCase())) {
      return NextResponse.json(
        { error: 'Admin roles cannot be requested through public registration.' },
        { status: 403 }
      );
    }

    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    const hashedPassword = bcrypt.hashSync(password, bcrypt.genSaltSync(10));

    const { error: insertErr } = await supabase.from('profiles').insert([
      {
        id: crypto.randomUUID(),
        email,
        full_name: fullName,
        phone: phone || null,
        designation: designation || null,
        password_hash: hashedPassword,
        status: 'Pending',
        role_id: roleId,
      },
    ]);

    if (insertErr) throw insertErr;

    return NextResponse.json({
      ok: true,
      message: 'Registration successful! Your account is Pending admin approval.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Registration failed.' },
      { status: 500 }
    );
  }
}