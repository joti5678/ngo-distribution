import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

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
    const { data, error } = await supabase
      .from('product_audit_logs')
      .select(
        `
        *,
        products (id, name, code, unit_type, pieces_per_pack, product_type, status, is_open_stock)
      `
      )
      .order('created_at', { ascending: false })
      .limit(400);

    if (error) throw error;

    return NextResponse.json(
      { ok: true, logs: data || [] },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load product audit history.' },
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
    const { action, payload, masterPassword } = body || {};

    const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
    if (!validPwd) {
      return NextResponse.json(
        { error: 'Incorrect Common Master Password!' },
        { status: 403 }
      );
    }

    const logId = String(payload?.log_id || '').trim();
    if (!logId) {
      return NextResponse.json({ error: 'Audit log ID is required.' }, { status: 400 });
    }

    const supabase = getGdtAdminSupabase();
    const { data: logRow, error: logErr } = await supabase
      .from('product_audit_logs')
      .select('*, products(*)')
      .eq('id', logId)
      .maybeSingle();

    if (logErr || !logRow) {
      return NextResponse.json({ error: 'Audit log record not found.' }, { status: 404 });
    }

    const currentProd = Array.isArray((logRow as any).products)
      ? (logRow as any).products[0]
      : (logRow as any).products;

    if (action === 'revert_edit') {
      const oldData = logRow.old_data;
      if (!oldData || typeof oldData !== 'object') {
        return NextResponse.json(
          { error: 'No previous snapshot data found in this audit entry.' },
          { status: 400 }
        );
      }

      const restorePayload: Record<string, any> = {
        name: oldData.name,
        unit_type: oldData.unit_type || currentProd?.unit_type || 'Piece',
        pieces_per_pack: Math.max(1, Number(oldData.pieces_per_pack) || 1),
        product_type: oldData.product_type || 'NFI',
        status: oldData.status || 'Active',
      };
      if (oldData.is_open_stock !== undefined) {
        restorePayload.is_open_stock = Boolean(oldData.is_open_stock);
      }

      const { error: updErr } = await supabase
        .from('products')
        .update(restorePayload)
        .eq('id', logRow.product_id);
      if (updErr) throw updErr;

      await supabase.from('product_audit_logs').insert([
        {
          product_id: logRow.product_id,
          action: 'REVERT',
          old_data: currentProd || logRow.new_data,
          new_data: restorePayload,
          changed_by: auth.userId,
          changed_by_email: auth.userEmail || auth.userName,
        },
      ]);

      return NextResponse.json({
        ok: true,
        message: 'Product reverted to its previous snapshot!',
      });
    }

    if (action === 'recover_deleted') {
      if (!currentProd) {
        return NextResponse.json({ error: 'Target product record not found.' }, { status: 404 });
      }

      const cleanCode = String(currentProd.code || '').split('_DEL_')[0].trim();
      if (!cleanCode) {
        return NextResponse.json(
          { error: 'Original product SKU code could not be determined.' },
          { status: 400 }
        );
      }

      const { data: dup } = await supabase
        .from('products')
        .select('id')
        .ilike('code', cleanCode)
        .neq('id', logRow.product_id)
        .limit(1)
        .maybeSingle();

      if (dup) {
        return NextResponse.json(
          {
            error: `Cannot recover: SKU code "${cleanCode}" is already taken by another active product.`,
          },
          { status: 409 }
        );
      }

      const recoverPayload = { status: 'Active', code: cleanCode };
      const { error: recErr } = await supabase
        .from('products')
        .update(recoverPayload)
        .eq('id', logRow.product_id);
      if (recErr) throw recErr;

      await supabase.from('product_audit_logs').insert([
        {
          product_id: logRow.product_id,
          action: 'RECOVER',
          old_data: currentProd,
          new_data: recoverPayload,
          changed_by: auth.userId,
          changed_by_email: auth.userEmail || auth.userName,
        },
      ]);

      return NextResponse.json({
        ok: true,
        message: `Product "${currentProd.name}" (${cleanCode}) recovered and marked Active!`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Product recovery operation failed.' },
      { status: 500 }
    );
  }
}