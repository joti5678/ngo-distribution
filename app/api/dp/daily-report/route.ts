import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase, verifyMasterPassword } from '@/lib/gdtServer';

function getTodayDhakaIso(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getNowDhakaDisplay(): string {
  try {
    return (
      new Date().toLocaleString('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }) + ' GMT+6'
    );
  } catch {
    return new Date().toISOString();
  }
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

function computeEffectiveActive(
  m: {
    valid_from: string | null;
    valid_to: string | null;
    status_override: string | null;
    is_active: boolean | null;
  },
  todayDhaka: string
): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  if (m.valid_from && m.valid_to) return todayDhaka >= m.valid_from && todayDhaka <= m.valid_to;
  if (m.valid_to) return todayDhaka <= m.valid_to;
  if (m.valid_from) return todayDhaka >= m.valid_from;
  return Boolean(m.is_active);
}

function parseOptionalInt(val: any): number | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s) return null;
  const num = parseInt(s, 10);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

async function upsertSingleDistributionGroup(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  params: {
    distribution_id?: string | null;
    distribution_point_id: string;
    warehouse_id?: string | null;
    distribution_date: string;
    distribution_type: string;
    remarks?: string;
    operator_name?: string;
    operator_email?: string;
    adjust_inventory?: boolean;
    items: any[];
  }
): Promise<{ distribution_id: string; item_count: number; updated: boolean; edit_count: number }> {
  const {
    distribution_id,
    distribution_point_id,
    warehouse_id,
    distribution_date,
    distribution_type,
    remarks,
    operator_name,
    operator_email,
    adjust_inventory,
    items,
  } = params;

  const validItems = (Array.isArray(items) ? items : [])
    .map((it: any) => ({
      manifest_id: it.manifest_id || null,
      product_id: it.product_id,
      quantity: Math.max(0, parseInt(String(it.quantity || 0), 10) || 0),
      total_hh: Math.max(0, parseInt(String(it.total_hh || 0), 10) || 0),
      manifest_total_hh: parseOptionalInt(it.manifest_total_hh),
    }))
    .filter((it: any) => it.product_id && (it.quantity > 0 || it.total_hh > 0));

  if (validItems.length === 0) {
    throw new Error(
      `No product with quantity or HH greater than 0 for ${distribution_type}.`
    );
  }

  const nowIso = new Date().toISOString();
  const nowGmt6 = getNowDhakaDisplay();
  const cleanName = (operator_name || 'Operator').trim();
  const cleanEmail = (operator_email || '').trim() || null;

  let existingDist: any = null;
  if (distribution_id) {
    const { data } = await supabase
      .from('distributions')
      .select('*')
      .eq('id', distribution_id)
      .maybeSingle();
    existingDist = data;
  } else {
    const { data } = await supabase
      .from('distributions')
      .select('*')
      .eq('distribution_point_id', distribution_point_id)
      .eq('distribution_date', distribution_date)
      .eq('distribution_type', distribution_type)
      .maybeSingle();
    existingDist = data;
  }

  const prevProductTotals = new Map<string, number>();
  if (existingDist?.id) {
    const { data: oldItems } = await supabase
      .from('distribution_items')
      .select('product_id, quantity')
      .eq('distribution_id', existingDist.id);
    for (const oi of oldItems || []) {
      prevProductTotals.set(
        oi.product_id,
        (prevProductTotals.get(oi.product_id) || 0) + (oi.quantity || 0)
      );
    }
  }

  let savedDistId: string;
  let editCount = 0;

  if (existingDist?.id) {
    editCount = (existingDist.edit_count || 0) + 1;
    const { error: updErr } = await supabase
      .from('distributions')
      .update({
        warehouse_id: warehouse_id || existingDist.warehouse_id || null,
        remarks: (remarks || '').trim() || null,
        updated_by_name: cleanName,
        updated_by_email: cleanEmail,
        last_edited_at_gmt6: nowGmt6,
        edit_count: editCount,
        updated_at: nowIso,
      })
      .eq('id', existingDist.id);
    if (updErr) throw updErr;

    savedDistId = existingDist.id;

    const { error: delItemsErr } = await supabase
      .from('distribution_items')
      .delete()
      .eq('distribution_id', savedDistId);
    if (delItemsErr) throw delItemsErr;
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from('distributions')
      .insert({
        distribution_point_id,
        warehouse_id: warehouse_id || null,
        distribution_date,
        distribution_type,
        remarks: (remarks || '').trim() || null,
        created_by_name: cleanName,
        created_by_email: cleanEmail,
        updated_by_name: cleanName,
        updated_by_email: cleanEmail,
        submitted_at_gmt6: nowGmt6,
        last_edited_at_gmt6: nowGmt6,
        edit_count: 0,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('id')
      .single();

    if (insErr || !inserted) throw insErr || new Error('Failed to save distribution header.');
    savedDistId = inserted.id;
  }

  const rowsToInsert = validItems.map((it: any) => ({
    distribution_id: savedDistId,
    manifest_id: it.manifest_id,
    product_id: it.product_id,
    quantity: it.quantity,
    total_hh: it.total_hh, // Individual item HH (used by Daily Report)
    manifest_total_hh: it.manifest_total_hh, // Optional manifest-level Total HH (null if left blank)
  }));

  const { error: insItemsErr } = await supabase
    .from('distribution_items')
    .insert(rowsToInsert);
  if (insItemsErr) throw insItemsErr;

  const targetWarehouseId = warehouse_id || existingDist?.warehouse_id || null;
  if (adjust_inventory && targetWarehouseId) {
    const newProductTotals = new Map<string, number>();
    for (const it of validItems) {
      newProductTotals.set(
        it.product_id,
        (newProductTotals.get(it.product_id) || 0) + it.quantity
      );
    }

    const affectedProductIds = Array.from(
      new Set([...prevProductTotals.keys(), ...newProductTotals.keys()])
    );

    for (const prodId of affectedProductIds) {
      const oldQty = prevProductTotals.get(prodId) || 0;
      const newQty = newProductTotals.get(prodId) || 0;
      const delta = newQty - oldQty;
      if (delta === 0) continue;

      const { data: invRow } = await supabase
        .from('inventory')
        .select('id, quantity')
        .eq('warehouse_id', targetWarehouseId)
        .eq('product_id', prodId)
        .maybeSingle();

      if (invRow) {
        await supabase
          .from('inventory')
          .update({
            quantity: (invRow.quantity || 0) - delta,
            last_updated: nowIso,
          })
          .eq('id', invRow.id);
      } else {
        await supabase.from('inventory').insert({
          warehouse_id: targetWarehouseId,
          product_id: prodId,
          quantity: -delta,
          last_updated: nowIso,
        });
      }
    }
  }

  return {
    distribution_id: savedDistId,
    item_count: validItems.length,
    updated: Boolean(existingDist?.id),
    edit_count: editCount,
  };
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getGdtAdminSupabase();
    const todayDhaka = getTodayDhakaIso();
    const targetDate = req.nextUrl.searchParams.get('date') || todayDhaka;
    const jobIdsParam = req.nextUrl.searchParams.get('jobIds') || '';
    const jobIds = jobIdsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const [
      { data: sites },
      { data: dps },
      { data: products },
      { data: manifests },
      { data: manifestItems },
      { data: inventoryRows },
      { data: distributions },
      { data: liveResults },
      { data: workerRows },
      { data: legacyWorker },
      { data: sysSettings },
    ] = await Promise.all([
      supabase
        .from('gdt_sites')
        .select('id, site_name, site_code, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('distribution_points')
        .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, status, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifests')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase
        .from('manifest_items')
        .select('*')
        .order('sort_order', { ascending: true }),
      supabase
        .from('inventory')
        .select('id, warehouse_id, product_id, quantity, last_updated'),
      supabase
        .from('distributions')
        .select('*')
        .eq('distribution_date', targetDate)
        .order('created_at', { ascending: false }),
      supabase
        .from('gdt_live_results')
        .select('*')
        .eq('begin_date', targetDate)
        .order('created_at', { ascending: false })
        .limit(250),
      supabase.from('gdt_workers').select('*').order('worker_name', { ascending: true }),
      supabase.from('gdt_worker_status').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('gdt_system_settings')
        .select('default_target_worker')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const distIds = (distributions || []).map((d) => d.id);
    let distItems: any[] = [];
    if (distIds.length > 0) {
      const { data: itemsData } = await supabase
        .from('distribution_items')
        .select('*')
        .in('distribution_id', distIds);
      distItems = itemsData || [];
    }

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

    const enrichedManifests = (manifests || []).map((m) => ({
      ...m,
      effective_active: computeEffectiveActive(m, targetDate),
    }));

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
        today_dhaka: todayDhaka,
        target_date: targetDate,
        sites: sites || [],
        distribution_points: dps || [],
        products: products || [],
        manifests: enrichedManifests,
        manifest_items: manifestItems || [],
        inventory: inventoryRows || [],
        distributions: distributions || [],
        distribution_items: distItems,
        live_results: liveResults || [],
        workers,
        default_target_worker: sysSettings?.default_target_worker || 'AUTO',
        worker: {
          status: summaryStatus,
          online_count: onlineWorkers.length,
          busy_count: onlineWorkers.filter((w) => w.status === 'busy').length,
          last_heartbeat: legacyWorker?.last_heartbeat || workers[0]?.last_heartbeat || null,
          worker_name: legacyWorker?.worker_name || workers[0]?.worker_name || 'Office-Laptop',
        },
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
    const body = await req.json();
    const { action, masterPassword, payload } = body;
    const supabase = getGdtAdminSupabase();

    if (action === 'verify_master_password') {
      const valid = await verifyMasterPassword(masterPassword);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid master password. Delete access denied.' },
          { status: 401 }
        );
      }
      return NextResponse.json({ ok: true, message: 'Delete access unlocked.' });
    }

    // 1. Trigger Auto-Fetch Jobs (Always runs LPG portal(s) FIRST, then NFI portal(s) SECOND)
    if (action === 'trigger_auto_fetch') {
      const { date, site_batches, download_pdf, show_browser, target_worker_id } = payload || {};
      if (!date || !Array.isArray(site_batches) || site_batches.length === 0) {
        return NextResponse.json(
          { error: 'No portal-linked manifests available to auto-fetch.' },
          { status: 400 }
        );
      }

      const { data: siteRows } = await supabase
        .from('gdt_sites')
        .select('id, site_name, site_code');
      const siteInfoMap = new Map<string, string>();
      for (const s of siteRows || []) {
        siteInfoMap.set(s.id, `${s.site_name || ''} ${s.site_code || ''}`.toLowerCase());
      }

      const getSitePriority = (siteId: string): number => {
        const label = siteInfoMap.get(siteId) || '';
        if (label.includes('lpg')) return 0; // LPG runs first
        if (label.includes('nfi')) return 1; // NFI runs right after LPG
        return 2;
      };

      const sortedBatches = [...site_batches].sort(
        (a, b) => getSitePriority(a.site_id) - getSitePriority(b.site_id)
      );

      const cleanTargetWorker = sanitizeTargetWorkerId(target_worker_id);
      const createdJobIds: string[] = [];
      const baseTimeMs = Date.now();

      for (let i = 0; i < sortedBatches.length; i++) {
        const batch = sortedBatches[i];
        if (!batch.site_id || !Array.isArray(batch.items) || batch.items.length === 0) continue;

        // Deduplicate items by report_name + manifest_name within same portal batch
        const seen = new Set<string>();
        const uniqueItems = batch.items.filter((it: any) => {
          const k = `${String(it.report_name || '').trim().toLowerCase()}||${String(
            it.manifest_name || ''
          )
            .trim()
            .toLowerCase()}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });

        if (uniqueItems.length === 0) continue;

        // Explicit staggered created_at ensures worker claims LPG first, then NFI
        const orderedTimestamp = new Date(baseTimeMs + i * 1000).toISOString();

        const { data: createdJob, error } = await supabase
          .from('gdt_jobs')
          .insert({
            site_id: batch.site_id,
            job_type: 'fetch_reports',
            status: 'pending',
            target_worker_id: cleanTargetWorker,
            created_at: orderedTimestamp,
            updated_at: orderedTimestamp,
            payload: {
              items: uniqueItems,
              begin_date: date,
              end_date: date,
              download_pdf: Boolean(download_pdf),
              show_browser: show_browser ?? true,
              record_video: false,
            },
            logs: [],
          })
          .select('id')
          .single();

        if (error) throw error;
        if (createdJob?.id) createdJobIds.push(createdJob.id);
      }

      if (createdJobIds.length === 0) {
        return NextResponse.json(
          { error: 'No valid fetch items could be queued.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        job_ids: createdJobIds,
        message: `Auto-fetch queued (${createdJobIds.length} portal job(s): LPG first, then NFI).`,
      });
    }

    // 2A. Save Batch of Distribution Reports (Supports Unified LPG + NFI & All DPs at once)
    if (action === 'save_distribution_batch') {
      const {
        distribution_date,
        remarks,
        operator_name,
        operator_email,
        adjust_inventory,
        groups,
      } = payload || {};

      if (!distribution_date || !Array.isArray(groups) || groups.length === 0) {
        return NextResponse.json(
          { error: 'Date and at least one DP/Stream group with items are required.' },
          { status: 400 }
        );
      }

      let savedCount = 0;
      let totalItems = 0;

      for (const grp of groups) {
        if (!grp.distribution_point_id || !grp.distribution_type) continue;
        const result = await upsertSingleDistributionGroup(supabase, {
          distribution_id: grp.distribution_id || null,
          distribution_point_id: grp.distribution_point_id,
          warehouse_id: grp.warehouse_id || null,
          distribution_date,
          distribution_type: grp.distribution_type,
          remarks,
          operator_name,
          operator_email,
          adjust_inventory,
          items: grp.items || [],
        });
        savedCount++;
        totalItems += result.item_count;
      }

      if (savedCount === 0) {
        return NextResponse.json(
          { error: 'Enter at least one product with quantity or HH greater than 0 before saving.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        saved_groups: savedCount,
        total_items: totalItems,
        message: `Saved ${savedCount} distribution report(s) (${totalItems} product line(s)) for ${distribution_date}.`,
      });
    }

    // 2B. Single Distribution Save (Backward Compatible)
    if (action === 'save_distribution') {
      const {
        distribution_id,
        distribution_point_id,
        warehouse_id,
        distribution_date,
        distribution_type,
        remarks,
        operator_name,
        operator_email,
        adjust_inventory,
        items,
      } = payload || {};

      if (!distribution_point_id || !distribution_date || !distribution_type) {
        return NextResponse.json(
          { error: 'Distribution Point, Date, and Stream Type are required.' },
          { status: 400 }
        );
      }

      const result = await upsertSingleDistributionGroup(supabase, {
        distribution_id,
        distribution_point_id,
        warehouse_id,
        distribution_date,
        distribution_type,
        remarks,
        operator_name,
        operator_email,
        adjust_inventory,
        items,
      });

      return NextResponse.json({
        ok: true,
        distribution_id: result.distribution_id,
        message: result.updated
          ? `Distribution report updated (${result.item_count} item(s), Edit #${result.edit_count}).`
          : `Distribution report saved successfully (${result.item_count} item(s)).`,
      });
    }

    // 3. Master-Password Protected Delete of a Saved Distribution Report
    if (action === 'delete_distribution') {
      const valid = await verifyMasterPassword(masterPassword);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid master password. Delete blocked.' },
          { status: 401 }
        );
      }

      const { distribution_id, restore_inventory } = payload || {};
      if (!distribution_id) {
        return NextResponse.json({ error: 'Distribution ID is required.' }, { status: 400 });
      }

      const { data: dist } = await supabase
        .from('distributions')
        .select('*')
        .eq('id', distribution_id)
        .maybeSingle();

      if (dist && restore_inventory && dist.warehouse_id) {
        const { data: oldItems } = await supabase
          .from('distribution_items')
          .select('product_id, quantity')
          .eq('distribution_id', distribution_id);

        const nowIso = new Date().toISOString();
        for (const oi of oldItems || []) {
          if (!oi.product_id || !oi.quantity) continue;
          const { data: invRow } = await supabase
            .from('inventory')
            .select('id, quantity')
            .eq('warehouse_id', dist.warehouse_id)
            .eq('product_id', oi.product_id)
            .maybeSingle();
          if (invRow) {
            await supabase
              .from('inventory')
              .update({
                quantity: (invRow.quantity || 0) + oi.quantity,
                last_updated: nowIso,
              })
              .eq('id', invRow.id);
          }
        }
      }

      await supabase.from('distribution_items').delete().eq('distribution_id', distribution_id);
      const { error } = await supabase.from('distributions').delete().eq('id', distribution_id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Distribution report deleted permanently.' });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}