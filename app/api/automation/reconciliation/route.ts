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

interface UnifiedWhOption {
  key: string;
  system_wh_id: string | null;
  code: string;
  name: string;
  donor_codes: string[];
}

interface PartnerLite {
  id: string;
  name: string;
  type: string | null;
}

async function resolveAllowedDonorCodes(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: { isSuperAdmin: boolean; assignedWhIds: string[] }
): Promise<string[] | undefined> {
  if (auth.isSuperAdmin) return undefined;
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

async function findNearestPriorCuboidDate(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  onOrBeforeDate: string,
  allowedDonorCodes?: string[]
): Promise<string | null> {
  if (!onOrBeforeDate) return null;
  if (allowedDonorCodes !== undefined && allowedDonorCodes.length === 0) return null;

  let q = supabase
    .from('donor_warehouse_stock')
    .select('stock_date')
    .lte('stock_date', onOrBeforeDate)
    .order('stock_date', { ascending: false })
    .limit(1);

  if (allowedDonorCodes !== undefined) {
    q = q.in('warehouse_code', allowedDonorCodes);
  }

  const { data } = await q;
  if (!data || data.length === 0 || !data[0]?.stock_date) return null;
  return String(data[0].stock_date).split('T')[0];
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

  while (offset < 80000) {
    const { data, error } = await supabase
      .from('inventory_transactions')
      .select(
        'id, warehouse_id, product_id, transaction_type, quantity, partner_id, transfer_id, reference_no, remarks, created_at'
      )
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

async function fetchTransfersByIds(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  transferIds: string[]
) {
  const map = new Map<
    string,
    {
      id: string;
      from_warehouse_id: string;
      to_warehouse_id: string | null;
      to_partner_id: string | null;
      destination_type: string;
      status: string;
    }
  >();
  if (transferIds.length === 0) return map;

  for (let i = 0; i < transferIds.length; i += 200) {
    const chunk = transferIds.slice(i, i + 200);
    const { data } = await supabase
      .from('stock_transfers')
      .select('id, from_warehouse_id, to_warehouse_id, to_partner_id, destination_type, status')
      .in('id', chunk);

    for (const tr of data || []) {
      map.set(String(tr.id), {
        id: String(tr.id),
        from_warehouse_id: String(tr.from_warehouse_id || ''),
        to_warehouse_id: tr.to_warehouse_id ? String(tr.to_warehouse_id) : null,
        to_partner_id: tr.to_partner_id ? String(tr.to_partner_id) : null,
        destination_type: String(tr.destination_type || 'WH').toUpperCase(),
        status: String(tr.status || 'Completed'),
      });
    }
  }
  return map;
}

async function buildWarehouseOptions(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  auth: { isSuperAdmin: boolean; assignedWhIds: string[] }
) {
  const [whRes, mapRes, recentCuboidRes] = await Promise.all([
    supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
    supabase.from('warehouse_mappings').select('system_wh_id, donor_wh_code, donor_wh_name'),
    supabase
      .from('donor_warehouse_stock')
      .select('warehouse_code, warehouse_name, stock_date')
      .order('stock_date', { ascending: false })
      .limit(1200),
  ]);

  if (whRes.error) throw whRes.error;

  const assignedSet = new Set((auth.assignedWhIds || []).map(String));
  const mySysWhs = auth.isSuperAdmin
    ? whRes.data || []
    : (whRes.data || []).filter((w: any) => assignedSet.has(String(w.id)));

  const mapRows = mapRes.data || [];
  const unifiedList: UnifiedWhOption[] = [];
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
  const unmappedCuboid = new Map<string, UnifiedWhOption>();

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
    .slice(0, 10);

  return { warehouseOptions: unifiedList, recentDates };
}

async function loadDbPresets(supabase: ReturnType<typeof getGdtAdminSupabase>) {
  try {
    const { data, error } = await supabase
      .from('reconciliation_report_presets')
      .select('id, name, config, updated_by, updated_at')
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) return { dbSupported: false, presets: [] as any[] };
    return { dbSupported: true, presets: data || [] };
  } catch {
    return { dbSupported: false, presets: [] as any[] };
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
    const mode = (req.nextUrl.searchParams.get('mode') || 'meta').trim();
    const todayGmt6 = getTodayGmt6();
    const monthStartGmt6 = `${todayGmt6.slice(0, 7)}-01`;

    // =========================================================================
    // MODE 1: META (Warehouses, Partners, Recent CUBOID Dates, Saved Presets)
    // =========================================================================
    if (mode === 'meta') {
      const [{ warehouseOptions, recentDates }, partnersRes, presetInfo] = await Promise.all([
        buildWarehouseOptions(supabase, auth),
        supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
        loadDbPresets(supabase),
      ]);

      const partners: PartnerLite[] = (partnersRes.data || []).map((p: any) => ({
        id: String(p.id),
        name: String(p.name || 'Partner').trim(),
        type: p.type ? String(p.type).trim() : null,
      }));

      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          month_start_gmt6: monthStartGmt6,
          warehouse_options: warehouseOptions,
          partners,
          recent_dates: recentDates,
          presets_db_supported: presetInfo.dbSupported,
          presets: presetInfo.presets,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // =========================================================================
    // MODE 2: FULL ELABORATED RECONCILIATION REPORT (From Date -> To Date)
    // =========================================================================
    if (mode === 'report') {
      const fromDate = (req.nextUrl.searchParams.get('fromDate') || monthStartGmt6)
        .split('T')[0]
        .trim();
      const toDate = (req.nextUrl.searchParams.get('toDate') || todayGmt6).split('T')[0].trim();
      const whSelection = (req.nextUrl.searchParams.get('wh') || 'ALL_SUM').trim();
      const includeZeroRows = req.nextUrl.searchParams.get('showZero') === '1';

      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        return NextResponse.json({ error: 'Valid From Date and To Date are required.' }, { status: 400 });
      }
      if (fromDate > toDate) {
        return NextResponse.json(
          { error: 'From Date cannot be later than To Date.' },
          { status: 400 }
        );
      }

      const expectedOpeningDate = getPreviousDateStr(fromDate);

      const [
        { warehouseOptions },
        partnersRes,
        productsRes,
        allowedDonorCodes,
      ] = await Promise.all([
        buildWarehouseOptions(supabase, auth),
        supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
        supabase.from('products').select('id, name, code, unit_type, product_type, status, sort_order'),
        resolveAllowedDonorCodes(supabase, auth),
      ]);

      if (productsRes.error) throw productsRes.error;

      const partners: PartnerLite[] = (partnersRes.data || []).map((p: any) => ({
        id: String(p.id),
        name: String(p.name || 'Partner').trim(),
        type: p.type ? String(p.type).trim() : null,
      }));
      const partnerById = new Map<string, PartnerLite>();
      partners.forEach((p) => partnerById.set(p.id, p));

      const productsById: Record<string, any> = {};
      (productsRes.data || []).forEach((p: any) => {
        productsById[String(p.id)] = p;
      });

      const isSum = whSelection === 'ALL_SUM';
      const isSep = whSelection === 'ALL_SEP';
      const targetWhList =
        isSum || isSep
          ? warehouseOptions
          : warehouseOptions.filter((w) => w.key === whSelection);

      const sysWhIds = targetWhList
        .map((w) => w.system_wh_id)
        .filter((id): id is string => Boolean(id));

      // Opening CUBOID Date: prefer exact (fromDate - 1), fallback to nearest prior available CUBOID date
      let actualCuboidOpeningDate = expectedOpeningDate;
      let cuboidOpeningRows = await fetchAllCuboidForDate(
        supabase,
        expectedOpeningDate,
        allowedDonorCodes
      );
      if (cuboidOpeningRows.length === 0) {
        const nearestPrior = await findNearestPriorCuboidDate(
          supabase,
          expectedOpeningDate,
          allowedDonorCodes
        );
        if (nearestPrior && nearestPrior !== expectedOpeningDate) {
          actualCuboidOpeningDate = nearestPrior;
          cuboidOpeningRows = await fetchAllCuboidForDate(
            supabase,
            nearestPrior,
            allowedDonorCodes
          );
        }
      }

      const [cuboidClosingRows, invRows, txnRows] = await Promise.all([
        fetchAllCuboidForDate(supabase, toDate, allowedDonorCodes),
        fetchAllInventory(supabase, sysWhIds),
        fetchAllTxnsUpToDate(supabase, sysWhIds, toDate),
      ]);

      // Fetch stock_transfers metadata for all transfer_ids referenced in period
      const periodTransferIdSet = new Set<string>();
      for (const t of txnRows) {
        if (t.transfer_id) {
          const dKey = toGmt6DateKey(t.created_at);
          if (dKey >= fromDate && dKey <= toDate) {
            periodTransferIdSet.add(String(t.transfer_id));
          }
        }
      }
      const transferMetaMap = await fetchTransfersByIds(supabase, Array.from(periodTransferIdSet));

      const results: any[] = [];

      const computeScopeRows = (
        scopeKey: string,
        whCodeLabel: string,
        whNameLabel: string,
        scopedCuboidOpen: any[],
        scopedCuboidClose: any[],
        scopedInv: any[],
        scopedTxns: any[]
      ) => {
        // 1. CUBOID Opening & Closing maps by normalized product key
        const cuboidOpenMap: Record<string, { code: string; name: string; qty: number }> = {};
        for (const r of scopedCuboidOpen) {
          const rawCode = String(r.product_code || '').trim();
          const pKey = normalizeProductKey(rawCode);
          if (!pKey) continue;
          const qty = Number(r.quantity) || 0;
          if (!cuboidOpenMap[pKey]) {
            cuboidOpenMap[pKey] = {
              code: rawCode,
              name: String(r.product_name || rawCode).trim(),
              qty,
            };
          } else {
            cuboidOpenMap[pKey].qty += qty;
          }
        }

        const cuboidCloseMap: Record<string, { code: string; name: string; qty: number }> = {};
        for (const r of scopedCuboidClose) {
          const rawCode = String(r.product_code || '').trim();
          const pKey = normalizeProductKey(rawCode);
          if (!pKey) continue;
          const qty = Number(r.quantity) || 0;
          if (!cuboidCloseMap[pKey]) {
            cuboidCloseMap[pKey] = {
              code: rawCode,
              name: String(r.product_name || rawCode).trim(),
              qty,
            };
          } else {
            cuboidCloseMap[pKey].qty += qty;
          }
        }

        // 2. Our WH Ledger Breakdown Map by normalized product key
        type OurBucket = {
          code: string;
          name: string;
          unit: string;
          product_type: string;
          sort_order: number;
          our_opening: number;
          entry_partners: Record<string, number>;
          entry_contingency: number;
          entry_bulk: number;
          transfer_in_camp: number;
          transfer_out_camp: number;
          transfer_partners: Record<string, number>;
          transfer_contingency: number;
          transfer_to_donor_partner: number;
          distributed_qty: number;
          shortage_gap: number;
          our_closing: number;
        };

        const ourMap: Record<string, OurBucket> = {};
        const ensureOurProd = (productId: string): OurBucket | null => {
          const prod = productsById[String(productId)];
          if (!prod) return null;
          const rawCode = String(prod.code || '').trim();
          const pKey = normalizeProductKey(rawCode);
          if (!pKey) return null;

          if (!ourMap[pKey]) {
            const initEntryPartners: Record<string, number> = {};
            const initTransferPartners: Record<string, number> = {};
            partners.forEach((p) => {
              initEntryPartners[p.id] = 0;
              initTransferPartners[p.id] = 0;
            });

            ourMap[pKey] = {
              code: rawCode,
              name: String(prod.name || rawCode).trim(),
              unit: String(prod.unit_type || 'pcs'),
              product_type: String(prod.product_type || 'NFI'),
              sort_order: Number(prod.sort_order) || 9999,
              our_opening: 0,
              entry_partners: initEntryPartners,
              entry_contingency: 0,
              entry_bulk: 0,
              transfer_in_camp: 0,
              transfer_out_camp: 0,
              transfer_partners: initTransferPartners,
              transfer_contingency: 0,
              transfer_to_donor_partner: 0,
              distributed_qty: 0,
              shortage_gap: 0,
              our_closing: 0,
            };
          }
          return ourMap[pKey];
        };

        for (const inv of scopedInv) {
          ensureOurProd(inv.product_id);
        }

        for (const t of scopedTxns) {
          const txnDate = toGmt6DateKey(t.created_at);
          if (!txnDate || txnDate > toDate) continue;

          const rec = ensureOurProd(t.product_id);
          if (!rec) continue;

          const qty = Math.abs(Number(t.quantity) || 0);
          const tType = String(t.transaction_type || '').toUpperCase();
          const isInbound = tType === 'IN' || tType === 'RECEIVE';
          const isDamage = tType === 'DAMAGE';
          const isOut = tType === 'OUT';

          // Before From Date => contributes to Opening Stock (previous day closing)
          if (txnDate < fromDate) {
            if (isInbound) rec.our_opening += qty;
            else if (isOut || isDamage) rec.our_opening -= qty;
            continue;
          }

          // Within [fromDate .. toDate] => classify into exact operational movement column
          const remarksLow = String(t.remarks || '').toLowerCase();
          const hasTransferId = Boolean(t.transfer_id);

          if (isInbound) {
            if (hasTransferId || remarksLow.includes('transfer')) {
              rec.transfer_in_camp += qty;
            } else {
              const pId = t.partner_id ? String(t.partner_id) : '';
              if (pId && partnerById.has(pId)) {
                rec.entry_partners[pId] = (rec.entry_partners[pId] || 0) + qty;
              } else if (remarksLow.includes('contingency')) {
                rec.entry_contingency += qty;
              } else if (remarksLow.includes('initial') || remarksLow.includes('bulk')) {
                rec.entry_bulk += qty;
              } else {
                // Check if remarks explicitly mention a partner name
                const matchedByName = partners.find(
                  (p) => p.name.length >= 2 && remarksLow.includes(p.name.toLowerCase())
                );
                if (matchedByName) {
                  rec.entry_partners[matchedByName.id] =
                    (rec.entry_partners[matchedByName.id] || 0) + qty;
                } else {
                  rec.entry_bulk += qty;
                }
              }
            }
          } else if (isDamage) {
            rec.shortage_gap += qty;
          } else if (isOut) {
            if (hasTransferId) {
              const tr = transferMetaMap.get(String(t.transfer_id));
              if (tr && tr.destination_type === 'CONTINGENCY') {
                rec.transfer_contingency += qty;
              } else if (tr && tr.destination_type === 'PARTNER') {
                if (tr.to_partner_id && partnerById.has(tr.to_partner_id)) {
                  rec.transfer_partners[tr.to_partner_id] =
                    (rec.transfer_partners[tr.to_partner_id] || 0) + qty;
                }
                rec.transfer_to_donor_partner += qty;
              } else if (tr && tr.destination_type === 'WH') {
                rec.transfer_out_camp += qty;
              } else {
                // Fallback if transfer row missing
                if (remarksLow.includes('contingency')) {
                  rec.transfer_contingency += qty;
                } else if (remarksLow.includes('partner') || remarksLow.includes('donor')) {
                  rec.transfer_to_donor_partner += qty;
                } else {
                  rec.transfer_out_camp += qty;
                }
              }
            } else if (
              remarksLow.includes('transfer to') ||
              remarksLow.includes('issued to partner') ||
              remarksLow.includes('contingency')
            ) {
              if (remarksLow.includes('contingency')) {
                rec.transfer_contingency += qty;
              } else if (remarksLow.includes('partner') || remarksLow.includes('donor')) {
                const matchedP = partners.find(
                  (p) => p.name.length >= 2 && remarksLow.includes(p.name.toLowerCase())
                );
                if (matchedP) {
                  rec.transfer_partners[matchedP.id] =
                    (rec.transfer_partners[matchedP.id] || 0) + qty;
                }
                rec.transfer_to_donor_partner += qty;
              } else {
                rec.transfer_out_camp += qty;
              }
            } else {
              rec.distributed_qty += qty;
            }
          }
        }

        // Compute exact Our WH Closing Stock for every product in ourMap
        for (const pKey of Object.keys(ourMap)) {
          const rec = ourMap[pKey];
          const sumEntryPartners = Object.values(rec.entry_partners).reduce((s, v) => s + v, 0);
          const totalIn = sumEntryPartners + rec.entry_contingency + rec.entry_bulk + rec.transfer_in_camp;
          const totalOut =
            rec.transfer_out_camp +
            rec.transfer_to_donor_partner +
            rec.transfer_contingency +
            rec.distributed_qty +
            rec.shortage_gap;
          rec.our_closing = rec.our_opening + totalIn - totalOut;
        }

        // Merge all product keys across CUBOID Opening, CUBOID Closing, and Our WH
        const allKeySet = new Set<string>([
          ...Object.keys(cuboidOpenMap),
          ...Object.keys(cuboidCloseMap),
          ...Object.keys(ourMap),
        ]);

        allKeySet.forEach((pKey) => {
          const cOpen = cuboidOpenMap[pKey];
          const cClose = cuboidCloseMap[pKey];
          const oRec = ourMap[pKey];

          const hasCuboid = Boolean(cOpen || cClose);
          const hasCuboidClosing = Boolean(cClose);
          const hasOur = Boolean(oRec);

          const cuboidOpening = cOpen ? Number(cOpen.qty) || 0 : 0;
          const cuboidClosing = cClose ? Number(cClose.qty) || 0 : 0;
          const ourOpening = oRec ? Number(oRec.our_opening) || 0 : 0;
          const ourClosing = oRec ? Number(oRec.our_closing) || 0 : 0;

          const entryPartners: Record<string, number> = {};
          const transferPartners: Record<string, number> = {};
          let entryPartnersSum = 0;

          partners.forEach((p) => {
            const ep = oRec ? Number(oRec.entry_partners[p.id]) || 0 : 0;
            const tp = oRec ? Number(oRec.transfer_partners[p.id]) || 0 : 0;
            entryPartners[p.id] = ep;
            transferPartners[p.id] = tp;
            entryPartnersSum += ep;
          });

          const entryContingency = oRec ? oRec.entry_contingency : 0;
          const entryBulk = oRec ? oRec.entry_bulk : 0;
          const transferInCamp = oRec ? oRec.transfer_in_camp : 0;
          const transferOutCamp = oRec ? oRec.transfer_out_camp : 0;
          const transferContingency = oRec ? oRec.transfer_contingency : 0;
          const transferToDonorPartner = oRec ? oRec.transfer_to_donor_partner : 0;
          const distributedQty = oRec ? oRec.distributed_qty : 0;
          const shortageGap = oRec ? oRec.shortage_gap : 0;

          const hasAnyMovement =
            entryPartnersSum !== 0 ||
            entryContingency !== 0 ||
            entryBulk !== 0 ||
            transferInCamp !== 0 ||
            transferOutCamp !== 0 ||
            transferContingency !== 0 ||
            transferToDonorPartner !== 0 ||
            distributedQty !== 0 ||
            shortageGap !== 0;

          if (
            !includeZeroRows &&
            cuboidOpening === 0 &&
            cuboidClosing === 0 &&
            ourOpening === 0 &&
            ourClosing === 0 &&
            !hasAnyMovement
          ) {
            return;
          }

          const difference = ourClosing - cuboidClosing;
          let status: 'MATCHED' | 'MISMATCHED' | 'MISSING_IN_CUBOID' | 'MISSING_IN_OUR_WH' =
            'MATCHED';

          if (hasCuboidClosing && !hasOur) {
            status = cuboidClosing === 0 ? 'MATCHED' : 'MISSING_IN_OUR_WH';
          } else if (!hasCuboidClosing && hasOur) {
            status = ourClosing === 0 ? 'MATCHED' : 'MISSING_IN_CUBOID';
          } else {
            status = ourClosing === cuboidClosing ? 'MATCHED' : 'MISMATCHED';
          }

          const cuboidCode = cClose?.code || cOpen?.code || '-';
          const cuboidName = cClose?.name || cOpen?.name || '-';
          const whProdCode = oRec?.code || '-';
          const whProdName = oRec?.name || '-';

          // Flat numeric map for Formula Evaluator (`+`, `-`, `*`, `/`)
          const values: Record<string, number> = {
            cuboid_opening: cuboidOpening,
            our_opening: ourOpening,
            entry_contingency: entryContingency,
            entry_bulk: entryBulk,
            transfer_in_camp: transferInCamp,
            transfer_out_camp: transferOutCamp,
            transfer_contingency: transferContingency,
            transfer_to_donor_partner: transferToDonorPartner,
            distributed_qty: distributedQty,
            shortage_gap: shortageGap,
            cuboid_closing: cuboidClosing,
            our_closing: ourClosing,
            difference,
          };

          partners.forEach((p) => {
            values[`entry_partner_${p.id}`] = entryPartners[p.id] || 0;
            values[`transfer_partner_${p.id}`] = transferPartners[p.id] || 0;
          });

          results.push({
            row_key: `${scopeKey}__${pKey}`,
            from_date: fromDate,
            to_date: toDate,
            wh_code: whCodeLabel,
            wh_name: whNameLabel,
            cuboid_product_code: cuboidCode,
            cuboid_product_name: cuboidName,
            wh_product_code: whProdCode,
            wh_product_name: whProdName,
            unit: oRec?.unit || 'pcs',
            product_type: oRec?.product_type || 'NFI',
            has_cuboid: hasCuboid,
            has_cuboid_closing: hasCuboidClosing,
            has_our: hasOur,
            display_product_name: hasOur ? whProdName : cuboidName,
            sort_code: hasCuboid ? cuboidCode : whProdCode,
            sort_order: oRec?.sort_order ?? 9999,
            values,
            status,
          });
        });
      };

      if (isSum) {
        const allowedDonorDict: Record<string, boolean> = {};
        const allowedSysDict: Record<string, boolean> = {};
        targetWhList.forEach((w) => {
          if (w.system_wh_id) allowedSysDict[w.system_wh_id] = true;
          w.donor_codes.forEach((dc) => {
            allowedDonorDict[normalizeWhCode(dc)] = true;
          });
        });

        computeScopeRows(
          'ALL_SUM',
          'ALL',
          'All Warehouses (Sum)',
          cuboidOpeningRows.filter((r) => allowedDonorDict[normalizeWhCode(r.warehouse_code)]),
          cuboidClosingRows.filter((r) => allowedDonorDict[normalizeWhCode(r.warehouse_code)]),
          invRows.filter((r) => allowedSysDict[String(r.warehouse_id)]),
          txnRows.filter((r) => allowedSysDict[String(r.warehouse_id)])
        );
      } else {
        targetWhList.forEach((wh) => {
          const whDonorDict: Record<string, boolean> = {};
          wh.donor_codes.forEach((dc) => {
            whDonorDict[normalizeWhCode(dc)] = true;
          });

          const scOpen = cuboidOpeningRows.filter((r) => whDonorDict[normalizeWhCode(r.warehouse_code)]);
          const scClose = cuboidClosingRows.filter((r) => whDonorDict[normalizeWhCode(r.warehouse_code)]);
          const scInv = wh.system_wh_id
            ? invRows.filter((r) => String(r.warehouse_id) === wh.system_wh_id)
            : [];
          const scTxns = wh.system_wh_id
            ? txnRows.filter((r) => String(r.warehouse_id) === wh.system_wh_id)
            : [];

          if (
            scOpen.length === 0 &&
            scClose.length === 0 &&
            scInv.length === 0 &&
            scTxns.length === 0
          ) {
            return;
          }

          computeScopeRows(wh.key, wh.code, wh.name, scOpen, scClose, scInv, scTxns);
        });
      }

      results.sort((a, b) => {
        const whCmp = String(a.wh_code || '').localeCompare(String(b.wh_code || ''), undefined, {
          numeric: true,
        });
        if (whCmp !== 0) return whCmp;
        return String(a.sort_code || '').localeCompare(String(b.sort_code || ''), undefined, {
          numeric: true,
        });
      });

      return NextResponse.json(
        {
          ok: true,
          from_date: fromDate,
          to_date: toDate,
          expected_opening_date: expectedOpeningDate,
          cuboid_opening_date: actualCuboidOpeningDate,
          cuboid_opening_fallback: actualCuboidOpeningDate !== expectedOpeningDate,
          cuboid_closing_found: cuboidClosingRows.length > 0,
          partners,
          rows: results,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported mode: ${mode}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Reconciliation operation failed.' },
      { status: 500 }
    );
  }
}

// =========================================================================
// POST: Global Database Presets (Save / Delete Report Settings & Formulas)
// =========================================================================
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
    const operatorName = auth.userName || auth.userEmail || 'User';

    if (action === 'save_preset') {
      const name = String(payload?.name || '').trim();
      const config = payload?.config || {};
      const id = payload?.id ? String(payload.id).trim() : null;
      if (!name) {
        return NextResponse.json({ error: 'Preset name is required.' }, { status: 400 });
      }

      const nowIso = new Date().toISOString();
      if (id) {
        const { data, error } = await supabase
          .from('reconciliation_report_presets')
          .update({ name, config, updated_by: operatorName, updated_at: nowIso })
          .eq('id', id)
          .select('id, name, config, updated_by, updated_at')
          .single();
        if (error) {
          return NextResponse.json(
            { ok: false, db_missing: true, error: error.message },
            { status: 200 }
          );
        }
        return NextResponse.json({ ok: true, preset: data, message: `Preset "${name}" updated!` });
      }

      const { data, error } = await supabase
        .from('reconciliation_report_presets')
        .insert({ name, config, updated_by: operatorName, updated_at: nowIso })
        .select('id, name, config, updated_by, updated_at')
        .single();

      if (error) {
        return NextResponse.json(
          { ok: false, db_missing: true, error: error.message },
          { status: 200 }
        );
      }

      return NextResponse.json({ ok: true, preset: data, message: `Preset "${name}" saved globally!` });
    }

    if (action === 'delete_preset') {
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Preset ID is required.' }, { status: 400 });
      const { error } = await supabase
        .from('reconciliation_report_presets')
        .delete()
        .eq('id', id);
      if (error) {
        return NextResponse.json(
          { ok: false, db_missing: true, error: error.message },
          { status: 200 }
        );
      }
      return NextResponse.json({ ok: true, message: 'Preset deleted.' });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Preset operation failed.' },
      { status: 500 }
    );
  }
}