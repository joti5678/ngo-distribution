import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

const SETTINGS_KEY = 'warehouse_stock_report_settings';

function getTodayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function gmt6EndOfDayIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999+06:00`).toISOString();
}

function toGmt6DateKey(iso?: string | null): string {
  if (!iso) return '';
  const str = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dt = new Date(str);
  if (isNaN(dt.getTime())) {
    const m = str.match(/^\d{4}-\d{2}-\d{2}/);
    return m ? m[0] : str.slice(0, 10);
  }
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function normalizeWhCode(code: any): string {
  return String(code || '').trim().toLowerCase();
}

function normalizeProductKey(code: any): string {
  const cleaned = String(code || '').trim().toLowerCase();
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned)) {
    return cleaned.replace(/^0+/, '') || '0';
  }
  return cleaned;
}

async function readGlobalSettings(
  supabase: ReturnType<typeof getGdtAdminSupabase>
): Promise<Record<string, any> | null> {
  // Try app_settings (key/value) first, then fallback safely without failing GET
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', SETTINGS_KEY)
      .maybeSingle();
    if (!error && data?.value && typeof data.value === 'object') {
      return data.value as Record<string, any>;
    }
  } catch {
    // ignore
  }

  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('setting_value')
      .eq('setting_key', SETTINGS_KEY)
      .maybeSingle();
    if (!error && data?.setting_value && typeof data.setting_value === 'object') {
      return data.setting_value as Record<string, any>;
    }
  } catch {
    // ignore
  }

  try {
    const { data, error } = await supabase
      .from('report_configs')
      .select('config')
      .eq('config_key', SETTINGS_KEY)
      .maybeSingle();
    if (!error && data?.config && typeof data.config === 'object') {
      return data.config as Record<string, any>;
    }
  } catch {
    // ignore
  }

  return null;
}

async function writeGlobalSettings(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  value: Record<string, any>
): Promise<{ ok: boolean; error?: string }> {
  const nowIso = new Date().toISOString();

  const attempt1 = await supabase
    .from('app_settings')
    .upsert({ key: SETTINGS_KEY, value, updated_at: nowIso }, { onConflict: 'key' });
  if (!attempt1.error) return { ok: true };

  const attempt2 = await supabase
    .from('app_settings')
    .upsert(
      { setting_key: SETTINGS_KEY, setting_value: value, updated_at: nowIso },
      { onConflict: 'setting_key' }
    );
  if (!attempt2.error) return { ok: true };

  const attempt3 = await supabase
    .from('report_configs')
    .upsert(
      { config_key: SETTINGS_KEY, config: value, updated_at: nowIso },
      { onConflict: 'config_key' }
    );
  if (!attempt3.error) return { ok: true };

  return {
    ok: false,
    error: attempt1.error?.message || 'Unable to persist global settings in database.',
  };
}

async function fetchAllTxnsUpToDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  whIds: string[],
  targetDate: string
) {
  if (whIds.length === 0 || !targetDate) return [];
  const allRows: any[] = [];
  const batchSize = 1000;
  const endIso = gmt6EndOfDayIso(targetDate);
  let offset = 0;

  while (offset < 80000) {
    const { data, error } = await supabase
      .from('inventory_transactions')
      .select('warehouse_id, product_id, transaction_type, quantity, created_at')
      .in('warehouse_id', whIds)
      .lte('created_at', endIso)
      .order('created_at', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return allRows;
}

async function fetchAllCuboidForDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  targetDate: string,
  donorCodes: string[]
) {
  if (!targetDate || donorCodes.length === 0) return [];
  const allRows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 40000) {
    const { data, error } = await supabase
      .from('donor_warehouse_stock')
      .select('warehouse_code, warehouse_name, product_code, product_name, quantity, stock_date')
      .eq('stock_date', targetDate)
      .in('warehouse_code', donorCodes)
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return allRows;
}

async function loadAuthorizedWarehousesAndMappings(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: { isSuperAdmin: boolean; assignedWhIds: string[] }
) {
  const [whRes, mapRes] = await Promise.all([
    supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
    supabase.from('warehouse_mappings').select('system_wh_id, donor_wh_code, donor_wh_name'),
  ]);

  if (whRes.error) throw whRes.error;

  const assignedSet = new Set((auth.assignedWhIds || []).map(String));
  const rawWhs = auth.isSuperAdmin
    ? whRes.data || []
    : (whRes.data || []).filter((w: any) => assignedSet.has(String(w.id)));

  const mapRows = mapRes.data || [];
  const warehouses = rawWhs.map((w: any) => {
    const whId = String(w.id);
    const whCode = String(w.code || '').trim();
    const donorSet = new Set<string>();

    mapRows.forEach((m: any) => {
      if (String(m.system_wh_id || '') === whId && m.donor_wh_code) {
        donorSet.add(String(m.donor_wh_code).trim());
      }
    });
    if (donorSet.size === 0 && whCode) {
      donorSet.add(whCode);
    }

    return {
      id: whId,
      name: String(w.name || whCode || 'Warehouse').trim(),
      code: whCode || Array.from(donorSet)[0] || 'N/A',
      donor_codes: Array.from(donorSet),
    };
  });

  return warehouses;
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

    const [warehouses, prodRes, recentCuboidRes, savedSettings] = await Promise.all([
      loadAuthorizedWarehousesAndMappings(supabase, auth),
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, status')
        .order('name', { ascending: true }),
      supabase
        .from('donor_warehouse_stock')
        .select('stock_date')
        .order('stock_date', { ascending: false })
        .limit(600),
      readGlobalSettings(supabase),
    ]);

    if (prodRes.error) throw prodRes.error;

    const products = (prodRes.data || [])
      .filter((p: any) => !p.status || String(p.status).trim().toLowerCase() === 'active')
      .map((p: any) => ({
        id: String(p.id),
        name: String(p.name || 'Unnamed Product').trim(),
        code: String(p.code || '').trim(),
        unit_type: String(p.unit_type || 'pcs').trim(),
        product_type: String(p.product_type || 'NFI').trim(),
      }));

    const dateSet = new Set<string>();
    (recentCuboidRes.data || []).forEach((r: any) => {
      const d = String(r.stock_date || '').split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
    });
    const recentCuboidDates = Array.from(dateSet)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 7);

    const allowedWhIdSet = new Set(warehouses.map((w) => w.id));
    const activeProdIdSet = new Set(products.map((p) => p.id));

    const savedWhIds = Array.isArray(savedSettings?.selected_wh_ids)
      ? savedSettings!.selected_wh_ids.map(String).filter((id: string) => allowedWhIdSet.has(id))
      : [];
    const savedProdIds = Array.isArray(savedSettings?.selected_product_ids)
      ? savedSettings!.selected_product_ids
          .map(String)
          .filter((id: string) => activeProdIdSet.has(id))
      : [];

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        warehouses,
        products,
        recent_cuboid_dates: recentCuboidDates,
        selected_wh_ids: savedWhIds.length > 0 ? savedWhIds : warehouses.map((w) => w.id),
        selected_product_ids: savedProdIds.length > 0 ? savedProdIds : products.map((p) => p.id),
        show_cuboid_compare:
          typeof savedSettings?.show_cuboid_compare === 'boolean'
            ? savedSettings.show_cuboid_compare
            : true,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load warehouse stock setup.' },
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
    const body = await req.json();
    const { action, payload } = body || {};

    if (action === 'save_settings') {
      const nextSettings = {
        selected_wh_ids: Array.isArray(payload?.selected_wh_ids)
          ? payload.selected_wh_ids.map(String)
          : [],
        selected_product_ids: Array.isArray(payload?.selected_product_ids)
          ? payload.selected_product_ids.map(String)
          : [],
        show_cuboid_compare:
          typeof payload?.show_cuboid_compare === 'boolean' ? payload.show_cuboid_compare : true,
      };

      const saved = await writeGlobalSettings(supabase, nextSettings);
      if (!saved.ok) {
        return NextResponse.json(
          { error: saved.error || 'Could not save global settings.' },
          { status: 500 }
        );
      }

      return NextResponse.json(
        { ok: true, message: 'Global warehouse stock report settings saved for all users!' },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (action === 'generate') {
      const targetDate = String(payload?.target_date || getTodayGmt6())
        .split('T')[0]
        .trim();
      const requestedWhIds: string[] = Array.isArray(payload?.selected_wh_ids)
        ? payload.selected_wh_ids.map(String)
        : [];
      const requestedProdIds: string[] = Array.isArray(payload?.selected_product_ids)
        ? payload.selected_product_ids.map(String)
        : [];

      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return NextResponse.json({ error: 'Invalid target date.' }, { status: 400 });
      }
      if (requestedWhIds.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one warehouse.' },
          { status: 400 }
        );
      }
      if (requestedProdIds.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one product.' },
          { status: 400 }
        );
      }

      const [allAllowedWhs, prodRes] = await Promise.all([
        loadAuthorizedWarehousesAndMappings(supabase, auth),
        supabase
          .from('products')
          .select('id, name, code, unit_type, product_type, status')
          .in('id', requestedProdIds)
          .order('name', { ascending: true }),
      ]);

      if (prodRes.error) throw prodRes.error;

      const requestedWhSet = new Set(requestedWhIds);
      const reportWhs = allAllowedWhs.filter((w) => requestedWhSet.has(w.id));
      if (reportWhs.length === 0) {
        return NextResponse.json(
          { error: 'No authorized warehouses matched your selection.' },
          { status: 403 }
        );
      }

      const reportProds = (prodRes.data || []).map((p: any) => ({
        id: String(p.id),
        name: String(p.name || 'Unnamed Product').trim(),
        code: String(p.code || '').trim(),
        unit_type: String(p.unit_type || 'pcs').trim(),
        product_type: String(p.product_type || 'NFI').trim(),
      }));

      const whIdsToQuery = reportWhs.map((w) => w.id);
      const allDonorCodesSet = new Set<string>();
      const donorCodeToWhIds = new Map<string, string[]>();

      reportWhs.forEach((w) => {
        w.donor_codes.forEach((dc) => {
          allDonorCodesSet.add(dc);
          const norm = normalizeWhCode(dc);
          const list = donorCodeToWhIds.get(norm) || [];
          if (!list.includes(w.id)) list.push(w.id);
          donorCodeToWhIds.set(norm, list);
        });
      });

      const allDonorCodes = Array.from(allDonorCodesSet);
      const [txnRows, cuboidRows] = await Promise.all([
        fetchAllTxnsUpToDate(supabase, whIdsToQuery, targetDate),
        fetchAllCuboidForDate(supabase, targetDate, allDonorCodes),
      ]);

      const cuboidHasData = cuboidRows.length > 0;

      // Aggregate Our Warehouse closing stock up to targetDate (GMT+6)
      const ourStockMap = new Map<string, number>();
      const selectedProdIdSet = new Set(reportProds.map((p) => p.id));

      for (const t of txnRows) {
        const pid = String(t.product_id || '');
        if (!selectedProdIdSet.has(pid)) continue;
        if (toGmt6DateKey(t.created_at) > targetDate) continue;

        const key = `${String(t.warehouse_id)}::${pid}`;
        const qty = Number(t.quantity) || 0;
        const prev = ourStockMap.get(key) || 0;

        if (t.transaction_type === 'IN' || t.transaction_type === 'RECEIVE') {
          ourStockMap.set(key, prev + qty);
        } else if (t.transaction_type === 'OUT' || t.transaction_type === 'DAMAGE') {
          ourStockMap.set(key, prev - qty);
        }
      }

      // Aggregate CUBOID stock by (whId, normalizedProductCode)
      const cuboidMap = new Map<string, number>();
      const cuboidPresence = new Set<string>();

      for (const c of cuboidRows) {
        const normWh = normalizeWhCode(c.warehouse_code);
        const matchedWhIds = donorCodeToWhIds.get(normWh) || [];
        const pKey = normalizeProductKey(c.product_code);
        if (!pKey || matchedWhIds.length === 0) continue;

        const qty = Number(c.quantity) || 0;
        for (const whId of matchedWhIds) {
          const key = `${whId}::${pKey}`;
          cuboidPresence.add(key);
          cuboidMap.set(key, (cuboidMap.get(key) || 0) + qty);
        }
      }

      const reportData: any[] = [];
      const mismatches: any[] = [];
      const whMismatchCounts: Record<string, number> = {};
      reportWhs.forEach((w) => {
        whMismatchCounts[w.id] = 0;
      });

      reportProds.forEach((prod, idx) => {
        const pKey = normalizeProductKey(prod.code);
        const whValues: Record<string, any> = {};
        let totalOur = 0;
        let totalCuboid = 0;
        let rowHasMismatch = false;

        const rowObj: Record<string, any> = {
          sl: idx + 1,
          product_id: prod.id,
          product_code: prod.code || 'N/A',
          product_name: prod.name,
          unit: prod.unit_type || 'pcs',
        };

        reportWhs.forEach((wh) => {
          const ourQty = ourStockMap.get(`${wh.id}::${prod.id}`) || 0;
          const cKey = `${wh.id}::${pKey}`;
          const hasCuboid = Boolean(pKey && cuboidPresence.has(cKey));
          const cuboidQty = hasCuboid ? cuboidMap.get(cKey) || 0 : 0;
          const diff = cuboidHasData ? ourQty - cuboidQty : 0;

          let status: 'MATCHED' | 'MISMATCH' | 'MISSING_IN_CUBOID' | 'MISSING_IN_OUR_WH' =
            'MATCHED';
          if (cuboidHasData && diff !== 0) {
            rowHasMismatch = true;
            if (ourQty !== 0 && !hasCuboid) {
              status = 'MISSING_IN_CUBOID';
            } else if (ourQty === 0 && hasCuboid && cuboidQty !== 0) {
              status = 'MISSING_IN_OUR_WH';
            } else {
              status = 'MISMATCH';
            }

            whMismatchCounts[wh.id] = (whMismatchCounts[wh.id] || 0) + 1;
            mismatches.push({
              id: `${wh.id}__${prod.id}`,
              wh_id: wh.id,
              wh_code: wh.code,
              wh_name: wh.name,
              product_code: prod.code || 'N/A',
              product_name: prod.name,
              unit: prod.unit_type || 'pcs',
              our_qty: ourQty,
              cuboid_qty: cuboidQty,
              diff,
              issue_type: status,
            });
          }

          rowObj[wh.name] = ourQty;
          whValues[wh.id] = {
            our_qty: ourQty,
            cuboid_qty: cuboidQty,
            has_cuboid: hasCuboid,
            diff,
            status,
          };

          totalOur += ourQty;
          totalCuboid += cuboidQty;
        });

        rowObj.Total = totalOur;
        rowObj.CuboidTotal = totalCuboid;
        rowObj.TotalDiff = cuboidHasData ? totalOur - totalCuboid : 0;
        rowObj.row_has_mismatch = rowHasMismatch;
        rowObj.wh_values = whValues;

        reportData.push(rowObj);
      });

      return NextResponse.json(
        {
          ok: true,
          report_whs: reportWhs,
          report_data: reportData,
          mismatches,
          wh_mismatch_counts: whMismatchCounts,
          cuboid_has_data: cuboidHasData,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Warehouse stock report failed.' },
      { status: 500 }
    );
  }
}