import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { getTodayGmt6, resolveWarehouseAuth } from '@/lib/warehouseServer';
import { normalizeColumnKey } from '@/lib/gdtV2/engine';
import { ManifestHhCalcMode } from '@/lib/gdtV2/types';

export const maxDuration = 60;

interface ProductLookup {
  id: string;
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type: string | null;
}

function isValidManifestHhMode(val: any): val is ManifestHhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

function cleanStringArray(val: any): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || '').trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

async function upsertProductRouteSafe(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  params: {
    route_scope: 'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE';
    strategy_id: string | null;
    manifest_id: string | null;
    raw_column_name: string;
    product_id: string;
    qty_multiplier: number;
    updated_by: string | null;
  }
) {
  const normKey = normalizeColumnKey(params.raw_column_name);
  if (!normKey || !params.product_id) return null;

  let query = supabase
    .from('gdt_v2_product_routes')
    .select('id')
    .eq('route_scope', params.route_scope)
    .eq('normalized_column_key', normKey);

  if (params.route_scope === 'STRATEGY_DEFAULT') {
    if (!params.strategy_id) return null;
    query = query.eq('strategy_id', params.strategy_id);
  } else {
    if (!params.manifest_id) return null;
    query = query.eq('manifest_id', params.manifest_id);
  }

  const { data: existing } = await query.limit(1).maybeSingle();
  const nowIso = new Date().toISOString();

  if (existing?.id) {
    const { data: updated, error } = await supabase
      .from('gdt_v2_product_routes')
      .update({
        raw_column_name: params.raw_column_name.trim(),
        product_id: params.product_id,
        qty_multiplier: params.qty_multiplier > 0 ? params.qty_multiplier : 1,
        is_active: true,
        updated_by: params.updated_by,
        updated_at: nowIso,
      })
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw error;
    return updated;
  }

  const { data: inserted, error } = await supabase
    .from('gdt_v2_product_routes')
    .insert({
      route_scope: params.route_scope,
      strategy_id: params.route_scope === 'STRATEGY_DEFAULT' ? params.strategy_id : null,
      manifest_id: params.route_scope === 'MANIFEST_OVERRIDE' ? params.manifest_id : null,
      raw_column_name: params.raw_column_name.trim(),
      normalized_column_key: normKey,
      product_id: params.product_id,
      qty_multiplier: params.qty_multiplier > 0 ? params.qty_multiplier : 1,
      is_active: true,
      updated_by: params.updated_by,
      updated_at: nowIso,
    })
    .select('*')
    .single();
  if (error) throw error;
  return inserted;
}

async function resyncSavedDailyStoreForRoute(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  params: {
    route_scope: 'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE';
    strategy_id: string | null;
    manifest_id: string | null;
    normalized_column_key: string;
    product: ProductLookup;
  }
): Promise<number> {
  let query = supabase
    .from('gdt_v2_daily_store')
    .select('id, item_lines, manifest_id, strategy_id')
    .limit(500);

  if (params.route_scope === 'MANIFEST_OVERRIDE' && params.manifest_id) {
    query = query.eq('manifest_id', params.manifest_id);
  } else if (params.route_scope === 'STRATEGY_DEFAULT' && params.strategy_id) {
    query = query.eq('strategy_id', params.strategy_id);
  } else {
    return 0;
  }

  const { data: rows } = await query;
  if (!Array.isArray(rows) || rows.length === 0) return 0;

  let updatedCount = 0;
  const nowIso = new Date().toISOString();

  for (const row of rows) {
    const lines: any[] = Array.isArray(row.item_lines) ? row.item_lines : [];
    let touched = false;

    const nextLines = lines.map((ln) => {
      const k = normalizeColumnKey(ln.normalized_key || ln.raw_column);
      if (k !== params.normalized_column_key) return ln;
      if (
        params.route_scope === 'STRATEGY_DEFAULT' &&
        ln.routing_source === 'MANIFEST_OVERRIDE'
      ) {
        return ln;
      }
      touched = true;
      return {
        ...ln,
        product_id: params.product.id,
        product_name: params.product.name,
        product_code: params.product.code || null,
        routing_source: params.route_scope,
      };
    });

    if (touched) {
      const unmappedCount = nextLines.filter((l) => l.routing_source === 'UNMAPPED').length;
      const { error } = await supabase
        .from('gdt_v2_daily_store')
        .update({
          item_lines: nextLines,
          unmapped_count: unmappedCount,
          updated_at: nowIso,
        })
        .eq('id', row.id);
      if (!error) updatedCount++;
    }
  }

  return updatedCount;
}

