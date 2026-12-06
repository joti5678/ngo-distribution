import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

function getTodayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getPreviousDateStr(dateStr: string): string {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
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
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(
    shifted.getUTCDate()
  ).padStart(2, '0')}`;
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

// নন-অ্যাডমিন ইউজারের জন্য কেবল তার অ্যাসাইন করা ওয়্যারহাউসের donor_wh_code গুলো বের করা
async function resolveAllowedDonorCodes(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: { isSuperAdmin: boolean; assignedWhIds: string[] }
): Promise<string[] | undefined> {
  if (auth.isSuperAdmin) return undefined; // Super Admin সব ওয়্যারহাউস দেখবে

  const assignedIds = (auth.assignedWhIds || []).map(String).filter(Boolean);
  if (assignedIds.length === 0) return [];

  const [whRes, mapRes] = await Promise.all([
    supabase.from('warehouses').select('id, code').in('id', assignedIds),
    supabase
      .from('warehouse_mappings')
      .select('system_wh_id, donor_wh_code')
      .in('system_wh_id', assignedIds),
  ]);

  const codeSet = new Set<string>();
  (mapRes.data || []).forEach((m: any) => {
    if (m.donor_wh_code) codeSet.add(String(m.donor_wh_code).trim());
  });
  (whRes.data || []).forEach((w: any) => {
    if (w.code) codeSet.add(String(w.code).trim());
  });

  return Array.from(codeSet);
}

async function fetchAllCuboidForDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  targetDate: string,
  allowedDonorCodes?: string[]
) {
  if (!targetDate) return [];
  // নন-অ্যাডমিনের কোনো ওয়্যারহাউস অ্যাসাইন না থাকলে খালি অ্যারে রিটার্ন করবে
  if (allowedDonorCodes !== undefined && allowedDonorCodes.length === 0) return [];

  const allRows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 40000) {
    let q = supabase
      .from('donor_warehouse_stock')
      .select(
        'id, warehouse_code, warehouse_name, product_code, product_name, quantity, stock_date, fetch_date'
      )
      .eq('stock_date', targetDate)
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (allowedDonorCodes !== undefined) {
      q = q.in('warehouse_code', allowedDonorCodes);
    }

    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return allRows;
}

async function fetchAllInventory(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  whIds: string[]
) {
  if (whIds.length === 0) return [];
  const allRows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 40000) {
    const { data, error } = await supabase
      .from('inventory')
      .select('id, warehouse_id, product_id, quantity')
      .in('warehouse_id', whIds)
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
    const todayGmt6 = getTodayGmt6();
    const monthStartGmt6 = `${todayGmt6.slice(0, 7)}-01`;

    // =========================================================================
    // 1. CUBOID STOCK PAGE — METADATA & RANGE (Role & Warehouse Scoped)
    // =========================================================================
    if (mode === 'cuboid_meta') {
      const allowedDonorCodes = await resolveAllowedDonorCodes(supabase, auth);
      if (allowedDonorCodes !== undefined && allowedDonorCodes.length === 0) {
        return NextResponse.json(
          {
            ok: true,
            today_gmt6: todayGmt6,
            month_start_gmt6: monthStartGmt6,
            cuboid_warehouses: [],
            recent_dates: [],
          },
          { headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      let mapQuery = supabase.from('warehouse_mappings').select('donor_wh_code, donor_wh_name');
      let recentQuery = supabase
        .from('donor_warehouse_stock')
        .select('warehouse_code, warehouse_name, stock_date')
        .order('stock_date', { ascending: false })
        .limit(1000);

      if (allowedDonorCodes !== undefined) {
        mapQuery = mapQuery.in('donor_wh_code', allowedDonorCodes);
        recentQuery = recentQuery.in('warehouse_code', allowedDonorCodes);
      }

      const [mapRes, recentRes] = await Promise.all([mapQuery, recentQuery]);

      const whMap = new Map<string, string>();
      (mapRes.data || []).forEach((m: any) => {
        const code = String(m.donor_wh_code || '').trim();
        if (code) whMap.set(code, String(m.donor_wh_name || code).trim());
      });

      const dateSet = new Set<string>();
      (recentRes.data || []).forEach((r: any) => {
        const code = String(r.warehouse_code || '').trim();
        const name = String(r.warehouse_name || code).trim();
        if (code && !whMap.has(code)) whMap.set(code, name);
        if (r.stock_date) {
          const d = String(r.stock_date).split('T')[0];
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
        }
      });

      const cuboidWarehouses = Array.from(whMap.entries())
        .map(([code, name]) => ({ code, name }))
        .sort((a, b) => a.name.localeCompare(b.name));

      const recentDates = Array.from(dateSet)
        .sort((a, b) => b.localeCompare(a))
        .slice(0, 7);

      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          month_start_gmt6: monthStartGmt6,
          cuboid_warehouses: cuboidWarehouses,
          recent_dates: recentDates,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (mode === 'cuboid_range') {
      const fromDate = (req.nextUrl.searchParams.get('fromDate') || monthStartGmt6)
        .split('T')[0]
        .trim();
      const toDate = (req.nextUrl.searchParams.get('toDate') || todayGmt6).split('T')[0].trim();

      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        return NextResponse.json({ error: 'Invalid date range.' }, { status: 400 });
      }
      if (fromDate > toDate) {
        return NextResponse.json(
          { error: 'From Date cannot be later than To Date.' },
          { status: 400 }
        );
      }

      const allowedDonorCodes = await resolveAllowedDonorCodes(supabase, auth);
      const prevDateForOpening = getPreviousDateStr(fromDate);
      const [openingRows, closingRows] = await Promise.all([
        fetchAllCuboidForDate(supabase, prevDateForOpening, allowedDonorCodes),
        fetchAllCuboidForDate(supabase, toDate, allowedDonorCodes),
      ]);

      return NextResponse.json(
        {
          ok: true,
          opening_source_date: prevDateForOpening,
          closing_source_date: toDate,
          opening_rows: openingRows,
          closing_rows: closingRows,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // =========================================================================
    // 2. OUR WAREHOUSE STOCK PAGE — METADATA & RANGE
    // =========================================================================
    if (mode === 'our_meta') {
      const [whRes, prodRes] = await Promise.all([
        supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
        supabase.from('products').select('id, name, code, unit_type, product_type, status'),
      ]);
      if (whRes.error) throw whRes.error;
      if (prodRes.error) throw prodRes.error;

      const assignedSet = new Set(auth.assignedWhIds.map(String));
      const allowedWhs = (
        auth.isSuperAdmin
          ? whRes.data || []
          : (whRes.data || []).filter((w: any) => assignedSet.has(String(w.id)))
      ).map((w: any) => ({
        id: String(w.id),
        code: String(w.code || '').trim(),
        name: String(w.name || '').trim(),
      }));

      const productsById: Record<string, any> = {};
      (prodRes.data || []).forEach((p: any) => {
        productsById[String(p.id)] = p;
      });

      let recentDates: string[] = [];
      const myWhIds = allowedWhs.map((w: any) => w.id);
      if (myWhIds.length > 0) {
        const { data: recentTxns } = await supabase
          .from('inventory_transactions')
          .select('created_at')
          .in('warehouse_id', myWhIds)
          .order('created_at', { ascending: false })
          .limit(600);

        const dateSet = new Set<string>();
        (recentTxns || []).forEach((r: any) => {
          const d = toGmt6DateKey(r.created_at);
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
        });
        recentDates = Array.from(dateSet)
          .sort((a, b) => b.localeCompare(a))
          .slice(0, 7);
      }

      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          month_start_gmt6: monthStartGmt6,
          warehouses: allowedWhs,
          products_by_id: productsById,
          recent_dates: recentDates,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (mode === 'our_range') {
      const fromDate = (req.nextUrl.searchParams.get('fromDate') || monthStartGmt6)
        .split('T')[0]
        .trim();
      const toDate = (req.nextUrl.searchParams.get('toDate') || todayGmt6).split('T')[0].trim();

      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        return NextResponse.json({ error: 'Invalid date range.' }, { status: 400 });
      }
      if (fromDate > toDate) {
        return NextResponse.json(
          { error: 'From Date cannot be later than To Date.' },
          { status: 400 }
        );
      }

      const { data: whRows, error: whErr } = await supabase.from('warehouses').select('id');
      if (whErr) throw whErr;

      const assignedSet = new Set(auth.assignedWhIds.map(String));
      const allowedWhIds = (
        auth.isSuperAdmin
          ? whRows || []
          : (whRows || []).filter((w: any) => assignedSet.has(String(w.id)))
      ).map((w: any) => String(w.id));

      const [invRows, txnRows] = await Promise.all([
        fetchAllInventory(supabase, allowedWhIds),
        fetchAllTxnsUpToDate(supabase, allowedWhIds, toDate),
      ]);

      return NextResponse.json(
        {
          ok: true,
          opening_source_date: getPreviousDateStr(fromDate),
          closing_source_date: toDate,
          inv_rows: invRows,
          txn_rows: txnRows,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // =========================================================================
    // 3. RECONCILIATION PAGE — METADATA & SERVER CALCULATION
    // =========================================================================
    if (mode === 'reconciliation_meta') {
      const [whRes, mapRes, recentRes] = await Promise.all([
        supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
        supabase.from('warehouse_mappings').select('system_wh_id, donor_wh_code, donor_wh_name'),
        supabase
          .from('donor_warehouse_stock')
          .select('stock_date')
          .order('stock_date', { ascending: false })
          .limit(500),
      ]);
      if (whRes.error) throw whRes.error;

      const assignedSet = new Set(auth.assignedWhIds.map(String));
      const allowedWhs = auth.isSuperAdmin
        ? whRes.data || []
        : (whRes.data || []).filter((w: any) => assignedSet.has(String(w.id)));

      const dateSet = new Set<string>();
      (recentRes.data || []).forEach((r: any) => {
        const d = String(r.stock_date || '').split('T')[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
      });
      const recentDates = Array.from(dateSet)
        .sort((a, b) => b.localeCompare(a))
        .slice(0, 7);

      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          warehouses: allowedWhs,
          mappings: mapRes.data || [],
          recent_dates: recentDates,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (mode === 'reconciliation_data') {
      const targetDate = (req.nextUrl.searchParams.get('date') || todayGmt6).split('T')[0].trim();
      const selectedWh = (req.nextUrl.searchParams.get('whId') || 'ALL_SUM').trim();

      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return NextResponse.json({ error: 'Invalid closing date.' }, { status: 400 });
      }

      const [whRes, mapRes, prodRes] = await Promise.all([
        supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
        supabase.from('warehouse_mappings').select('system_wh_id, donor_wh_code, donor_wh_name'),
        supabase
          .from('products')
          .select('id, name, code, unit_type, product_type, status')
          .eq('status', 'Active'),
      ]);
      if (whRes.error) throw whRes.error;
      if (prodRes.error) throw prodRes.error;

      const assignedSet = new Set(auth.assignedWhIds.map(String));
      const allowedWhs = auth.isSuperAdmin
        ? whRes.data || []
        : (whRes.data || []).filter((w: any) => assignedSet.has(String(w.id)));

      const isSum = selectedWh === 'ALL_SUM';
      const isSep = selectedWh === 'ALL_SEP';
      const targetWhs =
        isSum || isSep
          ? allowedWhs
          : allowedWhs.filter((w: any) => String(w.id) === selectedWh);
      const targetWhIds = targetWhs.map((w: any) => String(w.id));

      if (targetWhIds.length === 0) {
        return NextResponse.json(
          {
            ok: true,
            rows: [],
            summary: { total: 0, matched: 0, mismatched: 0, missing: 0 },
          },
          { headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      const mapList = mapRes.data || [];
      const donorCodesByWhId = new Map<string, string[]>();
      const allDonorCodesSet = new Set<string>();

      targetWhs.forEach((w: any) => {
        const wId = String(w.id);
        const mappedCodes = mapList
          .filter((m: any) => String(m.system_wh_id) === wId && m.donor_wh_code)
          .map((m: any) => String(m.donor_wh_code).trim());
        const codes =
          mappedCodes.length > 0 ? mappedCodes : w.code ? [String(w.code).trim()] : [];
        donorCodesByWhId.set(wId, codes);
        codes.forEach((c: string) => allDonorCodesSet.add(c));
      });

      const allDonorCodes = Array.from(allDonorCodesSet);
      const [invRows, txnRows, donorRows] = await Promise.all([
        fetchAllInventory(supabase, targetWhIds),
        fetchAllTxnsUpToDate(supabase, targetWhIds, targetDate),
        fetchAllCuboidForDate(supabase, targetDate, allDonorCodes),
      ]);

      const activeProdById = new Map<string, any>();
      (prodRes.data || []).forEach((p: any) => activeProdById.set(String(p.id), p));

      const mergedData: any[] = [];

      if (isSum) {
        const prodIdSet = new Set<string>();
        invRows.forEach((i) => {
          if (activeProdById.has(String(i.product_id))) prodIdSet.add(String(i.product_id));
        });
        txnRows.forEach((t) => {
          if (activeProdById.has(String(t.product_id))) prodIdSet.add(String(t.product_id));
        });

        const internalStockMap: Record<string, number> = {};
        prodIdSet.forEach((pid) => {
          internalStockMap[pid] = 0;
        });

        txnRows.forEach((t) => {
          if (toGmt6DateKey(t.created_at) > targetDate) return;
          const pid = String(t.product_id);
          if (internalStockMap[pid] === undefined) return;
          const qty = Number(t.quantity) || 0;
          if (t.transaction_type === 'IN' || t.transaction_type === 'RECEIVE') {
            internalStockMap[pid] += qty;
          } else if (t.transaction_type === 'OUT' || t.transaction_type === 'DAMAGE') {
            internalStockMap[pid] -= qty;
          }
        });

        const donorStockMap: Record<string, { qty: number; fetch_date: string | null }> = {};
        donorRows.forEach((d) => {
          const pKey = normalizeProductKey(d.product_code);
          if (!pKey) return;
          if (!donorStockMap[pKey]) {
            donorStockMap[pKey] = { qty: 0, fetch_date: d.fetch_date || null };
          }
          donorStockMap[pKey].qty += Number(d.quantity) || 0;
        });

        prodIdSet.forEach((pid) => {
          const prod = activeProdById.get(pid);
          if (!prod) return;
          const ourStock = internalStockMap[pid] || 0;
          const donorRec = donorStockMap[normalizeProductKey(prod.code)];
          const donorQty = donorRec ? Number(donorRec.qty) : null;

          let status = 'MATCHED';
          if (donorQty === null) status = 'MISSING_IN_CUBOID';
          else if (ourStock !== donorQty) status = 'MISMATCH';

          mergedData.push({
            wh_id: 'ALL',
            wh_name: 'All Warehouses (Sum)',
            donor_code: 'Multiple',
            product_id: prod.id,
            product_name: prod.name,
            product_code: prod.code || 'N/A',
            product_type: prod.product_type || 'NFI',
            unit: prod.unit_type || 'pcs',
            our_stock: ourStock,
            donor_stock: donorQty,
            difference: donorQty !== null ? ourStock - donorQty : 0,
            status,
            fetch_date: donorRec?.fetch_date || null,
          });
        });
      } else {
        targetWhs.forEach((sysWh: any) => {
          const whId = String(sysWh.id);
          const whDonorCodes = donorCodesByWhId.get(whId) || [];
          const normWhDonorSet = new Set(whDonorCodes.map(normalizeWhCode));

          const myInv = invRows.filter((i) => String(i.warehouse_id) === whId);
          const myTxns = txnRows.filter((t) => String(t.warehouse_id) === whId);

          const prodIdSet = new Set<string>();
          myInv.forEach((i) => {
            if (activeProdById.has(String(i.product_id))) prodIdSet.add(String(i.product_id));
          });
          myTxns.forEach((t) => {
            if (activeProdById.has(String(t.product_id))) prodIdSet.add(String(t.product_id));
          });
          if (prodIdSet.size === 0) return;

          const internalStockMap: Record<string, number> = {};
          prodIdSet.forEach((pid) => {
            internalStockMap[pid] = 0;
          });
          myTxns.forEach((t) => {
            if (toGmt6DateKey(t.created_at) > targetDate) return;
            const pid = String(t.product_id);
            if (internalStockMap[pid] === undefined) return;
            const qty = Number(t.quantity) || 0;
            if (t.transaction_type === 'IN' || t.transaction_type === 'RECEIVE') {
              internalStockMap[pid] += qty;
            } else if (t.transaction_type === 'OUT' || t.transaction_type === 'DAMAGE') {
              internalStockMap[pid] -= qty;
            }
          });

          const donorStockMap: Record<string, { qty: number; fetch_date: string | null }> = {};
          donorRows
            .filter((d) => normWhDonorSet.has(normalizeWhCode(d.warehouse_code)))
            .forEach((d) => {
              const pKey = normalizeProductKey(d.product_code);
              if (!pKey) return;
              if (!donorStockMap[pKey]) {
                donorStockMap[pKey] = { qty: 0, fetch_date: d.fetch_date || null };
              }
              donorStockMap[pKey].qty += Number(d.quantity) || 0;
            });

          prodIdSet.forEach((pid) => {
            const prod = activeProdById.get(pid);
            if (!prod) return;
            const ourStock = internalStockMap[pid] || 0;
            const donorRec = donorStockMap[normalizeProductKey(prod.code)];
            const donorQty = donorRec ? Number(donorRec.qty) : null;

            let status = 'MATCHED';
            if (donorQty === null) status = 'MISSING_IN_CUBOID';
            else if (ourStock !== donorQty) status = 'MISMATCH';

            mergedData.push({
              wh_id: whId,
              wh_name: sysWh.name,
              donor_code: whDonorCodes[0] || sysWh.code || 'N/A',
              product_id: prod.id,
              product_name: prod.name,
              product_code: prod.code || 'N/A',
              product_type: prod.product_type || 'NFI',
              unit: prod.unit_type || 'pcs',
              our_stock: ourStock,
              donor_stock: donorQty,
              difference: donorQty !== null ? ourStock - donorQty : 0,
              status,
              fetch_date: donorRec?.fetch_date || null,
            });
          });
        });
      }

      mergedData.sort((a, b) => a.product_name.localeCompare(b.product_name));

      let matched = 0;
      let mismatched = 0;
      let missing = 0;
      mergedData.forEach((m) => {
        if (m.status === 'MATCHED') matched++;
        else if (m.status === 'MISMATCH') mismatched++;
        else if (m.status === 'MISSING_IN_CUBOID') missing++;
      });

      return NextResponse.json(
        {
          ok: true,
          rows: mergedData,
          summary: { total: mergedData.length, matched, mismatched, missing },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // =========================================================================
    // 4. STOCK COMPARISON PAGE — METADATA & DATA
    // =========================================================================
    if (mode === 'comparison_meta') {
      const [whRes, mapRes, prodRes, recentCuboidRes] = await Promise.all([
        supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
        supabase.from('warehouse_mappings').select('system_wh_id, donor_wh_code, donor_wh_name'),
        supabase.from('products').select('id, name, code, unit_type, product_type, status'),
        supabase
          .from('donor_warehouse_stock')
          .select('warehouse_code, warehouse_name, stock_date')
          .order('stock_date', { ascending: false })
          .limit(1000),
      ]);
      if (whRes.error) throw whRes.error;
      if (prodRes.error) throw prodRes.error;

      const assignedSet = new Set(auth.assignedWhIds.map(String));
      const mySysWhs = auth.isSuperAdmin
        ? whRes.data || []
        : (whRes.data || []).filter((w: any) => assignedSet.has(String(w.id)));

      const mapRows = mapRes.data || [];
      const unifiedList: any[] = [];
      const claimedDonorCodes = new Set<string>();

      mySysWhs.forEach((w: any) => {
        const sysId = String(w.id).trim();
        const sysCode = String(w.code || '').trim();
        const sysName = String(w.name || sysCode || 'Unknown Warehouse').trim();
        const donorSet = new Set<string>();

        mapRows.forEach((m: any) => {
          if (String(m.system_wh_id || '').trim() === sysId && m.donor_wh_code) {
            const dc = String(m.donor_wh_code).trim();
            donorSet.add(dc);
            claimedDonorCodes.add(normalizeWhCode(dc));
          }
        });

        if (donorSet.size === 0 && sysCode) {
          donorSet.add(sysCode);
          claimedDonorCodes.add(normalizeWhCode(sysCode));
        } else if (sysCode) {
          claimedDonorCodes.add(normalizeWhCode(sysCode));
        }

        const donorCodes = Array.from(donorSet);
        unifiedList.push({
          key: `SYS__${sysId}`,
          system_wh_id: sysId,
          code: sysCode || donorCodes[0] || 'N/A',
          name: sysName,
          donor_codes: donorCodes,
        });
      });

      const dateSet = new Set<string>();
      const unmappedCuboid = new Map<string, any>();

      (recentCuboidRes.data || []).forEach((r: any) => {
        const d = String(r.stock_date || '').split('T')[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);

        if (auth.isSuperAdmin && r.warehouse_code) {
          const rawCode = String(r.warehouse_code).trim();
          const normCode = normalizeWhCode(rawCode);
          if (normCode && !claimedDonorCodes.has(normCode) && !unmappedCuboid.has(normCode)) {
            unmappedCuboid.set(normCode, {
              key: `CUBOID__${rawCode}`,
              system_wh_id: null,
              code: rawCode,
              name: String(r.warehouse_name || rawCode).trim(),
              donor_codes: [rawCode],
            });
          }
        }
      });

      unmappedCuboid.forEach((u) => unifiedList.push(u));
      unifiedList.sort((a, b) => a.name.localeCompare(b.name));

      const recentDates = Array.from(dateSet)
        .sort((a, b) => b.localeCompare(a))
        .slice(0, 7);

      const productsById: Record<string, any> = {};
      (prodRes.data || []).forEach((p: any) => {
        productsById[String(p.id)] = p;
      });

      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          warehouse_options: unifiedList,
          products_by_id: productsById,
          recent_dates: recentDates,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (mode === 'comparison_data') {
      const targetDate = (req.nextUrl.searchParams.get('date') || todayGmt6).split('T')[0].trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return NextResponse.json({ error: 'Invalid date parameter.' }, { status: 400 });
      }

      const { data: whRows } = await supabase.from('warehouses').select('id');
      const assignedSet = new Set(auth.assignedWhIds.map(String));
      const sysWhIds = (
        auth.isSuperAdmin
          ? whRows || []
          : (whRows || []).filter((w: any) => assignedSet.has(String(w.id)))
      ).map((w: any) => String(w.id));

      const allowedDonorCodes = await resolveAllowedDonorCodes(supabase, auth);

      const [cuboidRows, invRows, txnRows] = await Promise.all([
        fetchAllCuboidForDate(supabase, targetDate, allowedDonorCodes),
        fetchAllInventory(supabase, sysWhIds),
        fetchAllTxnsUpToDate(supabase, sysWhIds, targetDate),
      ]);

      return NextResponse.json(
        {
          ok: true,
          cuboid_rows: cuboidRows,
          inv_rows: invRows,
          txn_rows: txnRows,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported mode: ${mode}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Stock analytics operation failed.' },
      { status: 500 }
    );
  }
}