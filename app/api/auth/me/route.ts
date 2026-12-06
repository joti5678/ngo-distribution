import { NextRequest, NextResponse } from 'next/server';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        user_id: auth.userId,
        name: auth.userName || (auth.userEmail ? auth.userEmail.split('@')[0] : 'Admin'),
        email: auth.userEmail || '',
        is_super_admin: Boolean(auth.isSuperAdmin),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to resolve active user session.' },
      { status: 500 }
    );
  }
}