async function attachProductToMatchingDpManifests(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  params: {
    manifestIds: string[];
    productId: string;
    rawColumnName: string;
  }
): Promise<number> {
  if (params.manifestIds.length === 0 || !params.productId) return 0;

  const { data: existingItems } = await supabase
    .from('manifest_items')
    .select('id, manifest_id, product_id, report_column_header, sort_order')
    .in('manifest_id', params.manifestIds);

  const byManifest: Record<string, any[]> = {};
  for (const it of existingItems || []) {
    const mid = String(it.manifest_id);
    if (!byManifest[mid]) byManifest[mid] = [];
    byManifest[mid].push(it);
  }

  const toInsert: any[] = [];
  let updatedHeaderCount = 0;

  for (const mid of params.manifestIds) {
    const list = byManifest[mid] || [];
    const found = list.find((x) => String(x.product_id) === params.productId);
    if (found) {
      if (!found.report_column_header && params.rawColumnName) {
        await supabase
          .from('manifest_items')
          .update({ report_column_header: params.rawColumnName.trim() })
          .eq('id', found.id);
        updatedHeaderCount++;
      }
      continue;
    }

    const maxSort = list.reduce((mx, x) => Math.max(mx, Number(x.sort_order) || 0), 0);
    toInsert.push({
      manifest_id: mid,
      product_id: params.productId,
      qty_per_hh: 1,
      report_column_header: params.rawColumnName.trim() || null,
      target_qty: 0,
      distributed_qty: 0,
      sort_order: maxSort + 1,
    });
  }

  if (toInsert.length > 0) {
    await supabase.from('manifest_items').insert(toInsert);
  }

  return toInsert.length + updatedHeaderCount;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const scopeParam = (req.nextUrl.searchParams.get('scope') || '').trim().toUpperCase();
    const todayGmt6 = getTodayGmt6();

    let stratQuery = supabase
      .from('gdt_v2_strategies')
      .select('*')
      .order('strategy_scope', { ascending: true })
      .order('priority', { ascending: true })
      .order('name', { ascending: true });

    if (scopeParam === 'DAILY' || scopeParam === 'SUMMARY') {
      stratQuery = stratQuery.eq('strategy_scope', scopeParam);
    }

    const [
      { data: strategies, error: sErr },
      { data: routes, error: rErr },
      { data: rawManifests, error: mErr },
      { data: manifestItems, error: miErr },
      { data: manifestTypes, error: mtErr },
      { data: typeDefaultProducts, error: tdpErr },
      { data: products, error: pErr },
      { data: dps, error: dpErr },
      { data: sites, error: siteErr },
      { data: catalogReports, error: catErr },
      { data: workerRows, error: wErr },
    ] = await Promise.all([
      stratQuery,
      supabase
        .from('gdt_v2_product_routes')
        .select('*')
        .eq('is_active', true)
        .order('updated_at', { ascending: false }),
      supabase
        .from('manifests')
        .select(
          'id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, hh_calc_mode, is_active, status, status_override, valid_from, valid_to, source_daily_report_name'
        )
        .is('deleted_at', null)
        .order('is_active', { ascending: false })
        .order('title', { ascending: true })
        .limit(1200),
      supabase
        .from('manifest_items')
        .select('manifest_id, product_id, report_column_header, qty_per_hh')
        .order('sort_order', { ascending: true }),
      supabase
        .from('manifest_types')
        .select(
          'id, name, match_keywords, default_report_category, default_source_daily_report, hh_calc_mode, is_active'
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('manifest_type_default_products')
        .select('id, manifest_type_id, product_id, qty_per_hh, report_column_header, sort_order')
        .order('sort_order', { ascending: true }),
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type')
        .order('name', { ascending: true }),
      supabase
        .from('distribution_points')
        .select('id, name, code')
        .order('sort_order', { ascending: true }),
      supabase
        .from('gdt_sites')
        .select('id, site_name, site_code, sort_order')
        .order('sort_order', { ascending: true }),
      supabase
        .from('gdt_report_catalog')
        .select('id, site_id, report_name, date_mode, read_mode')
        .order('report_name', { ascending: true }),
      supabase
        .from('gdt_workers')
        .select('worker_id, worker_name, status, last_heartbeat')
        .order('worker_name', { ascending: true }),
    ]);

    if (sErr) throw sErr;
    if (rErr) throw rErr;
    if (mErr) throw mErr;
    if (miErr) throw miErr;
    if (mtErr) throw mtErr;
    if (tdpErr) throw tdpErr;
    if (pErr) throw pErr;
    if (dpErr) throw dpErr;
    if (siteErr) throw siteErr;
    if (catErr) throw catErr;
    if (wErr) throw wErr;

    const typeHhModeMap = new Map<string, ManifestHhCalcMode>();
    for (const mt of manifestTypes || []) {
      if (mt.name && isValidManifestHhMode(mt.hh_calc_mode)) {
        typeHhModeMap.set(String(mt.name).trim().toLowerCase(), mt.hh_calc_mode);
      }
    }

    const itemsByManifest: Record<string, any[]> = {};
    for (const it of manifestItems || []) {
      const mid = String(it.manifest_id);
      if (!itemsByManifest[mid]) itemsByManifest[mid] = [];
      itemsByManifest[mid].push({
        product_id: it.product_id,
        report_column_header: it.report_column_header || null,
        qty_per_hh: Number(it.qty_per_hh) || 1,
      });
    }

    const manifests = (rawManifests || []).map((m: any) => {
      const effectiveHhMode: ManifestHhCalcMode = isValidManifestHhMode(m.hh_calc_mode)
        ? m.hh_calc_mode
        : typeHhModeMap.get(String(m.manifest_type || '').trim().toLowerCase()) || 'sum_item_hh';

      return {
        ...m,
        effective_hh_calc_mode: effectiveHhMode,
        items: itemsByManifest[String(m.id)] || [],
      };
    });

    const nowMs = Date.now();
    const workers = (workerRows || []).map((w: any) => {
      const hb = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
      const alive = hb > 0 && nowMs - hb < 90000;
      return {
        worker_id: w.worker_id,
        worker_name: w.worker_name,
        status: alive ? w.status : 'offline',
        last_heartbeat: w.last_heartbeat || null,
      };
    });

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        strategies: strategies || [],
        routes: routes || [],
        manifests,
        manifest_types: manifestTypes || [],
        type_default_products: typeDefaultProducts || [],
        products: products || [],
        distribution_points: dps || [],
        sites: sites || [],
        catalog_reports: catalogReports || [],
        workers,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load GDT V2 strategies.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { action, payload } = body || {};
    const supabase = getGdtAdminSupabase();
    const nowIso = new Date().toISOString();

    if (action === 'save_strategy') {
      const name = String(payload?.name || '').trim();
      const strategyScope =
        String(payload?.strategy_scope || 'DAILY').toUpperCase() === 'SUMMARY'
          ? 'SUMMARY'
          : 'DAILY';

      if (!name) {
        return NextResponse.json({ error: 'Strategy name is required.' }, { status: 400 });
      }

      const rawCubes: any[] = Array.isArray(payload?.column_cubes) ? payload.column_cubes : [];
      const sanitizedCubes = rawCubes
        .map((c) => {
          const role = String(c.role || 'PRODUCT_QTY').toUpperCase();
          if (role === 'PRODUCT_LINK') {
            return {
              header: String(c.header || '__LINK__').trim() || '__LINK__',
              role: 'PRODUCT_LINK',
              product_id: c.product_id ? String(c.product_id).trim() : null,
              source_type:
                c.source_type === 'HH_COUNT' || c.source_type === 'MIRROR_PRODUCT'
                  ? c.source_type
                  : 'COLUMN',
              source_ref: c.source_ref ? String(c.source_ref).trim() : null,
              qty_multiplier: Number(c.qty_multiplier) > 0 ? Number(c.qty_multiplier) : 1,
            };
          }
          return {
            header: String(c.header || '').trim(),
            role,
            product_id: c.product_id ? String(c.product_id).trim() : null,
            qty_multiplier: Number(c.qty_multiplier) > 0 ? Number(c.qty_multiplier) : 1,
          };
        })
        .filter((c) => (c.role === 'PRODUCT_LINK' ? Boolean(c.product_id) : c.header.length > 0));

      const dbPayload = {
        name,
        strategy_scope: strategyScope,
        report_category: String(
          payload?.report_category ||
            (strategyScope === 'SUMMARY' ? 'summary_reporting' : 'daily_reporting')
        ),
        priority: Math.max(1, Math.min(999, Number(payload?.priority) || 100)),
        is_active: payload?.is_active !== false,
        linked_manifest_types: cleanStringArray(payload?.linked_manifest_types),
        report_title_keywords: cleanStringArray(payload?.report_title_keywords),
        manifest_name_keywords: cleanStringArray(payload?.manifest_name_keywords),
        required_headers: cleanStringArray(payload?.required_headers),
        hh_rule_mode: String(payload?.hh_rule_mode || 'from_manifest_rule'),
        forward_fill_dates: payload?.forward_fill_dates !== false,
        prefer_data_rows_over_total: payload?.prefer_data_rows_over_total !== false,
        cross_check_total_row: payload?.cross_check_total_row !== false,
        multi_manifest_mode: Boolean(payload?.multi_manifest_mode),
        column_cubes: sanitizedCubes,
        notes: payload?.notes ? String(payload.notes).trim() : null,
        updated_at: nowIso,
      };

      const existingId = payload?.id ? String(payload.id).trim() : null;
      let savedStrategy: any = null;

      if (existingId) {
        const { data, error } = await supabase
          .from('gdt_v2_strategies')
          .update(dbPayload)
          .eq('id', existingId)
          .select('*')
          .single();
        if (error) throw error;
        savedStrategy = data;
      } else {
        const { data, error } = await supabase
          .from('gdt_v2_strategies')
          .insert(dbPayload)
          .select('*')
          .single();
        if (error) throw error;
        savedStrategy = data;
      }

      let routesSynced = 0;
      for (const cube of sanitizedCubes) {
        if (cube.role === 'PRODUCT_QTY' && cube.product_id) {
          await upsertProductRouteSafe(supabase, {
            route_scope: 'STRATEGY_DEFAULT',
            strategy_id: savedStrategy.id,
            manifest_id: null,
            raw_column_name: cube.header,
            product_id: cube.product_id,
            qty_multiplier: cube.qty_multiplier || 1,
            updated_by: auth.userEmail || auth.userName || null,
          });
          routesSynced++;
        }
      }

      const combinedLinksCount = sanitizedCubes.filter((c) => c.role === 'PRODUCT_LINK').length;

      return NextResponse.json({
        ok: true,
        strategy: savedStrategy,
        routes_synced: routesSynced,
        combined_links_count: combinedLinksCount,
        message: `Strategy "${savedStrategy.name}" saved (${routesSynced} column route(s), ${combinedLinksCount} combined manifest product link(s)).`,
      });
    }

    if (action === 'delete_strategy') {
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Strategy ID is required.' }, { status: 400 });
      }
      const { error } = await supabase.from('gdt_v2_strategies').delete().eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Strategy deleted successfully.' });
    }

    if (action === 'save_product_route') {
      const routeScope =
        String(payload?.route_scope || 'STRATEGY_DEFAULT').toUpperCase() === 'MANIFEST_OVERRIDE'
          ? 'MANIFEST_OVERRIDE'
          : 'STRATEGY_DEFAULT';
      const strategyId = payload?.strategy_id ? String(payload.strategy_id).trim() : null;
      const manifestId = payload?.manifest_id ? String(payload.manifest_id).trim() : null;
      const rawColumnName = String(payload?.raw_column_name || '').trim();
      const productId = String(payload?.product_id || '').trim();
      const qtyMultiplier = Number(payload?.qty_multiplier) > 0 ? Number(payload.qty_multiplier) : 1;
      const applyToPreviousRecords = Boolean(payload?.apply_to_previous_records);
      const alsoAttachDpManifest = Boolean(payload?.also_attach_dp_manifest);

      if (!rawColumnName || !productId) {
        return NextResponse.json(
          { error: 'Column header name and Warehouse Product are required.' },
          { status: 400 }
        );
      }
      if (routeScope === 'STRATEGY_DEFAULT' && !strategyId) {
        return NextResponse.json(
          { error: 'Please save or select a Strategy first before saving a Strategy Default route.' },
          { status: 400 }
        );
      }
      if (routeScope === 'MANIFEST_OVERRIDE' && !manifestId) {
        return NextResponse.json(
          { error: 'A matched dp-manifest is required for Current Manifest Override.' },
          { status: 400 }
        );
      }

      const { data: prodRow, error: prodErr } = await supabase
        .from('products')
        .select('id, name, code, unit_type, product_type')
        .eq('id', productId)
        .single();
      if (prodErr || !prodRow) {
        return NextResponse.json({ error: 'Selected Warehouse Product not found.' }, { status: 404 });
      }

      const savedRoute = await upsertProductRouteSafe(supabase, {
        route_scope: routeScope,
        strategy_id: strategyId,
        manifest_id: manifestId,
        raw_column_name: rawColumnName,
        product_id: productId,
        qty_multiplier: qtyMultiplier,
        updated_by: auth.userEmail || auth.userName || null,
      });

      if (routeScope === 'STRATEGY_DEFAULT' && strategyId) {
        const { data: strat } = await supabase
          .from('gdt_v2_strategies')
          .select('id, column_cubes, manifest_name_keywords, linked_manifest_types')
          .eq('id', strategyId)
          .maybeSingle();

        if (strat) {
          const normKey = normalizeColumnKey(rawColumnName);
          const cubes: any[] = Array.isArray(strat.column_cubes) ? [...strat.column_cubes] : [];
          const idx = cubes.findIndex(
            (c) => c.role !== 'PRODUCT_LINK' && normalizeColumnKey(c.header) === normKey
          );
          if (idx >= 0) {
            cubes[idx] = {
              ...cubes[idx],
              role: 'PRODUCT_QTY',
              product_id: productId,
              qty_multiplier: qtyMultiplier,
            };
          } else {
            cubes.push({
              header: rawColumnName,
              role: 'PRODUCT_QTY',
              product_id: productId,
              qty_multiplier: qtyMultiplier,
            });
          }
          await supabase
            .from('gdt_v2_strategies')
            .update({ column_cubes: cubes, updated_at: nowIso })
            .eq('id', strategyId);
        }
      }

      let resyncedDailyCount = 0;
      if (applyToPreviousRecords) {
        resyncedDailyCount = await resyncSavedDailyStoreForRoute(supabase, {
          route_scope: routeScope,
          strategy_id: strategyId,
          manifest_id: manifestId,
          normalized_column_key: normalizeColumnKey(rawColumnName),
          product: prodRow as ProductLookup,
        });
      }

      let dpManifestUpdated = 0;
      if (alsoAttachDpManifest) {
        let targetManifestIds: string[] = [];
        if (routeScope === 'MANIFEST_OVERRIDE' && manifestId) {
          targetManifestIds = [manifestId];
        } else if (routeScope === 'STRATEGY_DEFAULT' && strategyId) {
          const { data: strat } = await supabase
            .from('gdt_v2_strategies')
            .select('manifest_name_keywords, linked_manifest_types')
            .eq('id', strategyId)
            .maybeSingle();

          const linkedTypes: string[] = Array.isArray(strat?.linked_manifest_types)
            ? strat!.linked_manifest_types.map((t: string) => t.trim().toLowerCase()).filter(Boolean)
            : [];
          const kws: string[] = Array.isArray(strat?.manifest_name_keywords)
            ? strat!.manifest_name_keywords.map((k: string) => k.trim().toLowerCase()).filter(Boolean)
            : [];

          if (linkedTypes.length > 0 || kws.length > 0) {
            const { data: allMans } = await supabase
              .from('manifests')
              .select('id, title, portal_manifest_name, manifest_type')
              .is('deleted_at', null);

            targetManifestIds = (allMans || [])
              .filter((m: any) => {
                const mType = String(m.manifest_type || '').trim().toLowerCase();
                if (linkedTypes.length > 0 && linkedTypes.includes(mType)) return true;
                const txt = `${m.portal_manifest_name || ''} ${m.title || ''}`.toLowerCase();
                return kws.some((k) => txt.includes(k));
              })
              .map((m: any) => String(m.id));
          } else if (manifestId) {
            targetManifestIds = [manifestId];
          }
        }

        if (targetManifestIds.length > 0) {
          dpManifestUpdated = await attachProductToMatchingDpManifests(supabase, {
            manifestIds: targetManifestIds,
            productId,
            rawColumnName,
          });
        }
      }

      const scopeLabel =
        routeScope === 'MANIFEST_OVERRIDE'
          ? 'Current Manifest Only (Override)'
          : 'Strategy Default (All Matching Manifests)';

      return NextResponse.json({
        ok: true,
        route: savedRoute,
        resynced_daily_count: resyncedDailyCount,
        dp_manifest_updated: dpManifestUpdated,
        message: `Connected "${rawColumnName}" → "${prodRow.name}" [${scopeLabel}]${
          resyncedDailyCount > 0 ? ` • Updated ${resyncedDailyCount} saved record(s)` : ''
        }${dpManifestUpdated > 0 ? ` • Synced ${dpManifestUpdated} dp-manifest item(s)` : ''}.`,
      });
    }

    if (action === 'delete_product_route') {
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Route ID is required.' }, { status: 400 });
      }
      const { error } = await supabase.from('gdt_v2_product_routes').delete().eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Product route removed.' });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Strategy operation failed.' },
      { status: 500 }
    );
  }
}