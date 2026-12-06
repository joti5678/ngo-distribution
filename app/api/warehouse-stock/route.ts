import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

const GLOBAL_SETTINGS_ID = 'warehouse_stock_report';

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function gmt6EndOfDayIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999+06:00`).toISOString();
}

function normalizeProductKey(code: any): string {
  const cleaned = String(code || '').trim().toLowerCase();
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned)) {
    return cleaned.replace(/^0+/, '') || '0';
  }
  return cleaned;
}

function normalizeWhCode(code: any): string {
  return String(code || '').trim().toLowerCase();
}

interface WarehouseItem {
  id: string;
  name: string;
  code: string;
  donor_codes: string[];
}

interface ProductItem {
  id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
}

interface MismatchItem {
  id: string;
  wh_id: string;
  wh_code: string;
  wh_name: string;
  product_code: string;
  product_name: string;
  unit: string;
  our_qty: number;
  cuboid_qty: number;
  diff: number;
  issue_type: 'MISMATCH' | 'MISSING_IN_CUBOID' | 'MISSING_IN_OUR_WH';
}

function buildWarehousesWithDonorCodes(whRows: any[], mapRows: any[]): WarehouseItem[] {
  return (whRows || []).map((w: any) => {
    const sysId = String(w.id).trim();
    const sysCode = String(w.code || '').trim();
    const donorSet = new Set<string>();

    (mapRows || []).forEach((m: any) => {
      if (String(m.system_wh_id || '').trim() === sysId && m.donor_wh_code) {
        donorSet.add(String(m.donor_wh_code).trim());
      }
    });

    if (donorSet.size === 0 && sysCode) {
      donorSet.add(sysCode);
    }

    const donorCodes = Array.from(donorSet);
    return {
      id: sysId,
      name: String(w.name || '').trim(),
      code: sysCode || donorCodes[0] || '',
      donor_codes: donorCodes,
    };
  });
}

async function fetchAllTransactionsUpToDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  whIds: string[],
  dateStr: string
) {
  if (whIds.length === 0 || !dateStr) return [];
  const allRows: any[] = [];
  const batchSize = 1000;
  const endIso = gmt6EndOfDayIso(dateStr);
  let offset = 0;

  while (offset < 60000) {
    const { data, error } = await supabase
      .from('inventory_transactions')
      .select('id, warehouse_id, product_id, transaction_type, quantity, created_at')
      .in('warehouse_id', whIds)
      .lte('created_at', endIso)
      .order('id', { ascending: true })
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
  donorCodes: string[],
  dateStr: string
) {
  if (donorCodes.length === 0 || !dateStr) return [];
  const allRows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 30000) {
    const { data, error } = await supabase
      .from('donor_warehouse_stock')
      .select('warehouse_code, warehouse_name, product_code, product_name, quantity, stock_date')
      .in('warehouse_code', donorCodes)
      .eq('stock_date', dateStr)
      .order('warehouse_code', { ascending: true })
      .order('product_code', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return allRows;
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

    const [whRes, mapRes, prodRes, recentDateRes, globalCfgRes] = await Promise.all([
      supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
      supabase.from('warehouse_mappings').select('system_wh_id, donor_wh_code, donor_wh_name'),
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, status, sort_order')
        .eq('status', 'Active')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('donor_warehouse_stock')
        .select('stock_date')
        .order('stock_date', { ascending: false })
        .limit(500),
      supabase
        .from('report_builder_settings')
        .select('report_settings')
        .eq('id', GLOBAL_SETTINGS_ID)
        .maybeSingle(),
    ]);

    if (whRes.error) throw whRes.error;
    if (prodRes.error) throw prodRes.error;

    const formattedWhs = buildWarehousesWithDonorCodes(whRes.data || [], mapRes.data || []);
    const formattedProds: ProductItem[] = (prodRes.data || []).map((p: any) => ({
      id: String(p.id),
      name: String(p.name || '').trim(),
      code: String(p.code || '').trim(),
      unit_type: String(p.unit_type || 'Pc').trim(),
      product_type: String(p.product_type || '').trim(),
    }));

    const dateSet = new Set<string>();
    (recentDateRes.data || []).forEach((r: any) => {
      const m = String(r.stock_date || '').match(/^\d{4}-\d{2}-\d{2}/);
      if (m) dateSet.add(m[0]);
    });
    const recentCuboidDates = Array.from(dateSet)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 7);

    const savedCfg = globalCfgRes.data?.report_settings || {};
    const validWhIds = new Set(formattedWhs.map((w) => w.id));
    const validProdIds = new Set(formattedProds.map((p) => p.id));

    let selectedWhIds = formattedWhs.map((w) => w.id);
    if (Array.isArray(savedCfg.selected_wh_ids)) {
      selectedWhIds = savedCfg.selected_wh_ids
        .map((id: any) => String(id).trim())
        .filter((id: string) => validWhIds.has(id));
    }

    let selectedProdIds = formattedProds.map((p) => p.id);
    if (Array.isArray(savedCfg.selected_product_ids)) {
      selectedProdIds = savedCfg.selected_product_ids
        .map((id: any) => String(id).trim())
        .filter((id: string) => validProdIds.has(id));
    }

    const showCuboidCompare =
      typeof savedCfg.show_cuboid_compare === 'boolean' ? savedCfg.show_cuboid_compare : true;

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: getTodayGmt6(),
        warehouses: formattedWhs,
        products: formattedProds,
        recent_cuboid_dates: recentCuboidDates,
        selected_wh_ids: selectedWhIds,
        selected_product_ids: selectedProdIds,
        show_cuboid_compare: showCuboidCompare,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load Warehouse Stock Report setup.' },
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
    const { action, payload } = body || {};
    const supabase = getGdtAdminSupabase();
    const updatedBy = auth.userEmail || auth.userName || 'System';

    // ১. গ্লোবাল সিলেকশন সেটিংস সেভ
    if (action === 'save_settings') {
      const selected_wh_ids = Array.isArray(payload?.selected_wh_ids)
        ? payload.selected_wh_ids.map(String)
        : [];
      const selected_product_ids = Array.isArray(payload?.selected_product_ids)
        ? payload.selected_product_ids.map(String)
        : [];
      const show_cuboid_compare = Boolean(payload?.show_cuboid_compare ?? true);

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: GLOBAL_SETTINGS_ID,
            report_settings: {
              selected_wh_ids,
              selected_product_ids,
              show_cuboid_compare,
            },
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: `Saved globally (${selected_wh_ids.length} WHs, ${selected_product_ids.length} Products) for all users!`,
      });
    }

    // ২. স্টক রিপোর্ট জেনারেট ও CUBOID তুলনা (সম্পূর্ণ সার্ভার-সাইড)
    if (action === 'generate') {
      const targetDate = String(payload?.target_date || '').split('T')[0].trim();
      const selectedWhIds: string[] = Array.isArray(payload?.selected_wh_ids)
        ? payload.selected_wh_ids.map(String).filter(Boolean)
        : [];
      const selectedProductIds: string[] = Array.isArray(payload?.selected_product_ids)
        ? payload.selected_product_ids.map(String).filter(Boolean)
        : [];

      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return NextResponse.json({ error: 'Please select a valid target date.' }, { status: 400 });
      }
      if (selectedWhIds.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one warehouse.' },
          { status: 400 }
        );
      }
      if (selectedProductIds.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one product.' },
          { status: 400 }
        );
      }

      const [whRes, mapRes, prodRes] = await Promise.all([
        supabase
          .from('warehouses')
          .select('id, name, code')
          .in('id', selectedWhIds)
          .order('name', { ascending: true }),
        supabase
          .from('warehouse_mappings')
          .select('system_wh_id, donor_wh_code, donor_wh_name')
          .in('system_wh_id', selectedWhIds),
        supabase
          .from('products')
          .select('id, name, code, unit_type, product_type, status, sort_order')
          .in('id', selectedProductIds)
          .eq('status', 'Active')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
      ]);

      if (whRes.error) throw whRes.error;
      if (prodRes.error) throw prodRes.error;

      const activeWhs = buildWarehousesWithDonorCodes(whRes.data || [], mapRes.data || []);
      const activeProducts: ProductItem[] = (prodRes.data || []).map((p: any) => ({
        id: String(p.id),
        name: String(p.name || '').trim(),
        code: String(p.code || '').trim(),
        unit_type: String(p.unit_type || 'Pc').trim(),
        product_type: String(p.product_type || '').trim(),
      }));

      const donorCodeSet = new Set<string>();
      activeWhs.forEach((wh) => {
        wh.donor_codes.forEach((dc) => {
          if (dc) donorCodeSet.add(dc);
        });
      });
      const allDonorCodes = Array.from(donorCodeSet);

      const [txns, cuboidRows] = await Promise.all([
        fetchAllTransactionsUpToDate(supabase, selectedWhIds, targetDate),
        fetchAllCuboidForDate(supabase, allDonorCodes, targetDate),
      ]);

      // ১. আমাদের ওয়্যারহাউস ক্লোজিং স্টক (GMT+6 তারিখ অনুযায়ী)
      const ourStockMap: Record<string, number> = {};
      for (const tx of txns) {
        const txDateStr = toGmt6DateKey(tx.created_at);
        if (txDateStr > targetDate) continue;

        const key = `${tx.warehouse_id}__${tx.product_id}`;
        const qty = Number(tx.quantity) || 0;
        if (tx.transaction_type === 'IN' || tx.transaction_type === 'RECEIVE') {
          ourStockMap[key] = (ourStockMap[key] || 0) + qty;
        } else if (tx.transaction_type === 'OUT' || tx.transaction_type === 'DAMAGE') {
          ourStockMap[key] = (ourStockMap[key] || 0) - qty;
        }
      }

      // ২. CUBOID স্টক ম্যাপ করা (donor_wh_code -> system wh_id)
      const donorToWhIds: Record<string, string[]> = {};
      activeWhs.forEach((wh) => {
        wh.donor_codes.forEach((dc) => {
          const norm = normalizeWhCode(dc);
          if (!norm) return;
          if (!donorToWhIds[norm]) donorToWhIds[norm] = [];
          if (!donorToWhIds[norm].includes(wh.id)) donorToWhIds[norm].push(wh.id);
        });
      });

      const cuboidByWh: Record<string, Record<string, { qty: number }>> = {};
      activeWhs.forEach((wh) => {
        cuboidByWh[wh.id] = {};
      });

      for (const r of cuboidRows) {
        const normWh = normalizeWhCode(r.warehouse_code);
        const mappedWhIds = donorToWhIds[normWh] || [];
        const pKey = normalizeProductKey(r.product_code);
        if (!pKey || mappedWhIds.length === 0) continue;

        const qty = Number(r.quantity) || 0;
        for (const whId of mappedWhIds) {
          if (!cuboidByWh[whId][pKey]) {
            cuboidByWh[whId][pKey] = { qty: 0 };
          }
          cuboidByWh[whId][pKey].qty += qty;
        }
      }

      // ৩. সিলেক্ট করা প্রোডাক্ট অনুযায়ী ম্যাট্রিক্স রো ও মিসম্যাচ তৈরি
      const generatedRows: any[] = [];
      const foundMismatches: MismatchItem[] = [];
      const whMismatchCounts: Record<string, number> = {};
      activeWhs.forEach((wh) => {
        whMismatchCounts[wh.id] = 0;
      });

      activeProducts.forEach((prod, index) => {
        const pKey = normalizeProductKey(prod.code);
        const rowData: Record<string, any> = {
          sl: index + 1,
          product_id: prod.id,
          product_name: prod.name,
          product_code: prod.code || 'N/A',
          unit: prod.unit_type || 'Pc',
          product_type: prod.product_type || '',
          wh_values: {} as Record<string, any>,
          row_has_mismatch: false,
        };

        let ourTotal = 0;
        let cuboidTotal = 0;

        activeWhs.forEach((wh) => {
          const ourQty = ourStockMap[`${wh.id}__${prod.id}`] || 0;
          const cuboidRec = pKey ? cuboidByWh[wh.id]?.[pKey] : undefined;
          const hasCuboidRec = Boolean(cuboidRec);
          const cuboidQty = hasCuboidRec ? Number(cuboidRec?.qty) || 0 : 0;

          const diff = ourQty - cuboidQty;
          let status: 'MATCHED' | 'MISMATCH' | 'MISSING_IN_CUBOID' | 'MISSING_IN_OUR_WH' =
            'MATCHED';

          if (diff !== 0) {
            if (ourQty > 0 && !hasCuboidRec) status = 'MISSING_IN_CUBOID';
            else if (ourQty === 0 && hasCuboidRec && cuboidQty > 0) status = 'MISSING_IN_OUR_WH';
            else status = 'MISMATCH';

            rowData.row_has_mismatch = true;
            whMismatchCounts[wh.id] = (whMismatchCounts[wh.id] || 0) + 1;

            foundMismatches.push({
              id: `${wh.id}__${prod.id}`,
              wh_id: wh.id,
              wh_code: wh.code,
              wh_name: wh.name,
              product_code: prod.code || 'N/A',
              product_name: prod.name,
              unit: prod.unit_type || 'Pc',
              our_qty: ourQty,
              cuboid_qty: cuboidQty,
              diff,
              issue_type: status,
            });
          }

          rowData[wh.name] = ourQty;
          rowData.wh_values[wh.id] = {
            our_qty: ourQty,
            cuboid_qty: cuboidQty,
            has_cuboid: hasCuboidRec,
            diff,
            status,
          };

          ourTotal += ourQty;
          cuboidTotal += cuboidQty;
        });

        rowData.Total = ourTotal;
        rowData.CuboidTotal = cuboidTotal;
        rowData.TotalDiff = ourTotal - cuboidTotal;
        generatedRows.push(rowData);
      });

      foundMismatches.sort((a, b) => {
        const whCmp = a.wh_name.localeCompare(b.wh_name);
        if (whCmp !== 0) return whCmp;
        return String(a.product_code).localeCompare(String(b.product_code), undefined, {
          numeric: true,
        });
      });

      return NextResponse.json(
        {
          ok: true,
          report_whs: activeWhs,
          report_data: generatedRows,
          mismatches: foundMismatches,
          wh_mismatch_counts: whMismatchCounts,
          cuboid_has_data: cuboidRows.length > 0,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Warehouse Stock Report operation failed.' },
      { status: 500 }
    );
  }
}