import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

function sanitizeHhCalcMode(raw: any, allowNull: true): HhCalcMode | null;
function sanitizeHhCalcMode(raw: any, allowNull?: false): HhCalcMode;
function sanitizeHhCalcMode(raw: any, allowNull = false): HhCalcMode | null {
  const clean = String(raw ?? '').trim();
  if (!clean || clean === 'inherit') {
    return allowNull ? null : 'sum_item_hh';
  }
  if (clean === 'max_item_hh' || clean === 'sum_item_hh' || clean === 'manual_required') {
    return clean;
  }
  return allowNull ? null : 'sum_item_hh';
}

function getTodayDhakaIso(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = (isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function normalizeWorkers(rows: any[]) {
  const now = Date.now();
  return (rows || []).map((w) => {
    const hbTime = w.last_heartbeat ? new Date(w.last_heartbeat).getTime() : 0;
    const isFresh = hbTime > 0 && Math.abs(now - hbTime) < 90000;
    let effectiveStatus: 'online' | 'busy' | 'paused' | 'offline' = 'offline';
    if (isFresh && w.status !== 'offline') {
      if (w.status === 'busy') effectiveStatus = 'busy';
      else if (w.status === 'paused' || w.is_paused) effectiveStatus = 'paused';
      else effectiveStatus = 'online';
    }

    return {
      worker_id: w.worker_id,
      worker_name: w.worker_name,
      hostname: w.hostname || null,
      platform: w.platform || null,
      status: effectiveStatus,
      current_job_id: effectiveStatus === 'busy' ? w.current_job_id || null : null,
      last_heartbeat: w.last_heartbeat || null,
    };
  });
}

function sanitizeTargetWorkerId(raw: any): string | null {
  const clean = String(raw || '').trim();
  if (!clean || clean.toUpperCase() === 'AUTO') return null;
  return clean;
}

function computeIsActive(
  validFrom: string | null,
  validTo: string | null,
  statusOverride: string | null,
  fallbackActive: boolean,
  refDate?: string
): boolean {
  if (statusOverride === 'force_active') return true;
  if (statusOverride === 'force_inactive') return false;
  const target = refDate || getTodayDhakaIso();
  if (validFrom && validTo) return target >= validFrom && target <= validTo;
  if (validTo) return target <= validTo;
  if (validFrom) return target >= validFrom;
  return fallbackActive;
}

async function getSubmittedReportCountsByManifest(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  manifestIds: string[]
) {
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

function matchCampUniversal(
  text: string,
  camps: {
    id: string;
    camp_name: string;
    match_keywords: string[] | null;
    distribution_point_id: string | null;
  }[]
) {
  const lower = (text || '').toLowerCase();
  const pairs: { camp: (typeof camps)[number]; keyword: string }[] = [];

  for (const camp of camps) {
    const kws = [camp.camp_name, ...(camp.match_keywords || [])];
    for (const kw of kws) {
      const clean = String(kw || '').trim().toLowerCase();
      if (clean) pairs.push({ camp, keyword: clean });
    }
  }

  pairs.sort((a, b) => b.keyword.length - a.keyword.length);

  for (const p of pairs) {
    if (lower.includes(p.keyword)) return p.camp;
  }
  return null;
}

function matchDpUniversal(
  text: string,
  matchedCamp: { camp_name: string; distribution_point_id: string | null } | null,
  dps: { id: string; name: string; code: string | null }[]
): string | null {
  if (matchedCamp?.distribution_point_id) {
    return matchedCamp.distribution_point_id;
  }
  const lower = (text || '').toLowerCase();
  const campLower = (matchedCamp?.camp_name || '').toLowerCase();
  const sorted = [...dps].sort((a, b) => b.name.length - a.name.length);

  if (campLower) {
    const byCamp = sorted.find(
      (d) =>
        d.name.toLowerCase().includes(campLower) || campLower.includes(d.name.toLowerCase())
    );
    if (byCamp) return byCamp.id;
  }

  const byText = sorted.find(
    (d) =>
      lower.includes(d.name.toLowerCase()) ||
      (d.code && lower.includes(d.code.toLowerCase()))
  );
  return byText ? byText.id : null;
}

function matchManifestTypeUniversal(
  text: string,
  types: {
    id: string;
    name: string;
    match_keywords: string[] | null;
    default_report_category: string | null;
    default_source_daily_report: string | null;
  }[]
) {
  const lower = (text || '').toLowerCase();
  const pairs: { typeRow: (typeof types)[number]; keyword: string; isExplicit: boolean }[] = [];

  for (const t of types) {
    for (const kw of t.match_keywords || []) {
      const clean = String(kw || '').trim().toLowerCase();
      if (clean) pairs.push({ typeRow: t, keyword: clean, isExplicit: true });
    }
    const cleanName = String(t.name || '').trim().toLowerCase();
    if (cleanName) {
      pairs.push({ typeRow: t, keyword: cleanName, isExplicit: false });
    }
  }

  pairs.sort((a, b) => {
    if (b.keyword.length !== a.keyword.length) return b.keyword.length - a.keyword.length;
    return Number(b.isExplicit) - Number(a.isExplicit);
  });

  for (const p of pairs) {
    if (lower.includes(p.keyword)) return p.typeRow;
  }
  return null;
}

/**
 * Non-destructive Additive Merge:
 * Inserts any missing default products from a Manifest Type into matching non-deleted manifests
 * (works even if the manifest already has other products or is Approved), and aligns sort_order
 * without deleting existing items or touching distributed_qty.
 */
async function syncMissingTypeDefaultsToManifests(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  options: {
    typeId: string;
    typeName: string;
    defaultCategory?: string | null;
    includeInactive?: boolean;
  }
) {
  const [{ data: defProds, error: defErr }, { data: matchingManifests, error: mErr }] =
    await Promise.all([
      supabase
        .from('manifest_type_default_products')
        .select('*')
        .eq('manifest_type_id', options.typeId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('manifests')
        .select('id, valid_from, valid_to, status_override, is_active, report_category, target_total')
        .is('deleted_at', null)
        .ilike('manifest_type', options.typeName),
    ]);

  if (defErr) throw defErr;
  if (mErr) throw mErr;
  if (!defProds || defProds.length === 0 || !matchingManifests || matchingManifests.length === 0) {
    return { manifestsUpdated: 0, productsAdded: 0, skippedInactive: 0 };
  }

  const targetManifests: any[] = [];
  let skippedInactive = 0;

  for (const m of matchingManifests) {
    const isActiveNow = computeIsActive(
      m.valid_from,
      m.valid_to,
      m.status_override,
      Boolean(m.is_active)
    );
    if (!options.includeInactive && !isActiveNow) {
      skippedInactive += 1;
      continue;
    }
    targetManifests.push(m);
  }

  if (targetManifests.length === 0) {
    return { manifestsUpdated: 0, productsAdded: 0, skippedInactive };
  }

  const targetIds = targetManifests.map((m) => m.id);
  const existingItems: any[] = [];
  for (let i = 0; i < targetIds.length; i += 100) {
    const chunk = targetIds.slice(i, i + 100);
    const { data: rows } = await supabase
      .from('manifest_items')
      .select('id, manifest_id, product_id, sort_order, report_column_header')
      .in('manifest_id', chunk);
    if (rows) existingItems.push(...rows);
  }

  const existingByManifest = new Map<string, Map<string, any>>();
  for (const it of existingItems) {
    if (!existingByManifest.has(it.manifest_id)) {
      existingByManifest.set(it.manifest_id, new Map());
    }
    existingByManifest.get(it.manifest_id)!.set(String(it.product_id), it);
  }

  let manifestsUpdated = 0;
  let productsAdded = 0;

  for (const m of targetManifests) {
    const prodMap = existingByManifest.get(m.id) || new Map<string, any>();
    const finalCategory = m.report_category || options.defaultCategory || 'manual_only';
    const rowsToInsert: any[] = [];
    let anyChangeForManifest = false;

    for (let idx = 0; idx < defProds.length; idx++) {
      const dp = defProds[idx];
      if (!dp.product_id) continue;
      const desiredSort = idx + 1;
      const existing = prodMap.get(String(dp.product_id));

      if (!existing) {
        rowsToInsert.push({
          manifest_id: m.id,
          product_id: dp.product_id,
          qty_per_hh: Number(dp.qty_per_hh) > 0 ? Number(dp.qty_per_hh) : 1,
          report_column_header: dp.report_column_header || null,
          target_qty:
            finalCategory === 'column_mapped'
              ? 0
              : Math.round((Number(m.target_total) || 0) * (Number(dp.qty_per_hh) || 1)),
          distributed_qty: 0,
          sort_order: desiredSort,
        });
      } else {
        const updatePatch: Record<string, any> = {};
        if (Number(existing.sort_order) !== desiredSort) {
          updatePatch.sort_order = desiredSort;
        }
        if (!existing.report_column_header && dp.report_column_header) {
          updatePatch.report_column_header = dp.report_column_header;
        }
        if (Object.keys(updatePatch).length > 0) {
          await supabase.from('manifest_items').update(updatePatch).eq('id', existing.id);
        }
      }
    }

    const defProdIdSet = new Set(defProds.map((d: any) => String(d.product_id)));
    let extraSort = defProds.length + 1;
    for (const [pid, exItem] of prodMap.entries()) {
      if (!defProdIdSet.has(pid)) {
        if (Number(exItem.sort_order) < extraSort) {
          await supabase
            .from('manifest_items')
            .update({ sort_order: extraSort })
            .eq('id', exItem.id);
        }
        extraSort += 1;
      }
    }

    if (rowsToInsert.length > 0) {
      const { error: insErr } = await supabase.from('manifest_items').insert(rowsToInsert);
      if (insErr) throw insErr;
      productsAdded += rowsToInsert.length;
      anyChangeForManifest = true;
    }

    if (anyChangeForManifest) {
      manifestsUpdated += 1;
    }
  }

  return { manifestsUpdated, productsAdded, skippedInactive };
}

async function runProductKeywordAutoAttach(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  options: { ruleId?: string; includeInactive?: boolean } = {}
) {
  let rulesQuery = supabase
    .from('manifest_product_keyword_rules')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (options.ruleId) {
    rulesQuery = rulesQuery.eq('id', options.ruleId);
  }

  const [
    { data: rules, error: rulesErr },
    { data: allManifests },
    { data: existingItems },
    { data: allTypes },
  ] = await Promise.all([
    rulesQuery,
    supabase.from('manifests').select('*').is('deleted_at', null),
    supabase.from('manifest_items').select('manifest_id, product_id, sort_order'),
    supabase
      .from('manifest_types')
      .select('id, name, default_report_category, default_source_daily_report, hh_calc_mode')
      .eq('is_active', true),
  ]);

  if (rulesErr) throw rulesErr;
  if (!rules || rules.length === 0) {
    return { manifestsRouted: 0, manifestsUpdated: 0, productsAttached: 0, skippedInactive: 0 };
  }

  const typeByLowerName = new Map<string, any>();
  for (const t of allTypes || []) {
    if (t.name) typeByLowerName.set(String(t.name).trim().toLowerCase(), t);
  }

  const existingByManifest = new Map<string, Set<string>>();
  const maxSortByManifest = new Map<string, number>();

  for (const it of existingItems || []) {
    if (!existingByManifest.has(it.manifest_id)) {
      existingByManifest.set(it.manifest_id, new Set());
    }
    existingByManifest.get(it.manifest_id)!.add(it.product_id);
    const curMax = maxSortByManifest.get(it.manifest_id) || 0;
    maxSortByManifest.set(it.manifest_id, Math.max(curMax, Number(it.sort_order) || 0));
  }

  let manifestsRouted = 0;
  let manifestsUpdated = 0;
  let productsAttached = 0;
  let skippedInactive = 0;

  for (const m of allManifests || []) {
    const manifestText = `${m.portal_manifest_name || ''} ${m.title || ''}`.toLowerCase();
    const currentTypeName = String(m.manifest_type || '').trim();
    const currentTypeLower = currentTypeName.toLowerCase();

    const isActiveNow = computeIsActive(
      m.valid_from,
      m.valid_to,
      m.status_override,
      Boolean(m.is_active)
    );

    const attachedSet = existingByManifest.get(m.id) || new Set<string>();
    const toAddProductIds: string[] = [];
    let targetCategoryToAssign: string | null = null;
    let anyKeywordMatched = false;

    for (const rule of rules) {
      const keywords: string[] = Array.isArray(rule.match_keywords) ? rule.match_keywords : [];
      const matched = keywords.some((kw) => {
        const clean = String(kw || '').trim().toLowerCase();
        return clean.length > 0 && manifestText.includes(clean);
      });

      if (!matched) continue;

      const ruleType = String(rule.apply_to_type || '').trim();
      const ruleTypeLower = ruleType.toLowerCase();

      if (ruleType && ruleTypeLower !== 'all') {
        if (currentTypeLower && currentTypeLower !== ruleTypeLower) {
          continue;
        }
        if (!currentTypeLower && !targetCategoryToAssign) {
          targetCategoryToAssign = ruleType;
        }
      }

      anyKeywordMatched = true;

      const prodIds: string[] = Array.isArray(rule.product_ids) ? rule.product_ids : [];
      for (const pid of prodIds) {
        if (pid && !attachedSet.has(pid) && !toAddProductIds.includes(pid)) {
          toAddProductIds.push(pid);
        }
      }
    }

    if (!anyKeywordMatched) continue;

    if (!options.includeInactive && !isActiveNow) {
      if (targetCategoryToAssign || toAddProductIds.length > 0) {
        skippedInactive += 1;
      }
      continue;
    }

    if (targetCategoryToAssign) {
      const matchedTypeRow = typeByLowerName.get(targetCategoryToAssign.toLowerCase());
      const patch: Record<string, any> = {
        manifest_type: matchedTypeRow ? matchedTypeRow.name : targetCategoryToAssign,
      };
      if (
        matchedTypeRow?.default_report_category &&
        (!m.report_category || m.report_category === 'manual_only')
      ) {
        patch.report_category = matchedTypeRow.default_report_category;
      }
      if (matchedTypeRow?.default_source_daily_report && !m.source_daily_report_name) {
        patch.source_daily_report_name = matchedTypeRow.default_source_daily_report;
      }

      const { error: routeErr } = await supabase
        .from('manifests')
        .update(patch)
        .eq('id', m.id);
      if (routeErr) throw routeErr;

      manifestsRouted += 1;
    }

    if (toAddProductIds.length > 0) {
      let nextSort = maxSortByManifest.get(m.id) || attachedSet.size;
      const rowsToInsert = toAddProductIds.map((pid) => {
        nextSort += 1;
        return {
          manifest_id: m.id,
          product_id: pid,
          qty_per_hh: 1,
          report_column_header: null,
          target_qty: 0,
          distributed_qty: 0,
          sort_order: nextSort,
        };
      });

      const { error: insErr } = await supabase.from('manifest_items').insert(rowsToInsert);
      if (insErr) throw insErr;

      manifestsUpdated += 1;
      productsAttached += rowsToInsert.length;
      for (const pid of toAddProductIds) attachedSet.add(pid);
      existingByManifest.set(m.id, attachedSet);
      maxSortByManifest.set(m.id, nextSort);
    }
  }

  return { manifestsRouted, manifestsUpdated, productsAttached, skippedInactive };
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
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can access manifest automation controls.' },
        { status: 403 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const jobIdsParam =
      req.nextUrl.searchParams.get('jobIds') || req.nextUrl.searchParams.get('jobId') || '';
    const jobIds = jobIdsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const [
      { data: sites },
      { data: camps },
      { data: distributionPoints },
      { data: manifestTypes },
      { data: typeDefaultProducts },
      { data: productKeywordRules },
      { data: products },
      { data: catalogReports },
      { data: activeManifests },
      { data: trashedManifests },
      { data: manifestItems },
      { data: workerRows },
      { data: legacyWorker },
      { data: sysSettings },
    ] = await Promise.all([
      supabase
        .from('gdt_sites')
        .select(
          'id, site_name, site_code, sort_order, last_catalog_synced_at, last_synced_report_count, last_synced_manifest_count'
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('gdt_camps')
        .select('id, camp_name, match_keywords, distribution_point_id, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('distribution_points')
        .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifest_types')
        .select(
          'id, name, sort_order, is_active, match_keywords, default_report_category, default_source_daily_report, hh_calc_mode'
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifest_type_default_products')
        .select('*')
        .order('sort_order', { ascending: true }),
      supabase
        .from('manifest_product_keyword_rules')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, status, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('gdt_report_catalog')
        .select('id, site_id, report_name, date_mode, read_mode')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('report_name', { ascending: true }),
      supabase
        .from('manifests')
        .select('*')
        .is('deleted_at', null)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase
        .from('manifests')
        .select('*')
        .not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false }),
      supabase
        .from('manifest_items')
        .select('*')
        .order('sort_order', { ascending: true }),
      supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true }),
      supabase.from('gdt_worker_status').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('gdt_system_settings')
        .select('default_target_worker')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const allManifestIds = [...(activeManifests || []), ...(trashedManifests || [])]
      .map((m: any) => String(m.id || ''))
      .filter(Boolean);
    const usageCounts = await getSubmittedReportCountsByManifest(supabase, allManifestIds);

    const enrichedManifests = (activeManifests || []).map((m: any) => ({
      ...m,
      submitted_report_count: usageCounts[m.id] || 0,
    }));

    const enrichedTrashed = (trashedManifests || []).map((m: any) => ({
      ...m,
      submitted_report_count: usageCounts[m.id] || 0,
    }));

    let jobs: any[] = [];
    if (jobIds.length > 0) {
      const { data: jobsData } = await supabase
        .from('gdt_jobs')
        .select(
          'id, site_id, job_type, status, target_worker_id, claimed_by_worker, logs, error_message, updated_at'
        )
        .in('id', jobIds);
      jobs = jobsData || [];
    }

    const workers = normalizeWorkers(workerRows || []);
    const onlineWorkers = workers.filter((w) => w.status === 'online' || w.status === 'busy');

    let summaryStatus: 'online' | 'busy' | 'offline' = 'offline';
    if (onlineWorkers.some((w) => w.status === 'online')) {
      summaryStatus = 'online';
    } else if (onlineWorkers.some((w) => w.status === 'busy')) {
      summaryStatus = 'busy';
    } else if (
      legacyWorker?.last_heartbeat &&
      Math.abs(Date.now() - new Date(legacyWorker.last_heartbeat).getTime()) < 90000
    ) {
      summaryStatus = legacyWorker.status === 'busy' ? 'busy' : 'online';
    }

    return NextResponse.json(
      {
        today_dhaka: getTodayDhakaIso(),
        sites: sites || [],
        camps: camps || [],
        distribution_points: distributionPoints || [],
        manifest_types: manifestTypes || [],
        type_default_products: typeDefaultProducts || [],
        product_keyword_rules: productKeywordRules || [],
        products: products || [],
        catalog_reports: catalogReports || [],
        manifests: enrichedManifests,
        trashed_manifests: enrichedTrashed,
        manifest_items: manifestItems || [],
        workers,
        default_target_worker: sysSettings?.default_target_worker || 'AUTO',
        worker: {
          status: summaryStatus,
          online_count: onlineWorkers.length,
          busy_count: onlineWorkers.filter((w) => w.status === 'busy').length,
          last_heartbeat: legacyWorker?.last_heartbeat || workers[0]?.last_heartbeat || null,
          worker_name: legacyWorker?.worker_name || workers[0]?.worker_name || 'Office-Laptop',
        },
        job: jobs[0] || null,
        jobs,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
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
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can perform manifest automation actions.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, masterPassword, payload } = body || {};
    const supabase = getGdtAdminSupabase();
    const operatorLabel = auth.userName || auth.userEmail || 'Admin';

    // Verify Common Master Password
    if (action === 'verify_master_password') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Delete access denied.' },
          { status: 403 }
        );
      }
      return NextResponse.json({ ok: true, message: 'Delete access unlocked.' });
    }

    // 1A. Trigger Integrated Smart Sync (Default: 'all' — scans ALL manifests present on GDT portal)
    if (action === 'trigger_smart_sync') {
      const {
        site_id,
        validity_scope,
        beneficiary_report_name,
        target_worker_id,
        show_browser,
        record_video,
      } = payload || {};
      if (!site_id) {
        return NextResponse.json({ error: 'Portal selection is required.' }, { status: 400 });
      }
      const cleanScope = ['new_only', 'new_and_active', 'all'].includes(validity_scope)
        ? validity_scope
        : 'all';
      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);

      const { data: createdJob, error } = await supabase
        .from('gdt_jobs')
        .insert({
          site_id,
          job_type: 'smart_sync',
          status: 'pending',
          target_worker_id: cleanTargetWorker,
          payload: {
            validity_scope: cleanScope,
            beneficiary_report_name: (beneficiary_report_name || '').trim() || undefined,
            show_browser: show_browser ?? true,
            record_video: Boolean(record_video),
          },
          logs: [],
        })
        .select('id, status, target_worker_id')
        .single();

      if (error) throw error;
      return NextResponse.json({
        ok: true,
        job: createdJob,
        job_ids: createdJob?.id ? [createdJob.id] : [],
        message: 'Integrated Smart Sync started (HTML Catalog + Full Portal Validity & Target Update).',
      });
    }

    // 1B. Trigger Whole HTML Catalog Sync Only
    if (action === 'trigger_catalog_sync') {
      const { site_id, target_worker_id, show_browser, record_video } = payload || {};
      if (!site_id) {
        return NextResponse.json({ error: 'Portal selection is required.' }, { status: 400 });
      }
      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);

      const { data: createdJob, error } = await supabase
        .from('gdt_jobs')
        .insert({
          site_id,
          job_type: 'sync_catalog',
          status: 'pending',
          target_worker_id: cleanTargetWorker,
          payload: {
            show_browser: show_browser ?? true,
            record_video: Boolean(record_video),
          },
          logs: [],
        })
        .select('id, status, target_worker_id')
        .single();

      if (error) throw error;
      return NextResponse.json({
        ok: true,
        job: createdJob,
        job_ids: createdJob?.id ? [createdJob.id] : [],
        message: 'Whole HTML Catalog sync started.',
      });
    }

    // 1C. Trigger Playwright Page-1 Validity & Target Sync Only
    if (action === 'trigger_validity_sync') {
      const {
        site_id,
        beneficiary_report_name,
        target_manifests,
        filter_dp_id,
        scan_preset,
        recent_expired_days,
        site_batches,
        target_worker_id,
        show_browser,
        record_video,
      } = payload || {};

      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);

      if (Array.isArray(site_batches) && site_batches.length > 0) {
        const createdIds: string[] = [];
        let totalCount = 0;

        for (const batch of site_batches) {
          if (
            !batch.site_id ||
            !Array.isArray(batch.target_manifests) ||
            batch.target_manifests.length === 0
          ) {
            continue;
          }
          totalCount += batch.target_manifests.length;
          const { data: createdJob, error } = await supabase
            .from('gdt_jobs')
            .insert({
              site_id: batch.site_id,
              job_type: 'sync_manifest_validity',
              status: 'pending',
              target_worker_id: cleanTargetWorker,
              payload: {
                beneficiary_report_name: (batch.beneficiary_report_name || '').trim() || undefined,
                target_manifests: batch.target_manifests,
                show_browser: show_browser ?? true,
                record_video: Boolean(record_video),
              },
              logs: [],
            })
            .select('id')
            .single();

          if (error) throw error;
          if (createdJob?.id) createdIds.push(createdJob.id);
        }

        if (createdIds.length === 0) {
          return NextResponse.json(
            { error: 'No portal-linked manifests were selected to scan.' },
            { status: 400 }
          );
        }

        return NextResponse.json({
          ok: true,
          job_ids: createdIds,
          message: `Targeted scan queued for ${totalCount} selected manifest(s) across ${createdIds.length} portal(s).`,
        });
      }

      if (!site_id) {
        return NextResponse.json({ error: 'Portal selection is required.' }, { status: 400 });
      }

      let resolvedTargets: string[] | undefined =
        Array.isArray(target_manifests) && target_manifests.length > 0
          ? target_manifests
          : undefined;

      if (
        !resolvedTargets &&
        (scan_preset === 'recent_expired' || scan_preset === 'active_and_recent_expired')
      ) {
        const lookbackDays = Math.min(365, Math.max(7, Number(recent_expired_days) || 90));
        const todayIso = getTodayDhakaIso();
        const cutoffIso = shiftIsoDate(todayIso, -lookbackDays);

        let q = supabase
          .from('manifests')
          .select(
            'portal_manifest_name, title, distribution_point_id, valid_from, valid_to, status_override, is_active'
          )
          .eq('portal_site_id', site_id)
          .is('deleted_at', null);

        if (filter_dp_id && filter_dp_id !== 'ALL') {
          q = q.eq('distribution_point_id', filter_dp_id);
        }

        const { data: siteManifests } = await q;
        const matchedNames = new Set<string>();

        for (const m of siteManifests || []) {
          if (m.status_override === 'force_inactive') continue;
          const name = (m.portal_manifest_name || m.title || '').trim();
          if (!name) continue;

          const isActiveNow = computeIsActive(
            m.valid_from,
            m.valid_to,
            m.status_override,
            Boolean(m.is_active),
            todayIso
          );
          const isRecentExpired = Boolean(
            !isActiveNow && m.valid_to && m.valid_to >= cutoffIso && m.valid_to < todayIso
          );

          if (scan_preset === 'recent_expired' && isRecentExpired) {
            matchedNames.add(name);
          } else if (
            scan_preset === 'active_and_recent_expired' &&
            (isActiveNow || isRecentExpired)
          ) {
            matchedNames.add(name);
          }
        }

        if (matchedNames.size === 0) {
          return NextResponse.json(
            {
              error:
                scan_preset === 'recent_expired'
                  ? `No manifests expired within the last ${lookbackDays} days were found for this portal/DP.`
                  : 'No active or recently expired manifests found for this portal/DP.',
            },
            { status: 400 }
          );
        }

        resolvedTargets = Array.from(matchedNames);
      }

      if (!resolvedTargets && filter_dp_id && filter_dp_id !== 'ALL') {
        const [
          { data: dpRow },
          { data: campsData },
          { data: siteReports },
          { data: existingManifests },
        ] = await Promise.all([
          supabase
            .from('distribution_points')
            .select('id, name, code')
            .eq('id', filter_dp_id)
            .maybeSingle(),
          supabase
            .from('gdt_camps')
            .select('id, camp_name, match_keywords, distribution_point_id')
            .eq('is_active', true),
          supabase.from('gdt_report_catalog').select('id').eq('site_id', site_id),
          supabase
            .from('manifests')
            .select('portal_manifest_name, title, distribution_point_id, camp_id')
            .eq('portal_site_id', site_id)
            .is('deleted_at', null),
        ]);

        const dpCamps = (campsData || []).filter((c) => c.distribution_point_id === filter_dp_id);
        const dpCampIds = new Set(dpCamps.map((c) => c.id));

        const siteReportIds = (siteReports || []).map((r) => r.id);
        let catalogManifests: { manifest_name: string; camp_id: string | null }[] = [];
        if (siteReportIds.length > 0) {
          const { data: cmData } = await supabase
            .from('gdt_report_manifests')
            .select('manifest_name, camp_id')
            .in('report_id', siteReportIds);
          catalogManifests = cmData || [];
        }

        const matchedNames = new Set<string>();
        const allCamps = campsData || [];
        const singleDpList = dpRow ? [dpRow] : [];

        for (const m of existingManifests || []) {
          const name = (m.portal_manifest_name || m.title || '').trim();
          if (!name) continue;
          if (m.distribution_point_id === filter_dp_id || (m.camp_id && dpCampIds.has(m.camp_id))) {
            matchedNames.add(name);
            continue;
          }
          const matchedCamp = matchCampUniversal(name, allCamps);
          if (matchedCamp && dpCampIds.has(matchedCamp.id)) {
            matchedNames.add(name);
          } else if (dpRow && matchDpUniversal(name, matchedCamp, singleDpList) === filter_dp_id) {
            matchedNames.add(name);
          }
        }

        for (const cm of catalogManifests) {
          const name = (cm.manifest_name || '').trim();
          if (!name) continue;
          if (cm.camp_id && dpCampIds.has(cm.camp_id)) {
            matchedNames.add(name);
            continue;
          }
          const matchedCamp = matchCampUniversal(name, allCamps);
          if (matchedCamp && dpCampIds.has(matchedCamp.id)) {
            matchedNames.add(name);
          } else if (dpRow && matchDpUniversal(name, matchedCamp, singleDpList) === filter_dp_id) {
            matchedNames.add(name);
          }
        }

        if (matchedNames.size === 0) {
          return NextResponse.json(
            {
              error: `No manifests found matching ${dpRow?.name || 'selected DP'} on this portal. Link camps under Tab 2 or run Smart Sync once.`,
            },
            { status: 400 }
          );
        }

        resolvedTargets = Array.from(matchedNames);
      }

      const { data: createdJob, error } = await supabase
        .from('gdt_jobs')
        .insert({
          site_id,
          job_type: 'sync_manifest_validity',
          status: 'pending',
          target_worker_id: cleanTargetWorker,
          payload: {
            beneficiary_report_name: (beneficiary_report_name || '').trim() || undefined,
            target_manifests: resolvedTargets,
            show_browser: show_browser ?? true,
            record_video: Boolean(record_video),
          },
          logs: [],
        })
        .select('id, status, target_worker_id')
        .single();

      if (error) throw error;
      return NextResponse.json({
        ok: true,
        job: createdJob,
        job_ids: createdJob?.id ? [createdJob.id] : [],
        matched_count: resolvedTargets?.length || null,
      });
    }

    // 2. Save Universal Camp -> DP Routing Rule
    if (action === 'save_camp_routing') {
      const { id, camp_name, distribution_point_id, keywords_text } = payload || {};
      if (!id) {
        return NextResponse.json({ error: 'Camp ID is required.' }, { status: 400 });
      }
      const match_keywords = String(keywords_text || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      const updatePayload: Record<string, any> = {
        distribution_point_id: distribution_point_id || null,
        match_keywords,
      };

      const cleanCampName = String(camp_name || '').trim();
      if (cleanCampName) {
        const { data: dup } = await supabase
          .from('gdt_camps')
          .select('id')
          .ilike('camp_name', cleanCampName)
          .neq('id', id)
          .eq('is_active', true)
          .maybeSingle();
        if (dup) {
          return NextResponse.json(
            { error: `Another active camp named "${cleanCampName}" already exists.` },
            { status: 400 }
          );
        }
        updatePayload.camp_name = cleanCampName;
      }

      const { error } = await supabase.from('gdt_camps').update(updatePayload).eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Universal Camp -> DP routing rule saved.' });
    }

    // 2B. Create New Camp + Routing Keywords + DP Assignment Dynamically
    if (action === 'create_camp_routing') {
      const { camp_name, distribution_point_id, keywords_text } = payload || {};
      const cleanCampName = String(camp_name || '').trim();
      if (!cleanCampName) {
        return NextResponse.json({ error: 'Camp Name is required.' }, { status: 400 });
      }

      const parsedKeywords = String(keywords_text || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const match_keywords = parsedKeywords.length > 0 ? parsedKeywords : [cleanCampName];

      const { data: existing } = await supabase
        .from('gdt_camps')
        .select('id, is_active')
        .ilike('camp_name', cleanCampName)
        .maybeSingle();

      if (existing) {
        if (existing.is_active) {
          return NextResponse.json(
            { error: `Camp "${cleanCampName}" already exists in the routing list.` },
            { status: 400 }
          );
        }
        const { error: reactivateErr } = await supabase
          .from('gdt_camps')
          .update({
            camp_name: cleanCampName,
            distribution_point_id: distribution_point_id || null,
            match_keywords,
            is_active: true,
          })
          .eq('id', existing.id);
        if (reactivateErr) throw reactivateErr;

        return NextResponse.json({
          ok: true,
          camp_id: existing.id,
          message: `Camp "${cleanCampName}" restored and linked successfully.`,
        });
      }

      const { data: maxRow } = await supabase
        .from('gdt_camps')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextSortOrder = (Number(maxRow?.sort_order) || 0) + 1;

      const { data: created, error: insertErr } = await supabase
        .from('gdt_camps')
        .insert({
          camp_name: cleanCampName,
          distribution_point_id: distribution_point_id || null,
          match_keywords,
          is_active: true,
          sort_order: nextSortOrder,
        })
        .select('id')
        .single();

      if (insertErr) throw insertErr;

      return NextResponse.json({
        ok: true,
        camp_id: created?.id || null,
        message: `New camp "${cleanCampName}" added to Universal Routing!`,
      });
    }

    // 2C. Delete Camp Rule (Common Master Password Protected)
    if (action === 'delete_camp') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Delete blocked.' },
          { status: 403 }
        );
      }
      const { id } = payload || {};
      if (!id) {
        return NextResponse.json({ error: 'Camp ID is required.' }, { status: 400 });
      }

      await Promise.all([
        supabase.from('manifests').update({ camp_id: null }).eq('camp_id', id),
        supabase.from('gdt_report_manifests').update({ camp_id: null }).eq('camp_id', id),
      ]);

      const { error: delErr } = await supabase.from('gdt_camps').delete().eq('id', id);
      if (delErr) {
        const { error: softErr } = await supabase
          .from('gdt_camps')
          .update({ is_active: false })
          .eq('id', id);
        if (softErr) throw softErr;
      }

      return NextResponse.json({ ok: true, message: 'Camp removed from routing rules.' });
    }

    // 3. Save or Create Manifest Type Routing Rule + HH Rule + Default Products (+ Auto-Sync Missing Products!)
    if (action === 'save_manifest_type_rule') {
      const {
        id,
        name,
        keywords_text,
        default_report_category,
        default_source_daily_report,
        hh_calc_mode,
        default_products,
        sync_missing_to_manifests,
        include_inactive,
      } = payload || {};

      const cleanName = String(name || '').trim();
      if (!cleanName) {
        return NextResponse.json({ error: 'Manifest Type name is required.' }, { status: 400 });
      }

      const match_keywords = String(keywords_text || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      const cleanCategory = [
        'manual_only',
        'single_product',
        'kit_multiplier',
        'column_mapped',
      ].includes(default_report_category)
        ? default_report_category
        : 'manual_only';

      const cleanHhCalcMode = sanitizeHhCalcMode(hh_calc_mode, false);

      let typeId = id as string | null;
      let cascadedManifests = false;

      if (typeId) {
        const { data: prevType } = await supabase
          .from('manifest_types')
          .select('name')
          .eq('id', typeId)
          .maybeSingle();

        const { error } = await supabase
          .from('manifest_types')
          .update({
            name: cleanName,
            match_keywords,
            default_report_category: cleanCategory,
            default_source_daily_report: (default_source_daily_report || '').trim() || null,
            hh_calc_mode: cleanHhCalcMode,
          })
          .eq('id', typeId);
        if (error) throw error;

        const oldName = String(prevType?.name || '').trim();
        if (oldName && oldName !== cleanName) {
          await Promise.all([
            supabase
              .from('manifests')
              .update({ manifest_type: cleanName })
              .eq('manifest_type', oldName),
            supabase
              .from('manifest_product_keyword_rules')
              .update({ apply_to_type: cleanName })
              .eq('apply_to_type', oldName),
          ]);
          cascadedManifests = true;
        }
      } else {
        const { count } = await supabase
          .from('manifest_types')
          .select('*', { count: 'exact', head: true });
        const { data: created, error } = await supabase
          .from('manifest_types')
          .insert({
            name: cleanName,
            match_keywords,
            default_report_category: cleanCategory,
            default_source_daily_report: (default_source_daily_report || '').trim() || null,
            hh_calc_mode: cleanHhCalcMode,
            is_active: true,
            sort_order: (count || 0) + 1,
          })
          .select('id')
          .single();
        if (error || !created) throw error || new Error('Failed to create manifest type.');
        typeId = created.id;
      }

      if (typeId && Array.isArray(default_products)) {
        await supabase
          .from('manifest_type_default_products')
          .delete()
          .eq('manifest_type_id', typeId);

        const validRows = default_products
          .filter((p: any) => p && p.product_id)
          .map((p: any, idx: number) => ({
            manifest_type_id: typeId,
            product_id: p.product_id,
            qty_per_hh: Number(p.qty_per_hh) > 0 ? Number(p.qty_per_hh) : 1,
            report_column_header: (p.report_column_header || '').trim() || null,
            sort_order: idx + 1,
          }));

        if (validRows.length > 0) {
          const { error: prodErr } = await supabase
            .from('manifest_type_default_products')
            .insert(validRows);
          if (prodErr) throw prodErr;
        }
      }

      let syncSummary = { manifestsUpdated: 0, productsAdded: 0, skippedInactive: 0 };
      if (typeId && sync_missing_to_manifests !== false) {
        syncSummary = await syncMissingTypeDefaultsToManifests(supabase, {
          typeId,
          typeName: cleanName,
          defaultCategory: cleanCategory,
          includeInactive: Boolean(include_inactive),
        });
      }

      const syncPart =
        syncSummary.productsAdded > 0
          ? ` Auto-synced +${syncSummary.productsAdded} missing product(s) across ${syncSummary.manifestsUpdated} manifest(s)!`
          : '';

      return NextResponse.json({
        ok: true,
        manifest_type_id: typeId,
        sync_summary: syncSummary,
        message: `${
          cascadedManifests
            ? 'Manifest Type rule & HH mode saved (existing manifests auto-updated to new type name).'
            : 'Manifest Type routing rule, HH mode & default products saved.'
        }${syncPart}`,
      });
    }

    // 4. Delete Manifest Type (Common Master Password Protected)
    if (action === 'delete_manifest_type') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Delete blocked.' },
          { status: 403 }
        );
      }
      const { id } = payload || {};
      const { error } = await supabase.from('manifest_types').delete().eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Manifest Type deleted.' });
    }

    // 4B. Save or Create Name-Keyword -> Product Auto-Attach Rule
    if (action === 'save_product_keyword_rule') {
      const { id, rule_name, keywords_text, product_ids, apply_to_type, is_active } = payload || {};
      if (!rule_name?.trim()) {
        return NextResponse.json({ error: 'Rule name is required.' }, { status: 400 });
      }
      const match_keywords = String(keywords_text || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const cleanProductIds = Array.from(
        new Set((Array.isArray(product_ids) ? product_ids : []).filter(Boolean))
      );

      if (match_keywords.length === 0) {
        return NextResponse.json(
          { error: 'Enter at least one keyword from the manifest name.' },
          { status: 400 }
        );
      }
      if (cleanProductIds.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one warehouse product to auto-attach.' },
          { status: 400 }
        );
      }

      const cleanApplyType =
        apply_to_type && String(apply_to_type).trim() && String(apply_to_type) !== 'ALL'
          ? String(apply_to_type).trim()
          : null;

      const rowPayload = {
        rule_name: rule_name.trim(),
        match_keywords,
        product_ids: cleanProductIds,
        apply_to_type: cleanApplyType,
        is_active: is_active !== undefined ? Boolean(is_active) : true,
        updated_at: new Date().toISOString(),
      };

      if (id) {
        const { error } = await supabase
          .from('manifest_product_keyword_rules')
          .update(rowPayload)
          .eq('id', id);
        if (error) throw error;
      } else {
        const { count } = await supabase
          .from('manifest_product_keyword_rules')
          .select('*', { count: 'exact', head: true });
        const { error } = await supabase.from('manifest_product_keyword_rules').insert({
          ...rowPayload,
          sort_order: (count || 0) + 1,
        });
        if (error) throw error;
      }

      return NextResponse.json({
        ok: true,
        message: 'Product auto-attach keyword rule saved.',
      });
    }

    // 4C. Delete Name-Keyword Product Rule (Common Master Password Protected)
    if (action === 'delete_product_keyword_rule') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Delete blocked.' },
          { status: 403 }
        );
      }
      const { id } = payload || {};
      const { error } = await supabase
        .from('manifest_product_keyword_rules')
        .delete()
        .eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Product keyword rule deleted.' });
    }

    // 4D. Run Name-Keyword Product Auto-Attach & Category Auto-Route Rules immediately
    if (action === 'apply_product_keyword_rules') {
      const res = await runProductKeywordAutoAttach(supabase, {
        ruleId: payload?.rule_id || undefined,
        includeInactive: Boolean(payload?.include_inactive),
      });

      const parts: string[] = [];
      if (res.manifestsRouted > 0) {
        parts.push(`Routed ${res.manifestsRouted} manifest(s) to category`);
      }
      if (res.productsAttached > 0) {
        parts.push(
          `Attached ${res.productsAttached} product(s) across ${res.manifestsUpdated} manifest(s)`
        );
      }
      if (res.skippedInactive > 0) {
        parts.push(
          `${res.skippedInactive} inactive match(es) skipped (tick "Include Inactive" to include them)`
        );
      }

      const message =
        parts.length > 0
          ? `${parts.join(' • ')}.`
          : 'No new active manifests matched (or all matching manifests already have this category & product).';

      return NextResponse.json({
        ok: true,
        summary: res,
        message,
      });
    }

    // 4E. Drag & Drop Re-Route a Manifest to Another Category (Tab 3 — Additive Product Merge!)
    if (action === 'move_manifest_category') {
      const { manifest_id, target_type_name } = payload || {};
      if (!manifest_id) {
        return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });
      }

      const cleanTargetType =
        target_type_name &&
        String(target_type_name).trim() &&
        String(target_type_name) !== 'UNCATEGORIZED'
          ? String(target_type_name).trim()
          : null;

      const patch: Record<string, any> = {
        manifest_type: cleanTargetType,
      };

      let targetTypeRow: any = null;
      if (cleanTargetType) {
        const { data: tRow } = await supabase
          .from('manifest_types')
          .select('*')
          .ilike('name', cleanTargetType)
          .maybeSingle();
        targetTypeRow = tRow || null;

        if (targetTypeRow) {
          patch.manifest_type = targetTypeRow.name;
          if (targetTypeRow.default_report_category) {
            patch.report_category = targetTypeRow.default_report_category;
          }
          if (targetTypeRow.default_source_daily_report) {
            patch.source_daily_report_name = targetTypeRow.default_source_daily_report;
          }
        }
      }

      const { error: updErr } = await supabase
        .from('manifests')
        .update(patch)
        .eq('id', manifest_id);
      if (updErr) throw updErr;

      let addedDefaults = 0;
      if (targetTypeRow?.id) {
        const [{ data: existingRows }, { data: defProds }] = await Promise.all([
          supabase
            .from('manifest_items')
            .select('id, product_id, sort_order')
            .eq('manifest_id', manifest_id),
          supabase
            .from('manifest_type_default_products')
            .select('*')
            .eq('manifest_type_id', targetTypeRow.id)
            .order('sort_order', { ascending: true }),
        ]);

        const existingProdIds = new Set(
          (existingRows || []).map((r: any) => String(r.product_id))
        );
        const missingDefs = (defProds || []).filter(
          (dp: any) => dp.product_id && !existingProdIds.has(String(dp.product_id))
        );

        if (missingDefs.length > 0) {
          let nextSort = (existingRows || []).length;
          const rowsToInsert = missingDefs.map((dp: any) => {
            nextSort += 1;
            return {
              manifest_id,
              product_id: dp.product_id,
              qty_per_hh: Number(dp.qty_per_hh) > 0 ? Number(dp.qty_per_hh) : 1,
              report_column_header: dp.report_column_header || null,
              target_qty: 0,
              distributed_qty: 0,
              sort_order: Number(dp.sort_order) || nextSort,
            };
          });
          const { error: insErr } = await supabase.from('manifest_items').insert(rowsToInsert);
          if (!insErr) addedDefaults = rowsToInsert.length;
        }
      }

      return NextResponse.json({
        ok: true,
        message: cleanTargetType
          ? `Moved to "${patch.manifest_type}"${
              addedDefaults > 0 ? ` (+${addedDefaults} missing default product(s) added)` : ''
            }.`
          : 'Moved to Uncategorized.',
      });
    }

    // 4F. Quick Add Product to Manifest (Tab 3)
    if (action === 'quick_add_manifest_product') {
      const { manifest_id, product_id } = payload || {};
      if (!manifest_id || !product_id) {
        return NextResponse.json(
          { error: 'Manifest ID and Product ID are required.' },
          { status: 400 }
        );
      }

      const { data: existing } = await supabase
        .from('manifest_items')
        .select('id')
        .eq('manifest_id', manifest_id)
        .eq('product_id', product_id)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({
          ok: true,
          message: 'Product is already linked to this manifest.',
        });
      }

      const { count } = await supabase
        .from('manifest_items')
        .select('id', { count: 'exact', head: true })
        .eq('manifest_id', manifest_id);

      const { error } = await supabase.from('manifest_items').insert({
        manifest_id,
        product_id,
        qty_per_hh: 1,
        report_column_header: null,
        target_qty: 0,
        distributed_qty: 0,
        sort_order: (count || 0) + 1,
      });
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Product added to manifest.' });
    }

    // 4G. Quick Remove Product from Manifest (Tab 3)
    if (action === 'quick_remove_manifest_product') {
      const { item_id } = payload || {};
      if (!item_id) {
        return NextResponse.json({ error: 'Item ID is required.' }, { status: 400 });
      }
      const { error } = await supabase.from('manifest_items').delete().eq('id', item_id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Product removed from manifest.' });
    }

    // 5. Apply Universal Routing Rules across ALL non-deleted manifests & live catalog
    if (action === 'apply_universal_rules') {
      const mode: 'fill_missing' | 'resync_pending' =
        payload?.mode === 'resync_pending' ? 'resync_pending' : 'fill_missing';
      const includeInactive = Boolean(payload?.include_inactive);

      const [
        { data: camps },
        { data: dps },
        { data: types },
        { data: typeDefaults },
        { data: allManifests },
        { data: existingItems },
        { data: catalogManifests },
      ] = await Promise.all([
        supabase
          .from('gdt_camps')
          .select('id, camp_name, match_keywords, distribution_point_id')
          .eq('is_active', true),
        supabase.from('distribution_points').select('id, name, code'),
        supabase
          .from('manifest_types')
          .select(
            'id, name, match_keywords, default_report_category, default_source_daily_report, hh_calc_mode'
          )
          .eq('is_active', true),
        supabase
          .from('manifest_type_default_products')
          .select('*')
          .order('sort_order', { ascending: true }),
        supabase.from('manifests').select('*').is('deleted_at', null),
        supabase
          .from('manifest_items')
          .select('id, manifest_id, product_id, sort_order, report_column_header'),
        supabase.from('gdt_report_manifests').select('id, manifest_name, camp_id'),
      ]);

      const existingItemsByManifest = new Map<string, Map<string, any>>();
      for (const it of existingItems || []) {
        if (!existingItemsByManifest.has(it.manifest_id)) {
          existingItemsByManifest.set(it.manifest_id, new Map());
        }
        existingItemsByManifest.get(it.manifest_id)!.set(String(it.product_id), it);
      }

      const defaultsByTypeId = new Map<string, any[]>();
      for (const dp of typeDefaults || []) {
        const arr = defaultsByTypeId.get(dp.manifest_type_id) || [];
        arr.push(dp);
        defaultsByTypeId.set(dp.manifest_type_id, arr);
      }

      let updatedCampDp = 0;
      let updatedType = 0;
      let populatedProductsManifests = 0;
      let addedDefaultProductRows = 0;
      let updatedCatalogLinks = 0;

      for (const m of allManifests || []) {
        const isActiveNow = computeIsActive(
          m.valid_from,
          m.valid_to,
          m.status_override,
          Boolean(m.is_active)
        );
        if (!includeInactive && !isActiveNow) continue;

        const text = m.portal_manifest_name || m.title || '';
        const matchedCamp = matchCampUniversal(text, camps || []);
        const matchedDpId = matchDpUniversal(text, matchedCamp, dps || []);
        const matchedType = matchManifestTypeUniversal(text, types || []);

        const patch: Record<string, any> = {};
        let campOrDpChanged = false;
        let typeChanged = false;

        const allowMetadataOverwrite = mode === 'resync_pending' && m.review_status !== 'approved';

        if (allowMetadataOverwrite) {
          if (matchedCamp && m.camp_id !== matchedCamp.id) {
            patch.camp_id = matchedCamp.id;
            campOrDpChanged = true;
          }
          if (matchedDpId && m.distribution_point_id !== matchedDpId) {
            patch.distribution_point_id = matchedDpId;
            campOrDpChanged = true;
          }
          if (matchedType) {
            if (m.manifest_type !== matchedType.name) {
              patch.manifest_type = matchedType.name;
              typeChanged = true;
            }
            if (
              matchedType.default_report_category &&
              m.report_category !== matchedType.default_report_category
            ) {
              patch.report_category = matchedType.default_report_category;
            }
            if (
              matchedType.default_source_daily_report &&
              m.source_daily_report_name !== matchedType.default_source_daily_report
            ) {
              patch.source_daily_report_name = matchedType.default_source_daily_report;
            }
          }
        } else {
          if (!m.camp_id && matchedCamp) {
            patch.camp_id = matchedCamp.id;
            campOrDpChanged = true;
          }
          if (!m.distribution_point_id && matchedDpId) {
            patch.distribution_point_id = matchedDpId;
            campOrDpChanged = true;
          }
          if (!m.manifest_type && matchedType) {
            patch.manifest_type = matchedType.name;
            typeChanged = true;
          }
          if (
            matchedType &&
            (!m.report_category || m.report_category === 'manual_only') &&
            matchedType.default_report_category &&
            matchedType.default_report_category !== 'manual_only'
          ) {
            patch.report_category = matchedType.default_report_category;
          }
          if (!m.source_daily_report_name && matchedType?.default_source_daily_report) {
            patch.source_daily_report_name = matchedType.default_source_daily_report;
          }
        }

        if (Object.keys(patch).length > 0) {
          await supabase.from('manifests').update(patch).eq('id', m.id);
          if (campOrDpChanged) updatedCampDp++;
          if (typeChanged) updatedType++;
        }

        const finalTypeName = String(patch.manifest_type || m.manifest_type || '').trim();
        const resolvedTypeRow =
          (types || []).find(
            (t) => finalTypeName && t.name.toLowerCase() === finalTypeName.toLowerCase()
          ) || matchedType;

        if (resolvedTypeRow) {
          const defProds = defaultsByTypeId.get(resolvedTypeRow.id) || [];
          if (defProds.length > 0) {
            const prodMap = existingItemsByManifest.get(m.id) || new Map<string, any>();
            const finalCategory =
              patch.report_category || m.report_category || resolvedTypeRow.default_report_category;

            const rowsToInsert: any[] = [];
            for (let idx = 0; idx < defProds.length; idx++) {
              const dp = defProds[idx];
              if (!dp.product_id) continue;
              const desiredSort = idx + 1;
              const existingItem = prodMap.get(String(dp.product_id));

              if (!existingItem) {
                rowsToInsert.push({
                  manifest_id: m.id,
                  product_id: dp.product_id,
                  qty_per_hh: Number(dp.qty_per_hh) > 0 ? Number(dp.qty_per_hh) : 1,
                  report_column_header: dp.report_column_header || null,
                  target_qty:
                    finalCategory === 'column_mapped'
                      ? 0
                      : Math.round((Number(m.target_total) || 0) * (Number(dp.qty_per_hh) || 1)),
                  distributed_qty: 0,
                  sort_order: desiredSort,
                });
              } else {
                const itemPatch: Record<string, any> = {};
                if (Number(existingItem.sort_order) !== desiredSort) {
                  itemPatch.sort_order = desiredSort;
                }
                if (!existingItem.report_column_header && dp.report_column_header) {
                  itemPatch.report_column_header = dp.report_column_header;
                }
                if (Object.keys(itemPatch).length > 0) {
                  await supabase.from('manifest_items').update(itemPatch).eq('id', existingItem.id);
                }
              }
            }

            if (rowsToInsert.length > 0) {
              const { error: insProdErr } = await supabase
                .from('manifest_items')
                .insert(rowsToInsert);
              if (!insProdErr) {
                populatedProductsManifests++;
                addedDefaultProductRows += rowsToInsert.length;
                for (const r of rowsToInsert) {
                  prodMap.set(String(r.product_id), r);
                }
                existingItemsByManifest.set(m.id, prodMap);
              }
            }
          }
        }
      }

      for (const cm of catalogManifests || []) {
        const matchedCamp = matchCampUniversal(cm.manifest_name || '', camps || []);
        if (!matchedCamp) continue;
        const shouldUpdate =
          mode === 'resync_pending' ? cm.camp_id !== matchedCamp.id : !cm.camp_id;
        if (shouldUpdate) {
          const { error: cmErr } = await supabase
            .from('gdt_report_manifests')
            .update({ camp_id: matchedCamp.id })
            .eq('id', cm.id);
          if (!cmErr) updatedCatalogLinks++;
        }
      }

      const kwProdRes = await runProductKeywordAutoAttach(supabase, { includeInactive });

      return NextResponse.json({
        ok: true,
        summary: {
          updatedCampDp,
          updatedType: updatedType + kwProdRes.manifestsRouted,
          populatedProducts: populatedProductsManifests,
          addedDefaultProductRows,
          updatedCatalogLinks,
          keywordProductsAttached: kwProdRes.productsAttached,
        },
        message: `Universal rules applied! Camp/DP: ${updatedCampDp}, Types: ${
          updatedType + kwProdRes.manifestsRouted
        }, Type Default Products: +${addedDefaultProductRows} (across ${populatedProductsManifests} manifests), Keyword Products: +${
          kwProdRes.productsAttached
        }, Live Catalog: ${updatedCatalogLinks}.`,
      });
    }

    // 6. Save or Create a Master Manifest + HH Rule Override + Warehouse Product Rules
    if (action === 'save_manifest') {
      const {
        id,
        title,
        manifest_code,
        portal_site_id,
        portal_manifest_name,
        camp_id,
        distribution_point_id,
        manifest_type,
        other_type_desc,
        valid_from,
        valid_to,
        status_override,
        review_status,
        report_category,
        source_daily_report_name,
        hh_calc_mode,
        target_total,
        reviewed_by,
        items,
      } = payload || {};

      if (!title?.trim()) {
        return NextResponse.json({ error: 'Manifest title is required.' }, { status: 400 });
      }

      const cleanValidFrom = valid_from ? String(valid_from).trim() : null;
      const cleanValidTo = valid_to ? String(valid_to).trim() : null;
      const cleanOverride = ['auto', 'force_active', 'force_inactive'].includes(status_override)
        ? status_override
        : 'auto';
      const cleanReview = review_status === 'pending_review' ? 'pending_review' : 'approved';
      const cleanCategory = [
        'manual_only',
        'single_product',
        'kit_multiplier',
        'column_mapped',
      ].includes(report_category)
        ? report_category
        : 'manual_only';
      const cleanHhOverride = sanitizeHhCalcMode(hh_calc_mode, true);

      const effectiveActive = computeIsActive(cleanValidFrom, cleanValidTo, cleanOverride, true);
      const nowIso = new Date().toISOString();

      const record: Record<string, any> = {
        title: title.trim(),
        manifest_code: (manifest_code || '').trim() || null,
        portal_site_id: portal_site_id || null,
        portal_manifest_name: (portal_manifest_name || '').trim() || null,
        camp_id: camp_id || null,
        distribution_point_id: distribution_point_id || null,
        manifest_type: (manifest_type || '').trim() || null,
        other_type_desc: (other_type_desc || '').trim() || null,
        valid_from: cleanValidFrom,
        valid_to: cleanValidTo,
        status_override: cleanOverride,
        is_active: effectiveActive,
        status: effectiveActive ? 'active' : 'inactive',
        review_status: cleanReview,
        report_category: cleanCategory,
        source_daily_report_name: (source_daily_report_name || '').trim() || null,
        hh_calc_mode: cleanHhOverride,
      };

      if (target_total !== undefined && target_total !== null && target_total !== '') {
        record.target_total = Math.max(0, parseInt(String(target_total), 10) || 0);
      }

      if (cleanReview === 'approved') {
        record.reviewed_by = (reviewed_by || auth.userName || 'Admin').trim();
        record.reviewed_at = nowIso;
      }

      let manifestId = id as string | null;

      if (manifestId) {
        const { error: updErr } = await supabase
          .from('manifests')
          .update(record)
          .eq('id', manifestId);
        if (updErr) throw updErr;
      } else {
        const { count } = await supabase
          .from('manifests')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null);
        record.sort_order = (count || 0) + 1;
        const { data: inserted, error: insErr } = await supabase
          .from('manifests')
          .insert(record)
          .select('id')
          .single();
        if (insErr || !inserted) throw insErr || new Error('Failed to create manifest.');
        manifestId = inserted.id;
      }

      if (Array.isArray(items) && manifestId) {
        const { data: existingItems } = await supabase
          .from('manifest_items')
          .select('id, distributed_qty')
          .eq('manifest_id', manifestId);

        const existingMap = new Map<string, number>();
        for (const ex of existingItems || []) {
          existingMap.set(ex.id, ex.distributed_qty || 0);
        }

        const validItems = items.filter((it: any) => it && it.product_id);
        const keptIds = new Set<string>(
          validItems
            .map((it: any) => it.id)
            .filter((x: any) => typeof x === 'string' && existingMap.has(x))
        );

        const idsToDelete = Array.from(existingMap.keys()).filter((exId) => !keptIds.has(exId));
        if (idsToDelete.length > 0) {
          await supabase.from('manifest_items').delete().in('id', idsToDelete);
        }

        for (let idx = 0; idx < validItems.length; idx++) {
          const it = validItems[idx];
          const qtyPerHh = Number(it.qty_per_hh);
          const cleanRow = {
            manifest_id: manifestId,
            product_id: it.product_id,
            qty_per_hh: Number.isFinite(qtyPerHh) && qtyPerHh > 0 ? qtyPerHh : 1,
            report_column_header: (it.report_column_header || '').trim() || null,
            target_qty: Math.max(0, parseInt(String(it.target_qty || 0), 10) || 0),
            sort_order: idx + 1,
          };

          if (it.id && existingMap.has(it.id)) {
            const { error: itemUpdErr } = await supabase
              .from('manifest_items')
              .update(cleanRow)
              .eq('id', it.id);
            if (itemUpdErr) throw itemUpdErr;
          } else {
            const { error: itemInsErr } = await supabase.from('manifest_items').insert({
              ...cleanRow,
              distributed_qty: 0,
            });
            if (itemInsErr) throw itemInsErr;
          }
        }
      }

      return NextResponse.json({
        ok: true,
        manifest_id: manifestId,
        message:
          cleanReview === 'approved'
            ? 'Manifest and product rules saved & approved.'
            : 'Manifest saved as pending review.',
      });
    }

    // 7. Quick approve one or multiple manifests
    if (action === 'approve_manifests') {
      const ids: string[] = Array.isArray(payload?.ids) ? payload.ids : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: 'No manifests selected for approval.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('manifests')
        .update({
          review_status: 'approved',
          reviewed_by: (payload?.reviewed_by || auth.userName || 'Admin').trim(),
          reviewed_at: new Date().toISOString(),
        })
        .in('id', ids);
      if (error) throw error;
      return NextResponse.json({
        ok: true,
        message: `${ids.length} manifest(s) approved successfully.`,
      });
    }

    // 8. Quick status override
    if (action === 'update_status_override') {
      const { id, status_override, valid_from, valid_to } = payload || {};
      if (!id || !['auto', 'force_active', 'force_inactive'].includes(status_override)) {
        return NextResponse.json({ error: 'Invalid status override request.' }, { status: 400 });
      }
      const effectiveActive = computeIsActive(
        valid_from || null,
        valid_to || null,
        status_override,
        true
      );
      const { error } = await supabase
        .from('manifests')
        .update({
          status_override,
          is_active: effectiveActive,
          status: effectiveActive ? 'active' : 'inactive',
        })
        .eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Manifest status updated.' });
    }

    // 9A. Soft Delete Manifest -> Move to Recycle Bin (Common Master Password Protected)
    if (action === 'delete_manifest') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Delete blocked.' },
          { status: 403 }
        );
      }
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });
      }

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, title')
        .eq('id', id)
        .maybeSingle();

      if (!existing) {
        return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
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
          status: 'inactive',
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
            ? `"${existing.title}" moved to Recycle Bin safely. All ${reportCount} submitted report line(s) remain 100% intact.`
            : `"${existing.title}" moved to Recycle Bin. Restore anytime or permanently delete from Recycle Bin.`,
      });
    }

    // 9B. Restore Manifest from Recycle Bin (1-Click Recovery)
    if (action === 'restore_manifest') {
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });
      }

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, title, valid_from, valid_to')
        .eq('id', id)
        .maybeSingle();

      if (!existing) {
        return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      }

      const effectiveActive = computeIsActive(
        existing.valid_from || null,
        existing.valid_to || null,
        'auto',
        true
      );

      const { error: resErr } = await supabase
        .from('manifests')
        .update({
          deleted_at: null,
          deleted_by: null,
          status_override: 'auto',
          is_active: effectiveActive,
          status: effectiveActive ? 'active' : 'inactive',
        })
        .eq('id', id);

      if (resErr) throw resErr;

      return NextResponse.json({
        ok: true,
        message: `Manifest "${existing.title}" restored from Recycle Bin!`,
      });
    }

    // 9C. Permanent Delete Manifest from Recycle Bin (Master Password + Usage Guard)
    if (action === 'permanent_delete_manifest') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid Common Master Password. Permanent delete blocked.' },
          { status: 403 }
        );
      }
      const id = String(payload?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'Manifest ID is required.' }, { status: 400 });
      }

      const { data: existing } = await supabase
        .from('manifests')
        .select('id, title')
        .eq('id', id)
        .maybeSingle();

      if (!existing) {
        return NextResponse.json({ error: 'Manifest not found.' }, { status: 404 });
      }

      const { count: submittedLines, error: cntErr } = await supabase
        .from('distribution_items')
        .select('id', { count: 'exact', head: true })
        .eq('manifest_id', id);

      if (cntErr) throw cntErr;

      if ((submittedLines || 0) > 0) {
        return NextResponse.json(
          {
            error: `Permanent delete blocked! "${existing.title}" has ${submittedLines} submitted distribution report line(s). Keep it in Recycle Bin or Restore it so historical reports and stock totals stay 100% accurate.`,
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

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}