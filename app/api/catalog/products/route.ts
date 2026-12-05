import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth, WarehouseAuthContext } from '@/lib/warehouseServer';

export const maxDuration = 60;

async function hasCatalogRouteAccess(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: WarehouseAuthContext,
  targetPath: string
): Promise<boolean> {
  if (!auth.authenticated) return false;
  if (auth.isSuperAdmin) return true;
  if (!auth.roleId) return false;

  const [{ data: menus }, { data: access }] = await Promise.all([
    supabase.from('app_menus').select('id, path, parent_id').eq('is_active', true),
    supabase.from('role_route_access').select('menu_id').eq('role_id', auth.roleId),
  ]);

  if (!menus || !access || access.length === 0) return false;

  const sorted = [...menus].sort(
    (a: any, b: any) => String(b.path || '').length - String(a.path || '').length
  );
  const currentMenu = sorted.find(
    (m: any) => targetPath === m.path || targetPath.startsWith(`${m.path}/`)
  );
  if (!currentMenu) return false;

  const allowedIds = new Set(access.map((a: any) => String(a.menu_id)));
  return (
    allowedIds.has(String(currentMenu.id)) ||
    (Boolean(currentMenu.parent_id) && allowedIds.has(String(currentMenu.parent_id)))
  );
}

async function writeProductAudit(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: WarehouseAuthContext,
  productId: string,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  oldData: any,
  newData: any
) {
  try {
    await supabase.from('product_audit_logs').insert([
      {
        product_id: productId,
        action,
        old_data: oldData,
        new_data: newData,
        changed_by: auth.userId,
        changed_by_email: auth.userEmail || auth.userName,
      },
    ]);
  } catch (err) {
    console.error('Product audit log insert warning:', err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const mode = (req.nextUrl.searchParams.get('mode') || '').trim();

    if (mode === 'codes') {
      const { data: codeRows, error: codeErr } = await supabase
        .from('products')
        .select('id, code, status');
      if (codeErr) throw codeErr;
      return NextResponse.json(
        { ok: true, codes: codeRows || [] },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const [{ data: activeProducts, error: prodErr }, { data: allCodes, error: codeErr }] =
      await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('status', 'Active')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
        supabase.from('products').select('id, code, status'),
      ]);

    if (prodErr) throw prodErr;
    if (codeErr) throw codeErr;

    return NextResponse.json(
      {
        ok: true,
        products: activeProducts || [],
        all_codes: allCodes || [],
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load product catalog.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const permitted = await hasCatalogRouteAccess(supabase, auth, '/catalog');
    if (!permitted) {
      return NextResponse.json(
        { error: 'You are not authorized to modify the Product Catalog.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, payload } = body || {};

    // ১. নতুন প্রোডাক্ট তৈরি
    if (action === 'create') {
      const name = String(payload?.name || '').trim();
      const code = String(payload?.code || '').trim();
      const unit_type = String(payload?.unit_type || '').trim();
      const pieces_per_pack = Math.max(1, parseInt(String(payload?.pieces_per_pack ?? 1), 10) || 1);
      const product_type =
        String(payload?.product_type || 'NFI').trim().toUpperCase() === 'LPG' ? 'LPG' : 'NFI';
      const status = String(payload?.status || 'Active').trim() === 'Inactive' ? 'Inactive' : 'Active';
      const is_open_stock = Boolean(payload?.is_open_stock);

      if (!name || !code || !unit_type) {
        return NextResponse.json(
          { error: 'Product Name, SKU / Code, and Unit Type are required.' },
          { status: 400 }
        );
      }

      const { data: dup } = await supabase
        .from('products')
        .select('id')
        .ilike('code', code)
        .limit(1)
        .maybeSingle();

      if (dup) {
        return NextResponse.json(
          { error: `Product Code "${code}" already exists. SKU / Code must be unique.` },
          { status: 409 }
        );
      }

      const { data: orderRows } = await supabase
        .from('products')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1);
      const nextSortOrder = (Number(orderRows?.[0]?.sort_order) || 0) + 1;

      const insertPayload = {
        name,
        code,
        unit_type,
        pieces_per_pack,
        product_type,
        status,
        is_open_stock,
        sort_order: nextSortOrder,
      };

      const { data: created, error: insErr } = await supabase
        .from('products')
        .insert([insertPayload])
        .select('*')
        .single();

      if (insErr || !created) {
        return NextResponse.json(
          { error: insErr?.message || 'Failed to add product. Product Code must be unique.' },
          { status: 400 }
        );
      }

      await writeProductAudit(supabase, auth, created.id, 'CREATE', null, insertPayload);

      return NextResponse.json({
        ok: true,
        product: created,
        message: 'Product created successfully!',
      });
    }

    // ২. প্রোডাক্ট আপডেট
    if (action === 'update') {
      const id = String(payload?.id || '').trim();
      const name = String(payload?.name || '').trim();
      const unit_type = String(payload?.unit_type || '').trim();
      const pieces_per_pack = Math.max(1, parseInt(String(payload?.pieces_per_pack ?? 1), 10) || 1);
      const product_type =
        String(payload?.product_type || 'NFI').trim().toUpperCase() === 'LPG' ? 'LPG' : 'NFI';
      const status = String(payload?.status || 'Active').trim() === 'Inactive' ? 'Inactive' : 'Active';
      const is_open_stock = Boolean(payload?.is_open_stock);

      if (!id || !name || !unit_type) {
        return NextResponse.json(
          { error: 'Product ID, Name, and Unit Type are required.' },
          { status: 400 }
        );
      }

      const { data: oldProd, error: findErr } = await supabase
        .from('products')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (findErr || !oldProd) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }

      const newData = {
        name,
        unit_type,
        pieces_per_pack,
        product_type,
        status,
        is_open_stock,
      };

      const { data: updated, error: updErr } = await supabase
        .from('products')
        .update(newData)
        .eq('id', id)
        .select('*')
        .single();

      if (updErr) throw updErr;

      await writeProductAudit(supabase, auth, id, 'UPDATE', oldProd, newData);

      return NextResponse.json({
        ok: true,
        product: updated,
        message: 'Product updated successfully!',
      });
    }

    // ৩. সফট ডিলিট (কোড আর্কাইভ করে ফ্রি করা + অডিট লগ)
    if (action === 'soft_delete') {
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Product ID is required.' }, { status: 400 });
      }

      const { data: oldProd, error: findErr } = await supabase
        .from('products')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (findErr || !oldProd) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }

      const archivedCode = `${oldProd.code}_DEL_${Date.now().toString().slice(-6)}`;
      const newData = { status: 'Deleted', code: archivedCode };

      const { error: delErr } = await supabase.from('products').update(newData).eq('id', id);
      if (delErr) throw delErr;

      await writeProductAudit(supabase, auth, id, 'DELETE', oldProd, newData);

      return NextResponse.json({
        ok: true,
        message: 'Product soft-deleted successfully.',
      });
    }

    // ৪. ড্র্যাগ-অ্যান্ড-ড্রপ সিকোয়েন্স সেভ
    if (action === 'reorder') {
      const orderedIds: string[] = Array.isArray(payload?.ordered_ids)
        ? payload.ordered_ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];

      if (orderedIds.length === 0) {
        return NextResponse.json({ ok: true });
      }

      const results = await Promise.all(
        orderedIds.map((prodId, idx) =>
          supabase.from('products').update({ sort_order: idx + 1 }).eq('id', prodId)
        )
      );
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) throw firstErr;

      return NextResponse.json({ ok: true, message: 'Product sequence updated.' });
    }

    // ৫. বাল্ক আপলোড (Create / Update + অডিট লগ)
    if (action === 'bulk_upload') {
      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (items.length === 0) {
        return NextResponse.json({ error: 'No valid products to upload.' }, { status: 400 });
      }

      const [{ data: existingProds, error: exErr }, { data: maxOrderRows }] = await Promise.all([
        supabase.from('products').select('*'),
        supabase
          .from('products')
          .select('sort_order')
          .order('sort_order', { ascending: false })
          .limit(1),
      ]);

      if (exErr) throw exErr;

      const existingByLowerCode = new Map<string, any>();
      for (const p of existingProds || []) {
        if (p.code) existingByLowerCode.set(String(p.code).trim().toLowerCase(), p);
      }

      let nextSortOrder = Number(maxOrderRows?.[0]?.sort_order) || 0;
      let createdCount = 0;
      let updatedCount = 0;

      for (const raw of items) {
        const code = String(raw?.code || '').trim();
        const name = String(raw?.name || '').trim();
        if (!code || !name) continue;

        const product_type =
          String(raw?.product_type || 'NFI').trim().toUpperCase() === 'LPG' ? 'LPG' : 'NFI';
        const unit_type = String(raw?.unit_type || 'Piece').trim() || 'Piece';
        const pieces_per_pack = Math.max(1, parseInt(String(raw?.pieces_per_pack ?? 1), 10) || 1);
        const is_open_stock = Boolean(raw?.is_open_stock);

        const rowPayload = {
          name,
          code,
          product_type,
          unit_type,
          pieces_per_pack,
          status: 'Active',
          is_open_stock,
        };

        const existing = existingByLowerCode.get(code.toLowerCase());
        if (existing) {
          const { error: uErr } = await supabase
            .from('products')
            .update(rowPayload)
            .eq('id', existing.id);
          if (!uErr) {
            await writeProductAudit(supabase, auth, existing.id, 'UPDATE', existing, rowPayload);
            updatedCount++;
          }
        } else {
          nextSortOrder += 1;
          const { data: created, error: iErr } = await supabase
            .from('products')
            .insert([{ ...rowPayload, sort_order: nextSortOrder }])
            .select('*')
            .single();
          if (!iErr && created) {
            existingByLowerCode.set(code.toLowerCase(), created);
            await writeProductAudit(supabase, auth, created.id, 'CREATE', null, rowPayload);
            createdCount++;
          }
        }
      }

      return NextResponse.json({
        ok: true,
        created_count: createdCount,
        updated_count: updatedCount,
        total_processed: createdCount + updatedCount,
        message: `${createdCount + updatedCount} products processed (${createdCount} created, ${updatedCount} updated)!`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Catalog operation failed.' },
      { status: 500 }
    );
  }
}