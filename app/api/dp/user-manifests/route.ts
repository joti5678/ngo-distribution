import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import {
  getProductCatalogOrder,
  getTodayGmt6,
  isDpPermitted,
  resolveWarehouseAuth,
} from '@/lib/warehouseServer';

export const maxDuration = 60;

type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

function sanitizeHhCalcModeOverride(raw: any): HhCalcMode | null {
  const clean = String(raw ?? '').trim();
  if (!clean || clean === 'inherit') return null;
  if (clean === 'max_item_hh' || clean === 'sum_item_hh' || clean === 'manual_required') {
    return clean;
  }
  return null;
}

function sortBagItems(list: any[]) {
  return [...list].sort((a, b) => {
    const seqA = Number(a.sort_order) || 0;
    const seqB = Number(b.sort_order) || 0;
    if (seqA !== seqB) {
      if (seqA <= 0) return 1;
      if (seqB <= 0) return -1;
      return seqA - seqB;
    }
    return String(a.products?.name || a.name || '').localeCompare(
      String(b.products?.name || b.name || '')
    );
  });
}

function sortManifests(list: any[]) {
  return [...list].sort((a, b) => {
    const seqA = Number(a.sort_order) || 0;
    const seqB = Number(b.sort_order) || 0;
    if (seqA !== seqB) {
      if (seqA <= 0) return 1;
      if (seqB <= 0) return -1;
      return seqA - seqB;
    }
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
}

async function getSubmittedReportCountsByManifest(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  manifestIds: string[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (manifestIds.length === 0) return counts;

  for (let i = 0; i < manifestIds.length; i += 100) {
    const chunk = manifestIds.slice(i, i + 100);
    let offset = 0;
    const batchSize = 1000;
    while (offset < 50000) {
      const { data, error } = await supabase
        .from('distribution_items')
        .select('manifest_id')
        .in('manifest_id', chunk)
        .range(offset, offset + batchSize - 1);
      if (error || !data || data.length === 0) break;
      for (const row of data) {
        const mid = String(row.manifest_id || '');
        if (mid) counts[mid] = (counts[mid] || 0) + 1;
      }
      if (data.length < batchSize) break;
      offset += batchSize;
    }
  }

  return counts;
}

async function fetchBagItemsForManifest(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  manifestId: string
) {
  const { data, error } = await supabase
    .from('manifest_items')
    .select(
      `id, target_qty, distributed_qty, product_id, sort_order, products (id, name, code, unit_type, product_type, is_open_stock)`
    )
    .eq('manifest_id', manifestId);

  if (error) throw error;
  return sortBagItems(data || []).map((item: any) => {
    const prod = Array.isArray(item.products) ? item.products[0] : item.products;
    return {
      db_id: item.id,
      id: item.id,
      product_id: item.product_id,
      target_qty: Number(item.target_qty) || 0,
      distributed_qty: Number(item.distributed_qty) || 0,
      sort_order: Number(item.sort_order) || 0,
      products: prod || null,
      ...(prod || {}),
    };
  });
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
    const todayGmt6 = getTodayGmt6();
    const mode = (req.nextUrl.searchParams.get('mode') || '').trim();
    const manifestId = (req.nextUrl.searchParams.get('manifestId') || '').trim();

    // মোড ১: কোনো নির্দিষ্ট Manifest-এর Details বা Items Builder লোড
    if ((mode === 'details' || mode === 'builder') && manifestId) {
      const { data: mnf, error: mnfErr } = await supabase
        .from('manifests')
        .select('id, distribution_point_id')
        .eq('id', manifestId)
        .maybeSingle();

      if (mnfErr || !mnf) {
        return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      }
      if (!isDpPermitted(auth, mnf.distribution_point_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to access this manifest.' },
          { status: 403 }
        );
      }

      if (mode === 'details') {
        const items = await fetchBagItemsForManifest(supabase, manifestId);
        return NextResponse.json(
          { ok: true, items },
          { headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      const [bagItems, { data: rawProds, error: prodErr }, { data: pkgData, error: pkgErr }] =
        await Promise.all([
          fetchBagItemsForManifest(supabase, manifestId),
          supabase.from('products').select('*').eq('status', 'Active'),
          supabase
            .from('product_groups')
            .select(
              `id, group_name, group_code, product_group_items( product_id, products(id, name, code, unit_type, product_type, is_open_stock) )`
            )
            .order('group_name', { ascending: true }),
        ]);

      if (prodErr) throw prodErr;
      if (pkgErr) throw pkgErr;

      const products = (rawProds || [])
        .map((p: any) => ({
          id: p.id,
          name: p.name || 'Unknown Product',
          code: p.code || '',
          unit_type: p.unit_type || 'pcs',
          product_type: p.product_type || 'NFI',
          is_open_stock: Boolean(p.is_open_stock),
          sort_order: getProductCatalogOrder(p),
        }))
        .sort((a, b) => {
          if (a.sort_order !== b.sort_order) {
            if (a.sort_order <= 0) return 1;
            if (b.sort_order <= 0) return -1;
            return a.sort_order - b.sort_order;
          }
          return a.name.localeCompare(b.name);
        });

      return NextResponse.json(
        {
          ok: true,
          bag_items: bagItems,
          products,
          packages: pkgData || [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // মোড ২: মূল পেজের সম্পূর্ণ ডেটা + Recycle Bin (Trashed Manifests) লোড
    const noDpAssigned = !auth.isSuperAdmin && auth.assignedDpIds.length === 0;
    const authUserPayload = {
      id: auth.userId,
      name: auth.userName,
      email: auth.userEmail || '',
      role_name: auth.roleName,
      is_super_admin: auth.isSuperAdmin,
      no_dp_assigned: noDpAssigned,
    };

    if (noDpAssigned) {
      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          auth_user: authUserPayload,
          distribution_points: [],
          manifest_types: [],
          manifests: [],
          trashed_manifests: [],
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    let dpQuery = supabase
      .from('distribution_points')
      .select('id, name, code, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    let activeMnfQuery = supabase
      .from('manifests')
      .select(
        `*, distribution_points (id, name, code), manifest_items (id, target_qty, distributed_qty, sort_order, products (name))`
      )
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    let trashedMnfQuery = supabase
      .from('manifests')
      .select(
        `*, distribution_points (id, name, code), manifest_items (id, target_qty, distributed_qty, sort_order, products (name))`
      )
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false });

    if (!auth.isSuperAdmin) {
      dpQuery = dpQuery.in('id', auth.assignedDpIds);
      activeMnfQuery = activeMnfQuery.in('distribution_point_id', auth.assignedDpIds);
      trashedMnfQuery = trashedMnfQuery.in('distribution_point_id', auth.assignedDpIds);
    }

    const [
      { data: dps, error: dpErr },
      { data: types, error: typeErr },
      { data: mnfData, error: mnfErr },
      { data: trashedData, error: trashErr },
    ] = await Promise.all([
      dpQuery,
      supabase.from('manifest_types').select('*').order('sort_order', { ascending: true }),
      activeMnfQuery,
      trashedMnfQuery,
    ]);

    if (dpErr) throw dpErr;
    if (typeErr) throw typeErr;
    if (mnfErr) throw mnfErr;
    if (trashErr) throw trashErr;

    const allIds = [...(mnfData || []), ...(trashedData || [])]
      .map((m: any) => String(m.id || ''))
      .filter(Boolean);
    const usageCounts = await getSubmittedReportCountsByManifest(supabase, allIds);

    const normalizedManifests = sortManifests(
      (mnfData || []).map((m: any) => ({
        ...m,
        submitted_report_count: usageCounts[m.id] || 0,
        manifest_items: sortBagItems(m.manifest_items || []),
      }))
    );

    const normalizedTrashed = (trashedData || []).map((m: any) => ({
      ...m,
      submitted_report_count: usageCounts[m.id] || 0,
      manifest_items: sortBagItems(m.manifest_items || []),
    }));

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        auth_user: authUserPayload,
        distribution_points: dps || [],
        manifest_types: types || [],
        manifests: normalizedManifests,
        trashed_manifests: normalizedTrashed,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load manifests.' },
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

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();
    const operatorLabel = auth.userName || auth.userEmail || 'User';

    // ১. নতুন Manifest তৈরি
    if (action === 'create_manifest') {
      const dpId = String(payload?.distribution_point_id || '').trim();
      const rawTitle = String(payload?.title || '').trim();
      const manifestCode = String(payload?.manifest_code || '').trim();
      const validFrom = String(payload?.valid_from || '').split('T')[0].trim();
      const validTo = String(payload?.valid_to || '').split('T')[0].trim();
      const manifestType = String(payload?.manifest_type || '').trim();
      const parsedTarget = Math.max(0, parseInt(String(payload?.target_total ?? '0'), 10) || 0);
      const hhOverride = sanitizeHhCalcModeOverride(payload?.hh_calc_mode);

      if (!dpId || !isDpPermitted(auth, dpId)) {
        return NextResponse.json(
          { error: 'You are not authorized to create a manifest for this Distribution Point.' },
          { status: 403 }
        );
      }
      if (!manifestCode || !rawTitle || !validFrom || !validTo || !manifestType) {
        return NextResponse.json(
          { error: 'All required fields including Valid From & Valid To must be filled.' },
          { status: 400 }
        );
      }
      if (validTo < validFrom) {
        return NextResponse.json(
          { error: 'Valid To date cannot be earlier than Valid From date.' },
          { status: 400 }
        );
      }

      const { data: dup } = await supabase
        .from('manifests')
        .select('id')
        .ilike('title', rawTitle)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();

      if (dup) {
        return NextResponse.json(
          { error: `A manifest with title "${rawTitle}" already exists!` },
          { status: 409 }
        );
      }

      const { data: dpMnfs } = await supabase
        .from('manifests')
        .select('sort_order')
        .eq('distribution_point_id', dpId)
        .is('deleted_at', null);
      const maxOrder = (dpMnfs || []).reduce(
        (max: number, m: any) => Math.max(max, Number(m.sort_order) || 0),
        0
      );
      const nextOrder = Math.max(maxOrder, (dpMnfs || []).length) + 1;

      const { data: created, error: insErr } = await supabase
        .from('manifests')
        .insert([
          {
            manifest_code: manifestCode,
            title: rawTitle,
            valid_from: validFrom,
            valid_to: validTo,
            distribution_point_id: dpId,
            manifest_type: manifestType,
            target_total: parsedTarget,
            hh_calc_mode: hhOverride,
            portal_site_id: null,
            portal_manifest_name: null,
            status: 'Active',
            is_active: true,
            status_override: 'auto',
            review_status: 'approved',
            report_category: 'manual_only',
            sort_order: nextOrder,
          },
        ])
        .select('id, manifest_code, title')
        .single();

      if (insErr) throw insErr;

      let autoAttachedCount = 0;
      if (created?.id) {
        const { data: matchedType } = await supabase
          .from('manifest_types')
          .select('id')
          .ilike('name', manifestType)
          .limit(1)
          .maybeSingle();

        if (matchedType?.id) {
          const { data: defProds } = await supabase
            .from('manifest_type_default_products')
            .select('product_id, qty_per_hh, report_column_header, sort_order')
            .eq('manifest_type_id', matchedType.id)
            .order('sort_order', { ascending: true });

          if (defProds && defProds.length > 0) {
            const rowsToInsert = defProds.map((dpRow: any, idx: number) => ({
              manifest_id: created.id,
              product_id: dpRow.product_id,
              qty_per_hh: Number(dpRow.qty_per_hh) || 1,
              report_column_header: dpRow.report_column_header || null,
              target_qty: 0,
              sort_order: idx + 1,
            }));
            const { error: defErr } = await supabase.from('manifest_items').insert(rowsToInsert);
            if (!defErr) autoAttachedCount = rowsToInsert.length;
          }
        }
      }

      return NextResponse.json({
        ok: true,
        manifest: created,
        auto_attached_count: autoAttachedCount,
      });
    }

    // ২. Manifest এডিট
    if (action === 'edit_manifest') {
      const id = String(payload?.id || '').trim();
      const rawTitle = String(payload?.title || '').trim();
      const newDpId = String(payload?.distribution_point_id || '').trim();
      const validFrom = String(payload?.valid_from || '').split('T')[0].trim();
      const validTo = String(payload?.valid_to || '').split('T')[0].trim();
      const manifestType = String(payload?.manifest_type || '').trim();
      const editStatus = String(payload?.status || 'Active').trim();
      const parsedTarget = Math.max(0, parseInt(String(payload?.target_total ?? '0'), 10) || 0);

      if (!id || !rawTitle || !newDpId || !validFrom || !validTo) {
        return NextResponse.json({ error: 'All required fields must be filled.' }, { status: 400 });
      }
      if (validTo < validFrom) {
        return NextResponse.json(
          { error: 'Valid To date cannot be earlier than Valid From date.' },
          { status: 400 }
        );
      }

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, distribution_point_id, deleted_at')
        .eq('id', id)
        .maybeSingle();

      if (!existing || existing.deleted_at) {
        return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      }
      if (!isDpPermitted(auth, existing.distribution_point_id) || !isDpPermitted(auth, newDpId)) {
        return NextResponse.json(
          { error: 'You are not authorized to edit this manifest.' },
          { status: 403 }
        );
      }

      const { data: dup } = await supabase
        .from('manifests')
        .select('id')
        .ilike('title', rawTitle)
        .neq('id', id)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();

      if (dup) {
        return NextResponse.json(
          { error: `A manifest with title "${rawTitle}" already exists!` },
          { status: 409 }
        );
      }

      const nextStatusOverride = editStatus === 'Active' ? 'auto' : 'force_inactive';
      const updatePatch: Record<string, any> = {
        title: rawTitle,
        valid_from: validFrom,
        valid_to: validTo,
        distribution_point_id: newDpId,
        manifest_type: manifestType || null,
        target_total: parsedTarget,
        status: editStatus,
        is_active: editStatus === 'Active',
        status_override: nextStatusOverride,
      };

      if (payload?.hh_calc_mode !== undefined) {
        updatePatch.hh_calc_mode = sanitizeHhCalcModeOverride(payload.hh_calc_mode);
      }

      const { error: updErr } = await supabase
        .from('manifests')
        .update(updatePatch)
        .eq('id', id);

      if (updErr) throw updErr;

      return NextResponse.json({ ok: true, message: 'Manifest updated successfully.' });
    }

    // ৩ক. Manifest Soft Delete -> Move to Recycle Bin (Common Master Password Required)
    if (action === 'delete_manifest') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Delete blocked.' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, title, distribution_point_id, deleted_at')
        .eq('id', id)
        .maybeSingle();

      if (!existing) return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      if (!isDpPermitted(auth, existing.distribution_point_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to delete this manifest.' },
          { status: 403 }
        );
      }

      const { count: submittedLines } = await supabase
        .from('distribution_items')
        .select('id', { count: 'exact', head: true })
        .eq('manifest_id', id);

      const { error: softErr } = await supabase
        .from('manifests')
        .update({
          deleted_at: new Date().toISOString(),
          deleted_by: operatorLabel,
          is_active: false,
          status: 'Inactive',
          status_override: 'force_inactive',
        })
        .eq('id', id);

      if (softErr) throw softErr;

      const reportCount = submittedLines || 0;
      return NextResponse.json({
        ok: true,
        submitted_report_count: reportCount,
        message:
          reportCount > 0
            ? `Moved to Recycle Bin safely. All ${reportCount} submitted report line(s) remain 100% intact and you can restore anytime.`
            : 'Manifest moved to Recycle Bin. You can restore it or permanently delete it from Recycle Bin.',
      });
    }

    // ৩খ. Recycle Bin থেকে ১ ক্লিকে Restore (Recovery)
    if (action === 'restore_manifest') {
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, title, distribution_point_id, deleted_at')
        .eq('id', id)
        .maybeSingle();

      if (!existing) return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      if (!isDpPermitted(auth, existing.distribution_point_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to restore this manifest.' },
          { status: 403 }
        );
      }

      const { error: resErr } = await supabase
        .from('manifests')
        .update({
          deleted_at: null,
          deleted_by: null,
          status: 'Active',
          is_active: true,
          status_override: 'auto',
        })
        .eq('id', id);

      if (resErr) throw resErr;

      return NextResponse.json({
        ok: true,
        message: `Manifest "${existing.title}" restored from Recycle Bin!`,
      });
    }

    // ৩গ. Recycle Bin থেকে Permanent Delete (Master Password + Usage Block Guard)
    if (action === 'permanent_delete_manifest') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Permanent delete blocked.' },
          { status: 403 }
        );
      }

      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, title, distribution_point_id, deleted_at')
        .eq('id', id)
        .maybeSingle();

      if (!existing) return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      if (!isDpPermitted(auth, existing.distribution_point_id)) {
        return NextResponse.json(
          { error: 'You are not authorized to permanently delete this manifest.' },
          { status: 403 }
        );
      }

      // Usage Guard: ১টিও সাবমিট করা রিপোর্ট থাকলে হার্ড-ডিলিট সম্পূর্ণ ব্লক
      const { count: submittedLines, error: cntErr } = await supabase
        .from('distribution_items')
        .select('id', { count: 'exact', head: true })
        .eq('manifest_id', id);

      if (cntErr) throw cntErr;

      if ((submittedLines || 0) > 0) {
        return NextResponse.json(
          {
            error: `Permanent delete blocked! This manifest has ${submittedLines} submitted distribution report line(s). Keep it in Recycle Bin (or Restore it) so historical reports and stock totals stay 100% accurate.`,
          },
          { status: 409 }
        );
      }

      await supabase.from('manifest_items').delete().eq('manifest_id', id);
      const { error: delErr } = await supabase.from('manifests').delete().eq('id', id);
      if (delErr) throw delErr;

      return NextResponse.json({
        ok: true,
        message: `Manifest "${existing.title}" permanently deleted (0 submitted reports).`,
      });
    }

    // ৪. Manifest সিকোয়েন্স সেভ
    if (action === 'save_manifest_sequence') {
      const orderedIds: string[] = Array.isArray(payload?.ordered_ids)
        ? payload.ordered_ids.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];
      if (orderedIds.length === 0) {
        return NextResponse.json({ ok: true });
      }

      if (!auth.isSuperAdmin) {
        const { data: rows } = await supabase
          .from('manifests')
          .select('id, distribution_point_id')
          .in('id', orderedIds);
        const unauthorized = (rows || []).some(
          (r: any) => !isDpPermitted(auth, r.distribution_point_id)
        );
        if (unauthorized) {
          return NextResponse.json(
            { error: 'Not authorized to reorder one or more manifests.' },
            { status: 403 }
          );
        }
      }

      const results = await Promise.all(
        orderedIds.map((id, idx) =>
          supabase.from('manifests').update({ sort_order: idx + 1 }).eq('id', id)
        )
      );
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) throw firstErr;

      return NextResponse.json({ ok: true, message: 'Manifest sequence updated!' });
    }

    // ৫–৯. Items Builder অপারেশন
    const targetManifestId = String(payload?.manifest_id || '').trim();
    if (!targetManifestId) {
      return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });
    }

    const { data: targetMnf } = await supabase
      .from('manifests')
      .select('id, distribution_point_id')
      .eq('id', targetManifestId)
      .maybeSingle();

    if (!targetMnf) {
      return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
    }
    if (!isDpPermitted(auth, targetMnf.distribution_point_id)) {
      return NextResponse.json(
        { error: 'You are not authorized to modify items for this manifest.' },
        { status: 403 }
      );
    }

    if (action === 'add_bag_item') {
      const productId = String(payload?.product_id || '').trim();
      if (!productId) {
        return NextResponse.json({ error: 'Product ID is required.' }, { status: 400 });
      }

      const currentItems = await fetchBagItemsForManifest(supabase, targetManifestId);
      if (currentItems.some((i) => i.product_id === productId)) {
        return NextResponse.json({ ok: true, bag_items: currentItems });
      }

      const maxOrder = currentItems.reduce((m, i) => Math.max(m, i.sort_order), 0);
      const nextOrder = Math.max(maxOrder, currentItems.length) + 1;

      const { error: insErr } = await supabase.from('manifest_items').insert([
        {
          manifest_id: targetManifestId,
          product_id: productId,
          target_qty: 0,
          qty_per_hh: 1,
          sort_order: nextOrder,
        },
      ]);
      if (insErr) throw insErr;

      const updatedBag = await fetchBagItemsForManifest(supabase, targetManifestId);
      return NextResponse.json({ ok: true, bag_items: updatedBag });
    }

    if (action === 'add_package_to_bag') {
      const groupId = String(payload?.group_id || '').trim();
      if (!groupId) return NextResponse.json({ error: 'Package ID is required.' }, { status: 400 });

      const [currentItems, { data: grpItems, error: grpErr }] = await Promise.all([
        fetchBagItemsForManifest(supabase, targetManifestId),
        supabase.from('product_group_items').select('product_id').eq('group_id', groupId),
      ]);
      if (grpErr) throw grpErr;

      const existingProdIds = new Set(currentItems.map((i) => i.product_id));
      let nextOrder =
        Math.max(
          currentItems.reduce((m, i) => Math.max(m, i.sort_order), 0),
          currentItems.length
        ) + 1;

      const toInsert: any[] = [];
      for (const gi of grpItems || []) {
        if (!gi.product_id || existingProdIds.has(gi.product_id)) continue;
        existingProdIds.add(gi.product_id);
        toInsert.push({
          manifest_id: targetManifestId,
          product_id: gi.product_id,
          target_qty: 0,
          qty_per_hh: 1,
          sort_order: nextOrder++,
        });
      }

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('manifest_items').insert(toInsert);
        if (insErr) throw insErr;
      }

      const updatedBag = await fetchBagItemsForManifest(supabase, targetManifestId);
      return NextResponse.json({
        ok: true,
        added_count: toInsert.length,
        bag_items: updatedBag,
      });
    }

    if (action === 'remove_bag_item') {
      const dbId = String(payload?.db_id || '').trim();
      if (!dbId) return NextResponse.json({ error: 'Item ID is required.' }, { status: 400 });

      const { error: delErr } = await supabase
        .from('manifest_items')
        .delete()
        .eq('id', dbId)
        .eq('manifest_id', targetManifestId);
      if (delErr) throw delErr;

      const remaining = await fetchBagItemsForManifest(supabase, targetManifestId);
      if (remaining.length > 0) {
        await Promise.all(
          remaining.map((item, idx) =>
            supabase
              .from('manifest_items')
              .update({ sort_order: idx + 1 })
              .eq('id', item.db_id)
              .eq('manifest_id', targetManifestId)
          )
        );
      }

      const updatedBag = await fetchBagItemsForManifest(supabase, targetManifestId);
      return NextResponse.json({ ok: true, bag_items: updatedBag });
    }

    if (action === 'update_bag_item_qty') {
      const dbId = String(payload?.db_id || '').trim();
      const targetQty = Math.max(0, parseInt(String(payload?.target_qty ?? '0'), 10) || 0);
      if (!dbId) return NextResponse.json({ error: 'Item ID is required.' }, { status: 400 });

      const { error: updErr } = await supabase
        .from('manifest_items')
        .update({ target_qty: targetQty })
        .eq('id', dbId)
        .eq('manifest_id', targetManifestId);
      if (updErr) throw updErr;

      return NextResponse.json({ ok: true, target_qty: targetQty });
    }

    if (action === 'save_bag_sequence') {
      const orderedDbIds: string[] = Array.isArray(payload?.ordered_db_ids)
        ? payload.ordered_db_ids.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];

      if (orderedDbIds.length > 0) {
        const results = await Promise.all(
          orderedDbIds.map((dbId, idx) =>
            supabase
              .from('manifest_items')
              .update({ sort_order: idx + 1 })
              .eq('id', dbId)
              .eq('manifest_id', targetManifestId)
          )
        );
        const firstErr = results.find((r) => r.error)?.error;
        if (firstErr) throw firstErr;
      }

      const updatedBag = await fetchBagItemsForManifest(supabase, targetManifestId);
      return NextResponse.json({ ok: true, bag_items: updatedBag });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Manifest operation failed.' },
      { status: 500 }
    );
  }
}