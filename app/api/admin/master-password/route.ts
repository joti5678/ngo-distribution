import { NextRequest, NextResponse } from 'next/server';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import {
  changeGlobalMasterPassword,
  getGlobalMasterPasswordStatus,
  verifyGlobalMasterPassword,
} from '@/lib/masterPassword';

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 });
    }

    const status = await getGlobalMasterPasswordStatus();
    return NextResponse.json(
      { ok: true, ...status },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to check master password status.' },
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
    const { action, currentPassword, newPassword, password } = body || {};

    if (action === 'verify') {
      const valid = await verifyGlobalMasterPassword(password || currentPassword || '');
      if (!valid) {
        return NextResponse.json({ error: 'Invalid Master Password!' }, { status: 403 });
      }
      return NextResponse.json({ ok: true, message: 'Master Password verified.' });
    }

    if (action === 'change') {
      const res = await changeGlobalMasterPassword({
        currentPassword: String(currentPassword || ''),
        newPassword: String(newPassword || ''),
        updatedByEmail: auth.userEmail || auth.userName,
      });

      if (!res.ok) {
        return NextResponse.json({ error: res.error || 'Update failed.' }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        message: 'Common Master Password updated securely across the system!',
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Master password operation failed.' },
      { status: 500 }
    );
  }
}