import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import {
  getProductCatalogOrder,
  getTodayGmt6,
  resolveWarehouseAuth,
} from '@/lib/warehouseServer';

export const maxDuration = 60;

interface MismatchItem {
  key: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string | null;
  product_id: string;
  product_name: string;
  product_code: string | null;
  product_type: string | null;
  unit_type: string | null;
  sort_order: number;
  inventory_qty: number;
  ledger_qty: number;
  difference: number;
  in_total: number;
  out_total: number;
  tx_count: number;
  action_type: 'update' | 'insert' | 'zero_out' | 'dedupe';
  duplicate_row_count: number;
  inv_row_ids: string[];
}

export type GranularTxSubType =
  | 'entry_partner'
  | 'entry_contingency'
  | 'entry_bulk'
  | 'entry_return'
  | 'entry_direct'
  | 'transfer_in_camp'
  | 'transfer_out_camp'
  | 'transfer_out_partner'
  | 'transfer_out_contingency'
  | 'distribution'
  | 'damage_gap'
  | 'other_out';

export interface EnrichedStockTransaction {
  id: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string | null;
  dp_id: string;
  dp_name: string;
  dp_code: string | null;
  dp_sort_order: number;
  manifest_id: string | null;
  manifest_title: string;
  manifest_type: string;
  product_id: string;
  product_name: string;
  product_code: string | null;
  product_type: string | null;
  unit_type: string | null;
  created_at: string;
  tx_date_gmt6: string;
  raw_type: string;
  display_type: string;
  sub_type: GranularTxSubType;
  category: 'entry' | 'transfer_in' | 'transfer_out' | 'distribution' | 'damage' | 'out';
  direction: 'IN' | 'OUT';
  quantity: number;
  signed_qty: number;
  running_balance: number;
  from_location: string;
  to_location: string;
  partner_name: string | null;
  counterpart: string;
  reference_no: string;
  remarks: string;
  operator: string;
}

function getGmt6NowDisplay(): string {
  return (
    new Date().toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' (GMT+6)'
  );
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
    const match = str.match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : str.slice(0, 10);
  }
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

async function fetchAllInventoryRows(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  warehouseIds: string[] | null
) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 50000) {
    let q = supabase
      .from('inventory')
      .select('id, warehouse_id, product_id, quantity, last_updated')
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (warehouseIds && warehouseIds.length > 0) {
      q = q.in('warehouse_id', warehouseIds);
    }

    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return rows;
}

async function fetchAllInventoryTransactions(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  warehouseIds: string[] | null,
  productId?: string | null,
  maxCreatedAtIso?: string | null
) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 100000) {
    let q = supabase
      .from('inventory_transactions')
      .select(
        'id, warehouse_id, product_id, partner_id, transaction_type, quantity, reference_no, remarks, created_at, created_by_email, transfer_id'
      )
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (warehouseIds && warehouseIds.length > 0) {
      q = q.in('warehouse_id', warehouseIds);
    }
    if (productId) {
      q = q.eq('product_id', productId);
    }
    if (maxCreatedAtIso) {
      q = q.lte('created_at', maxCreatedAtIso);
    }

    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return rows;
}

async function fetchAllTablePaginated(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  table: string,
  columns: string,
  maxRows = 50000
) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;
  while (offset < maxRows) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return rows;
}

async function enrichTransactionsList(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  rawTxns: any[]
) {
  const grouped = new Map<string, EnrichedStockTransaction[]>();
  const flatList: EnrichedStockTransaction[] = [];
  if (rawTxns.length === 0) return { grouped, flatList };

  const transferIds = Array.from(
    new Set(rawTxns.map((t) => t.transfer_id).filter(Boolean).map(String))
  );

  const hasPossibleDistribution = rawTxns.some((t) => {
    const rt = String(t.transaction_type || '').toUpperCase();
    if (rt !== 'OUT' || t.transfer_id) return false;
    const hint = `${t.reference_no || ''} ${t.remarks || ''}`.toLowerCase();
    return (
      hint.includes('dist') ||
      hint.includes('manifest') ||
      hint.includes('camp') ||
      hint.includes('report')
    );
  });

  const [
    { data: allWhs },
    { data: allPartners },
    { data: allDps },
    { data: allProducts },
    allManifests,
    allDistributions,
    allDistItems,
  ] = await Promise.all([
    supabase.from('warehouses').select('id, name, code'),
    supabase.from('partners').select('id, name, type'),
    supabase
      .from('distribution_points')
      .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase.from('products').select('id, name, code, unit_type, product_type'),
    hasPossibleDistribution
      ? fetchAllTablePaginated(
          supabase,
          'manifests',
          'id, title, manifest_type, distribution_point_id',
          15000
        )
      : Promise.resolve([]),
    hasPossibleDistribution
      ? fetchAllTablePaginated(
          supabase,
          'distributions',
          'id, distribution_point_id, distribution_date',
          30000
        )
      : Promise.resolve([]),
    hasPossibleDistribution
      ? fetchAllTablePaginated(
          supabase,
          'distribution_items',
          'id, distribution_id, product_id, manifest_id, quantity',
          60000
        )
      : Promise.resolve([]),
  ]);

  const transferMap = new Map<string, any>();
  for (let i = 0; i < transferIds.length; i += 200) {
    const chunk = transferIds.slice(i, i + 200);
    const { data: trRows } = await supabase
      .from('stock_transfers')
      .select(
        'id, reference_no, from_warehouse_id, to_warehouse_id, to_dp_id, to_partner_id, destination_type, remarks'
      )
      .in('id', chunk);
    for (const tr of trRows || []) {
      transferMap.set(String(tr.id), tr);
    }
  }

  const whMap = new Map<string, { name: string; code: string | null; label: string }>();
  for (const w of allWhs || []) {
    const code = w.code || null;
    const name = w.name || 'Unknown Warehouse';
    whMap.set(String(w.id), {
      name,
      code,
      label: code ? `[${code}] ${name}` : name,
    });
  }

  const prodMap = new Map<
    string,
    { name: string; code: string | null; unit_type: string | null; product_type: string | null }
  >();
  for (const p of allProducts || []) {
    prodMap.set(String(p.id), {
      name: p.name || 'Unknown Product',
      code: p.code || null,
      unit_type: p.unit_type || 'pcs',
      product_type: p.product_type || null,
    });
  }

  const partnerMap = new Map<string, { name: string; type: string | null }>();
  for (const p of allPartners || []) {
    partnerMap.set(String(p.id), {
      name: p.name || 'Partner',
      type: p.type || null,
    });
  }
  const partnerList = Array.from(partnerMap.values());

  interface DpInfo {
    id: string;
    name: string;
    code: string | null;
    sort_order: number;
    stream: 'LPG' | 'NFI';
  }
  const dpById = new Map<
    string,
    { id: string; name: string; code: string | null; sort_order: number }
  >();
  const dpsByWhId = new Map<string, DpInfo[]>();

  for (const d of allDps || []) {
    const dpMeta = {
      id: String(d.id),
      name: d.name || 'Distribution Point',
      code: d.code || null,
      sort_order: Number(d.sort_order) > 0 ? Number(d.sort_order) : 9999,
    };
    dpById.set(dpMeta.id, dpMeta);

    if (d.lpg_warehouse_id) {
      const wid = String(d.lpg_warehouse_id);
      const arr = dpsByWhId.get(wid) || [];
      arr.push({ ...dpMeta, stream: 'LPG' });
      dpsByWhId.set(wid, arr);
    }
    if (d.nfi_warehouse_id) {
      const wid = String(d.nfi_warehouse_id);
      const arr = dpsByWhId.get(wid) || [];
      arr.push({ ...dpMeta, stream: 'NFI' });
      dpsByWhId.set(wid, arr);
    }
  }

  const manifestById = new Map<
    string,
    { id: string; title: string; manifest_type: string; dp_id: string | null }
  >();
  for (const m of allManifests || []) {
    manifestById.set(String(m.id), {
      id: String(m.id),
      title: String(m.title || 'Unnamed Manifest').trim(),
      manifest_type: String(m.manifest_type || 'Unassigned Type').trim(),
      dp_id: m.distribution_point_id ? String(m.distribution_point_id) : null,
    });
  }

  const distByPrefix = new Map<
    string,
    { id: string; dp_id: string | null; date: string }
  >();
  const distById = new Map<string, { id: string; dp_id: string | null; date: string }>();
  for (const d of allDistributions || []) {
    const idStr = String(d.id);
    const meta = {
      id: idStr,
      dp_id: d.distribution_point_id ? String(d.distribution_point_id) : null,
      date: String(d.distribution_date || '').split('T')[0],
    };
    distById.set(idStr, meta);
    const prefix = idStr.split('-')[0].toUpperCase();
    if (prefix) distByPrefix.set(prefix, meta);
  }

  const distItemsByDistProd = new Map<
    string,
    { id: string; manifest_id: string | null; quantity: number; used?: boolean }[]
  >();
  const distItemsByDpDateProd = new Map<
    string,
    { id: string; manifest_id: string | null; quantity: number; dist_id: string }[]
  >();

  for (const di of allDistItems || []) {
    const dId = String(di.distribution_id || '');
    const pId = String(di.product_id || '');
    if (!dId || !pId) continue;

    const entry = {
      id: String(di.id),
      manifest_id: di.manifest_id ? String(di.manifest_id) : null,
      quantity: Math.abs(Number(di.quantity) || 0),
    };

    const k1 = `${dId}__${pId}`;
    const arr1 = distItemsByDistProd.get(k1) || [];
    arr1.push(entry);
    distItemsByDistProd.set(k1, arr1);

    const distMeta = distById.get(dId);
    if (distMeta?.dp_id && distMeta.date) {
      const k2 = `${distMeta.dp_id}__${distMeta.date}__${pId}`;
      const arr2 = distItemsByDpDateProd.get(k2) || [];
      arr2.push({ ...entry, dist_id: dId });
      distItemsByDpDateProd.set(k2, arr2);
    }
  }

  const sorted = [...rawTxns].sort((a, b) => {
    const tCmp = String(a.created_at || '').localeCompare(String(b.created_at || ''));
    if (tCmp !== 0) return tCmp;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const runningByKey = new Map<string, number>();

  for (const t of sorted) {
    const whId = String(t.warehouse_id || '').trim();
    const prodId = String(t.product_id || '').trim();
    if (!whId || !prodId) continue;

    const key = `${whId}__${prodId}`;
    const rawType = String(t.transaction_type || '').trim().toUpperCase();
    const qty = Math.abs(Number(t.quantity) || 0);
    const isIn = rawType === 'IN' || rawType === 'RECEIVE';
    const isOut = rawType === 'OUT' || rawType === 'DAMAGE';
    const signedQty = isIn ? qty : isOut ? -qty : 0;

    const prevBal = runningByKey.get(key) || 0;
    const nextBal = prevBal + signedQty;
    runningByKey.set(key, nextBal);

    const whInfo = whMap.get(whId);
    const whLabel = whInfo?.label || 'Warehouse';
    const prodInfo = prodMap.get(prodId);
    const isLpgProduct = String(prodInfo?.product_type || '').toUpperCase().includes('LPG');

    const tr = t.transfer_id ? transferMap.get(String(t.transfer_id)) : null;
    const refNo = String(t.reference_no || tr?.reference_no || '').trim();
    const remarks = String(t.remarks || tr?.remarks || '').trim();
    const hintText = `${refNo} ${remarks}`.toLowerCase();
    const txDateKey = toGmt6DateKey(t.created_at);

    let matchedDist: { id: string; dp_id: string | null; date: string } | null = null;
    let resolvedManifestId: string | null = null;
    let resolvedManifestTitle = 'N/A (Warehouse Stock Ops)';
    let resolvedManifestType = 'Warehouse Ops';

    const distMatchRegex = `${refNo} ${remarks}`.match(/DIST-([A-F0-9]{6,8})/i);
    if (distMatchRegex) {
      const prefix = distMatchRegex[1].toUpperCase();
      matchedDist = distByPrefix.get(prefix) || null;
    }

    let resolvedDpId = 'CENTRAL_WH';
    let resolvedDpName = 'Central / Main Warehouse (No DP)';
    let resolvedDpCode: string | null = null;
    let resolvedDpSort = 999999;

    if (matchedDist?.dp_id && dpById.has(matchedDist.dp_id)) {
      const dpObj = dpById.get(matchedDist.dp_id)!;
      resolvedDpId = dpObj.id;
      resolvedDpName = dpObj.name;
      resolvedDpCode = dpObj.code;
      resolvedDpSort = dpObj.sort_order;
    } else if (tr?.to_dp_id && dpById.has(String(tr.to_dp_id))) {
      const dpObj = dpById.get(String(tr.to_dp_id))!;
      resolvedDpId = dpObj.id;
      resolvedDpName = dpObj.name;
      resolvedDpCode = dpObj.code;
      resolvedDpSort = dpObj.sort_order;
    } else {
      const linkedDps = dpsByWhId.get(whId) || [];
      if (linkedDps.length > 0) {
        const streamMatch = linkedDps.find((x) =>
          isLpgProduct ? x.stream === 'LPG' : x.stream === 'NFI'
        );
        const picked = streamMatch || linkedDps[0];
        resolvedDpId = picked.id;
        resolvedDpName = picked.name;
        resolvedDpCode = picked.code;
        resolvedDpSort = picked.sort_order;
      }
    }

    let category: EnrichedStockTransaction['category'] = isIn ? 'entry' : 'out';
    let subType: GranularTxSubType = isIn ? 'entry_direct' : 'other_out';
    let displayType = isIn ? 'Stock Entry (Direct)' : 'Stock Out';
    let fromLocation = '-';
    let toLocation = '-';
    let partnerName: string | null = t.partner_id
      ? partnerMap.get(String(t.partner_id))?.name || null
      : null;
    let counterpart = '-';

    if (tr) {
      if (isIn) {
        category = 'transfer_in';
        subType = 'transfer_in_camp';
        displayType = 'Transfer In (From Camp)';
        fromLocation = tr.from_warehouse_id
          ? whMap.get(String(tr.from_warehouse_id))?.label || 'Other Warehouse'
          : 'Other Warehouse';
        toLocation = whLabel;
        counterpart = `From: ${fromLocation}`;
      } else {
        category = 'transfer_out';
        const destLow = String(tr.destination_type || '').toLowerCase();
        fromLocation = whLabel;
        if (destLow.includes('conting')) {
          subType = 'transfer_out_contingency';
          displayType = 'Transfer Out (Contingency)';
          toLocation = 'Contingency Stock';
          counterpart = 'To: Contingency Stock';
        } else if (destLow.includes('partner') || tr.to_partner_id) {
          subType = 'transfer_out_partner';
          const pObj = tr.to_partner_id ? partnerMap.get(String(tr.to_partner_id)) : null;
          partnerName = pObj?.name || partnerName || 'Donor / Partner';
          displayType = `Issued to ${partnerName}`;
          toLocation = partnerName;
          counterpart = `To Partner: ${partnerName}`;
        } else {
          subType = 'transfer_out_camp';
          displayType = 'Transfer Out (To Camp)';
          if (tr.to_warehouse_id) {
            toLocation = whMap.get(String(tr.to_warehouse_id))?.label || 'Other Warehouse';
            counterpart = `To: ${toLocation}`;
          } else if (tr.to_dp_id) {
            toLocation = dpById.get(String(tr.to_dp_id))?.name || 'Distribution Point';
            counterpart = `To DP: ${toLocation}`;
          } else {
            toLocation = String(tr.destination_type || 'Other Camp');
            counterpart = `To: ${toLocation}`;
          }
        }
      }
    } else if (rawType === 'DAMAGE') {
      category = 'damage';
      subType = 'damage_gap';
      displayType = 'Shortage / Damage / Gap';
      fromLocation = whLabel;
      toLocation = 'Loss / Damage Write-off';
      counterpart = remarks ? remarks.slice(0, 48) : 'Loss / Damage';
    } else if (isIn) {
      toLocation = whLabel;
      if (hintText.includes('transfer')) {
        category = 'transfer_in';
        subType = 'transfer_in_camp';
        displayType = 'Transfer In (Camp)';
        fromLocation = 'Other Warehouse / Camp';
        counterpart = 'From: Other Camp';
      } else if (
        hintText.includes('restore') ||
        hintText.includes('return') ||
        hintText.includes('revert') ||
        hintText.includes('cancel')
      ) {
        category = 'entry';
        subType = 'entry_return';
        displayType = 'Stock Return / Restore';
        fromLocation = 'Revert / Return';
        counterpart = 'Stock Restored';
      } else if (partnerName) {
        category = 'entry';
        subType = 'entry_partner';
        displayType = `Entry: ${partnerName}`;
        fromLocation = partnerName;
        counterpart = `From: ${partnerName}`;
      } else if (hintText.includes('contingency')) {
        category = 'entry';
        subType = 'entry_contingency';
        displayType = 'Entry: Contingency Stock';
        fromLocation = 'Contingency Stock';
        counterpart = 'From: Contingency Stock';
      } else if (hintText.includes('initial') || hintText.includes('bulk')) {
        category = 'entry';
        subType = 'entry_bulk';
        displayType = 'Entry: Initial Bulk';
        fromLocation = 'Initial Bulk Entry';
        counterpart = 'Initial Bulk Entry';
      } else {
        const matchedPartnerByText = partnerList.find(
          (p) => p.name.length >= 2 && hintText.includes(p.name.toLowerCase())
        );
        if (matchedPartnerByText) {
          category = 'entry';
          subType = 'entry_partner';
          partnerName = matchedPartnerByText.name;
          displayType = `Entry: ${matchedPartnerByText.name}`;
          fromLocation = matchedPartnerByText.name;
          counterpart = `From: ${matchedPartnerByText.name}`;
        } else {
          category = 'entry';
          subType = 'entry_direct';
          displayType = 'Entry: Direct Stock IN';
          fromLocation = 'Direct Warehouse Entry';
          counterpart = 'Direct Entry';
        }
      }
    } else if (rawType === 'OUT') {
      fromLocation = whLabel;
      const isDistributionOut =
        Boolean(matchedDist) ||
        hintText.includes('dist') ||
        hintText.includes('manifest') ||
        hintText.includes('camp') ||
        hintText.includes('report');

      if (isDistributionOut && !hintText.includes('transfer to')) {
        category = 'distribution';
        subType = 'distribution';
        displayType = 'Distribution Out';
        toLocation = resolvedDpId !== 'CENTRAL_WH' ? resolvedDpName : 'Field Distribution';
        counterpart = resolvedDpId !== 'CENTRAL_WH' ? `DP: ${resolvedDpName}` : 'Field Distribution';

        let pickedManifestId: string | null = null;
        if (matchedDist) {
          const candidates = distItemsByDistProd.get(`${matchedDist.id}__${prodId}`) || [];
          if (candidates.length === 1) {
            pickedManifestId = candidates[0].manifest_id;
          } else if (candidates.length > 1) {
            const exactUnused = candidates.find((c) => !c.used && c.quantity === qty);
            const anyUnused = candidates.find((c) => !c.used);
            const chosen = exactUnused || anyUnused || candidates[0];
            chosen.used = true;
            pickedManifestId = chosen.manifest_id;
          }
        } else if (resolvedDpId !== 'CENTRAL_WH' && txDateKey) {
          const fallbackCands =
            distItemsByDpDateProd.get(`${resolvedDpId}__${txDateKey}__${prodId}`) || [];
          if (fallbackCands.length > 0) {
            const exactQty = fallbackCands.find((c) => c.quantity === qty);
            pickedManifestId = (exactQty || fallbackCands[0]).manifest_id;
          }
        }

        if (pickedManifestId && manifestById.has(pickedManifestId)) {
          const mf = manifestById.get(pickedManifestId)!;
          resolvedManifestId = mf.id;
          resolvedManifestTitle = mf.title;
          resolvedManifestType = mf.manifest_type;
        } else {
          resolvedManifestTitle = 'Unlinked Distribution';
          resolvedManifestType = isLpgProduct ? 'LPG Distribution' : 'NFI Distribution';
        }
      } else if (hintText.includes('contingency')) {
        category = 'transfer_out';
        subType = 'transfer_out_contingency';
        displayType = 'Transfer Out (Contingency)';
        toLocation = 'Contingency Stock';
        counterpart = 'To: Contingency Stock';
      } else if (hintText.includes('partner') || hintText.includes('donor') || partnerName) {
        category = 'transfer_out';
        subType = 'transfer_out_partner';
        const matchedPartnerByText =
          partnerName ||
          partnerList.find((p) => p.name.length >= 2 && hintText.includes(p.name.toLowerCase()))
            ?.name ||
          'Partner';
        partnerName = matchedPartnerByText;
        displayType = `Issued to ${matchedPartnerByText}`;
        toLocation = matchedPartnerByText;
        counterpart = `To Partner: ${matchedPartnerByText}`;
      } else if (hintText.includes('transfer')) {
        category = 'transfer_out';
        subType = 'transfer_out_camp';
        displayType = 'Transfer Out (To Camp)';
        toLocation = 'Other Warehouse / Camp';
        counterpart = 'To: Other Camp';
      } else {
        category = 'out';
        subType = 'other_out';
        displayType = 'Warehouse Out / Issue';
        toLocation = 'Warehouse Issue';
        counterpart = 'Warehouse Issue';
      }
    }

    const enriched: EnrichedStockTransaction = {
      id: String(t.id),
      warehouse_id: whId,
      warehouse_name: whInfo?.name || 'Unknown Warehouse',
      warehouse_code: whInfo?.code || null,
      dp_id: resolvedDpId,
      dp_name: resolvedDpName,
      dp_code: resolvedDpCode,
      dp_sort_order: resolvedDpSort,
      manifest_id: resolvedManifestId,
      manifest_title: resolvedManifestTitle,
      manifest_type: resolvedManifestType,
      product_id: prodId,
      product_name: prodInfo?.name || 'Unknown Product',
      product_code: prodInfo?.code || null,
      product_type: prodInfo?.product_type || null,
      unit_type: prodInfo?.unit_type || 'pcs',
      created_at: t.created_at || '',
      tx_date_gmt6: txDateKey,
      raw_type: rawType,
      display_type: displayType,
      sub_type: subType,
      category,
      direction: isIn ? 'IN' : 'OUT',
      quantity: qty,
      signed_qty: signedQty,
      running_balance: nextBal,
      from_location: fromLocation,
      to_location: toLocation,
      partner_name: partnerName,
      counterpart,
      reference_no: refNo || '-',
      remarks: remarks || '-',
      operator: String(t.created_by_email || '').split('@')[0] || 'System',
    };

    const arr = grouped.get(key) || [];
    arr.push(enriched);
    grouped.set(key, arr);
    flatList.push(enriched);
  }

  for (const [k, list] of grouped.entries()) {
    grouped.set(k, list.reverse());
  }
  flatList.reverse();

  return { grouped, flatList };
}

async function computeInventoryMismatches(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  scopedWarehouseIds: string[] | null
) {
  let whQuery = supabase
    .from('warehouses')
    .select('id, name, code')
    .order('name', { ascending: true });

  if (scopedWarehouseIds && scopedWarehouseIds.length > 0) {
    whQuery = whQuery.in('id', scopedWarehouseIds);
  }

  const [
    { data: warehouses, error: whErr },
    { data: rawProducts, error: prodErr },
    invRows,
    txnRows,
  ] = await Promise.all([
    whQuery,
    supabase.from('products').select('*'),
    fetchAllInventoryRows(supabase, scopedWarehouseIds),
    fetchAllInventoryTransactions(supabase, scopedWarehouseIds),
  ]);

  if (whErr) throw whErr;
  if (prodErr) throw prodErr;

  const whById = new Map<string, { id: string; name: string; code: string | null }>();
  for (const w of warehouses || []) {
    whById.set(String(w.id), {
      id: String(w.id),
      name: w.name || 'Unknown WH',
      code: w.code || null,
    });
  }

  const prodById = new Map<
    string,
    {
      id: string;
      name: string;
      code: string | null;
      unit_type: string | null;
      product_type: string | null;
      sort_order: number;
    }
  >();
  for (const p of rawProducts || []) {
    prodById.set(String(p.id), {
      id: String(p.id),
      name: p.name || 'Unknown Product',
      code: p.code || null,
      unit_type: p.unit_type || null,
      product_type: p.product_type || null,
      sort_order: getProductCatalogOrder(p),
    });
  }

  const ledgerMap = new Map<
    string,
    {
      whId: string;
      prodId: string;
      balance: number;
      inTotal: number;
      outTotal: number;
      txCount: number;
    }
  >();

  for (const t of txnRows) {
    const whId = String(t.warehouse_id || '').trim();
    const prodId = String(t.product_id || '').trim();
    if (!whId || !prodId) continue;

    const txType = String(t.transaction_type || '').trim().toUpperCase();
    const qty = Number(t.quantity) || 0;
    let delta = 0;

    if (txType === 'IN' || txType === 'RECEIVE') delta = qty;
    else if (txType === 'OUT' || txType === 'DAMAGE') delta = -qty;

    const key = `${whId}__${prodId}`;
    let rec = ledgerMap.get(key);
    if (!rec) {
      rec = { whId, prodId, balance: 0, inTotal: 0, outTotal: 0, txCount: 0 };
      ledgerMap.set(key, rec);
    }
    rec.txCount += 1;
    if (delta > 0) {
      rec.balance += delta;
      rec.inTotal += delta;
    } else if (delta < 0) {
      rec.balance += delta;
      rec.outTotal += Math.abs(delta);
    }
  }

  const invMap = new Map<
    string,
    { whId: string; prodId: string; totalQty: number; rowIds: string[] }
  >();

  for (const r of invRows) {
    const whId = String(r.warehouse_id || '').trim();
    const prodId = String(r.product_id || '').trim();
    if (!whId || !prodId) continue;

    const key = `${whId}__${prodId}`;
    let rec = invMap.get(key);
    if (!rec) {
      rec = { whId, prodId, totalQty: 0, rowIds: [] };
      invMap.set(key, rec);
    }
    rec.totalQty += Number(r.quantity) || 0;
    if (r.id) rec.rowIds.push(String(r.id));
  }

  const allKeys = new Set<string>([...ledgerMap.keys(), ...invMap.keys()]);
  const mismatches: MismatchItem[] = [];

  for (const key of allKeys) {
    const led = ledgerMap.get(key);
    const inv = invMap.get(key);
    const whId = led?.whId || inv?.whId || '';
    const prodId = led?.prodId || inv?.prodId || '';
    if (!whId || !prodId) continue;

    const ledgerQty = Math.round(led?.balance || 0);
    const invQty = Math.round(inv?.totalQty || 0);
    const rowIds = inv?.rowIds || [];
    const hasDuplicates = rowIds.length > 1;

    if (ledgerQty === invQty && !hasDuplicates) continue;

    const wh = whById.get(whId);
    const prod = prodById.get(prodId);

    let actionType: MismatchItem['action_type'] = 'update';
    if (rowIds.length === 0) actionType = 'insert';
    else if (hasDuplicates) actionType = 'dedupe';
    else if (ledgerQty === 0) actionType = 'zero_out';

    mismatches.push({
      key,
      warehouse_id: whId,
      warehouse_name: wh?.name || 'Unknown Warehouse',
      warehouse_code: wh?.code || null,
      product_id: prodId,
      product_name: prod?.name || 'Unknown Product',
      product_code: prod?.code || null,
      product_type: prod?.product_type || null,
      unit_type: prod?.unit_type || 'pcs',
      sort_order: prod?.sort_order || 0,
      inventory_qty: invQty,
      ledger_qty: ledgerQty,
      difference: ledgerQty - invQty,
      in_total: Math.round(led?.inTotal || 0),
      out_total: Math.round(led?.outTotal || 0),
      tx_count: led?.txCount || 0,
      action_type: actionType,
      duplicate_row_count: hasDuplicates ? rowIds.length - 1 : 0,
      inv_row_ids: rowIds,
    });
  }

  mismatches.sort((a, b) => {
    const wCmp = a.warehouse_name.localeCompare(b.warehouse_name);
    if (wCmp !== 0) return wCmp;
    const seqA = a.sort_order || 0;
    const seqB = b.sort_order || 0;
    if (seqA !== seqB) {
      if (seqA <= 0) return 1;
      if (seqB <= 0) return -1;
      return seqA - seqB;
    }
    return a.product_name.localeCompare(b.product_name);
  });

  return {
    checked_pairs: allKeys.size,
    total_transactions_scanned: txnRows.length,
    mismatches,
  };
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
    const mode = (req.nextUrl.searchParams.get('mode') || '').trim();

    // মোড ১: নির্দিষ্ট Warehouse + Product-এর সব লেনদেন (Optional asOfDate সাপোর্টসহ)
    if (mode === 'transactions') {
      const warehouseId = (req.nextUrl.searchParams.get('warehouseId') || '').trim();
      const productId = (req.nextUrl.searchParams.get('productId') || '').trim();
      const asOfDate = (req.nextUrl.searchParams.get('asOfDate') || '').split('T')[0].trim();

      if (!warehouseId || !productId) {
        return NextResponse.json(
          { error: 'Warehouse ID and Product ID are required.' },
          { status: 400 }
        );
      }
      if (!auth.isSuperAdmin && !auth.assignedWhIds.includes(warehouseId)) {
        return NextResponse.json(
          { error: 'You are not authorized to view transactions for this warehouse.' },
          { status: 403 }
        );
      }

      const validAsOf = /^\d{4}-\d{2}-\d{2}$/.test(asOfDate) ? asOfDate : null;
      const rawTxns = await fetchAllInventoryTransactions(
        supabase,
        [warehouseId],
        productId,
        validAsOf ? gmt6EndOfDayIso(validAsOf) : null
      );
      const { grouped } = await enrichTransactionsList(supabase, rawTxns);
      let list = grouped.get(`${warehouseId}__${productId}`) || [];
      if (validAsOf) {
        list = list.filter((t) => !t.tx_date_gmt6 || t.tx_date_gmt6 <= validAsOf);
      }

      const totalIn = list.reduce((s, t) => s + (t.direction === 'IN' ? t.quantity : 0), 0);
      const totalOut = list.reduce((s, t) => s + (t.direction === 'OUT' ? t.quantity : 0), 0);

      return NextResponse.json(
        {
          ok: true,
          transactions: list,
          summary: {
            count: list.length,
            total_in: totalIn,
            total_out: totalOut,
            net_balance: totalIn - totalOut,
          },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // মোড ২: ট্যাব ১ — সম্পূর্ণ Transaction History Hub
    if (mode === 'all_transactions') {
      if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
        return NextResponse.json(
          {
            ok: true,
            transactions: [],
            summary: { total_count: 0, total_in: 0, total_out: 0, net_change: 0 },
          },
          { headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      const fromDate = (req.nextUrl.searchParams.get('fromDate') || '').split('T')[0].trim();
      const toDate = (req.nextUrl.searchParams.get('toDate') || '').split('T')[0].trim();
      const scopedWhIds = auth.isSuperAdmin ? null : auth.assignedWhIds;

      const rawTxns = await fetchAllInventoryTransactions(supabase, scopedWhIds);
      const { flatList } = await enrichTransactionsList(supabase, rawTxns);

      const dateScoped = flatList.filter((t) => {
        if (fromDate && t.tx_date_gmt6 && t.tx_date_gmt6 < fromDate) return false;
        if (toDate && t.tx_date_gmt6 && t.tx_date_gmt6 > toDate) return false;
        return true;
      });

      const totalIn = dateScoped.reduce((s, t) => s + (t.direction === 'IN' ? t.quantity : 0), 0);
      const totalOut = dateScoped.reduce((s, t) => s + (t.direction === 'OUT' ? t.quantity : 0), 0);

      return NextResponse.json(
        {
          ok: true,
          transactions: dateScoped,
          summary: {
            total_count: dateScoped.length,
            total_in: totalIn,
            total_out: totalOut,
            net_change: totalIn - totalOut,
          },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // মোড ৩: ট্যাব ২ — Current Stock (Today Live) অথবা যেকোনো পূর্বের তারিখের Historical Closing Stock
    const todayGmt6 = getTodayGmt6();
    const monthStartGmt6 = todayGmt6 ? `${todayGmt6.slice(0, 7)}-01` : '';
    const rawStockDate = (req.nextUrl.searchParams.get('stockDate') || '').split('T')[0].trim();
    const effectiveStockDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStockDate) ? rawStockDate : todayGmt6;
    const isHistorical = Boolean(todayGmt6 && effectiveStockDate && effectiveStockDate < todayGmt6);

    if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          today_gmt6: todayGmt6,
          month_start_gmt6: monthStartGmt6,
          stock_date: effectiveStockDate,
          is_historical: isHistorical,
          is_super_admin: false,
          no_wh_assigned: true,
          warehouses: [],
          distribution_points: [],
          manifest_types: [],
          partners: [],
          inventory: [],
          summary: {
            total_unique_items: 0,
            total_units: 0,
            low_stock_count: 0,
            warehouse_count: 0,
          },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const scopedWhIds = auth.isSuperAdmin ? null : auth.assignedWhIds;

    let whQuery = supabase
      .from('warehouses')
      .select('id, name, code')
      .order('name', { ascending: true });

    if (!auth.isSuperAdmin) {
      whQuery = whQuery.in('id', auth.assignedWhIds);
    }

    const [
      { data: warehouses, error: whErr },
      { data: rawProducts, error: prodErr },
      { data: allDps, error: dpErr },
      { data: manifestTypes },
      { data: partners },
    ] = await Promise.all([
      whQuery,
      supabase.from('products').select('*'),
      supabase
        .from('distribution_points')
        .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifest_types')
        .select('id, name, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
    ]);

    if (whErr) throw whErr;
    if (prodErr) throw prodErr;
    if (dpErr) throw dpErr;

    const allowedWhSet = new Set((warehouses || []).map((w: any) => String(w.id)));
    const scopedDps = (allDps || []).filter((d: any) => {
      if (auth.isSuperAdmin) return true;
      return (
        (d.lpg_warehouse_id && allowedWhSet.has(String(d.lpg_warehouse_id))) ||
        (d.nfi_warehouse_id && allowedWhSet.has(String(d.nfi_warehouse_id)))
      );
    });

    const whById = new Map<string, { id: string; name: string; code: string | null }>();
    for (const w of warehouses || []) {
      whById.set(String(w.id), { id: String(w.id), name: w.name, code: w.code || null });
    }

    const prodById = new Map<
      string,
      {
        id: string;
        name: string;
        code: string | null;
        unit_type: string | null;
        product_type: string | null;
        sort_order: number;
      }
    >();
    for (const p of rawProducts || []) {
      prodById.set(String(p.id), {
        id: String(p.id),
        name: p.name || 'Unknown Product',
        code: p.code || null,
        unit_type: p.unit_type || null,
        product_type: p.product_type || null,
        sort_order: getProductCatalogOrder(p),
      });
    }

    let enrichedInventory: any[] = [];

    if (!isHistorical) {
      // লাইভ স্টক (আজকের তারিখ বা ভবিষ্যৎ)
      let invQuery = supabase
        .from('inventory')
        .select('id, warehouse_id, product_id, quantity, last_updated')
        .gt('quantity', 0);
      if (!auth.isSuperAdmin) {
        invQuery = invQuery.in('warehouse_id', auth.assignedWhIds);
      }
      const { data: invRows, error: invErr } = await invQuery;
      if (invErr) throw invErr;

      enrichedInventory = (invRows || []).map((row: any) => ({
        id: row.id,
        warehouse_id: String(row.warehouse_id),
        product_id: String(row.product_id),
        quantity: Number(row.quantity) || 0,
        last_updated: row.last_updated || null,
        warehouses: whById.get(String(row.warehouse_id)) || null,
        products: prodById.get(String(row.product_id)) || null,
      }));
    } else {
      // পূর্বের যেকোনো তারিখের Closing Stock (inventory_transactions লেজার থেকে নির্ভুল হিসাব)
      const txRows = await fetchAllInventoryTransactions(
        supabase,
        scopedWhIds,
        null,
        gmt6EndOfDayIso(effectiveStockDate)
      );

      const balMap = new Map<
        string,
        { whId: string; prodId: string; qty: number; lastUpdated: string | null }
      >();

      for (const t of txRows) {
        const txDate = toGmt6DateKey(t.created_at);
        if (txDate && txDate > effectiveStockDate) continue;

        const whId = String(t.warehouse_id || '').trim();
        const prodId = String(t.product_id || '').trim();
        if (!whId || !prodId) continue;

        const txType = String(t.transaction_type || '').trim().toUpperCase();
        const q = Math.abs(Number(t.quantity) || 0);
        let delta = 0;
        if (txType === 'IN' || txType === 'RECEIVE') delta = q;
        else if (txType === 'OUT' || txType === 'DAMAGE') delta = -q;
        else continue;

        const key = `${whId}__${prodId}`;
        const cur = balMap.get(key) || { whId, prodId, qty: 0, lastUpdated: null };
        cur.qty += delta;
        if (t.created_at && (!cur.lastUpdated || String(t.created_at) > cur.lastUpdated)) {
          cur.lastUpdated = String(t.created_at);
        }
        balMap.set(key, cur);
      }

      for (const rec of balMap.values()) {
        const roundedQty = Math.round(rec.qty);
        if (roundedQty === 0) continue;
        enrichedInventory.push({
          id: `hist_${rec.whId}_${rec.prodId}_${effectiveStockDate}`,
          warehouse_id: rec.whId,
          product_id: rec.prodId,
          quantity: roundedQty,
          last_updated: rec.lastUpdated,
          warehouses: whById.get(rec.whId) || null,
          products: prodById.get(rec.prodId) || null,
        });
      }
    }

    enrichedInventory.sort((a, b) => {
      const seqA = a.products?.sort_order || 0;
      const seqB = b.products?.sort_order || 0;
      if (seqA !== seqB) {
        if (seqA <= 0) return 1;
        if (seqB <= 0) return -1;
        return seqA - seqB;
      }
      const pCmp = (a.products?.name || '').localeCompare(b.products?.name || '');
      if (pCmp !== 0) return pCmp;
      return (a.warehouses?.name || '').localeCompare(b.warehouses?.name || '');
    });

    const totalUnits = enrichedInventory.reduce((sum, r) => sum + r.quantity, 0);
    const lowStockCount = enrichedInventory.filter((r) => r.quantity < 10).length;

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        month_start_gmt6: monthStartGmt6,
        stock_date: effectiveStockDate,
        is_historical: isHistorical,
        is_super_admin: auth.isSuperAdmin,
        no_wh_assigned: false,
        warehouses: warehouses || [],
        distribution_points: scopedDps,
        manifest_types: manifestTypes || [],
        partners: partners || [],
        inventory: enrichedInventory,
        summary: {
          total_unique_items: enrichedInventory.length,
          total_units: totalUnits,
          low_stock_count: lowStockCount,
          warehouse_count: (warehouses || []).length,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load warehouse stock.' },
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

    if (!auth.isSuperAdmin && auth.assignedWhIds.length === 0) {
      return NextResponse.json(
        { error: 'No warehouse assigned to your account.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    const requestedWhId = String(payload?.warehouse_id || '').trim();
    let scopedWarehouseIds: string[] | null = auth.isSuperAdmin ? null : auth.assignedWhIds;

    if (requestedWhId) {
      if (!auth.isSuperAdmin && !auth.assignedWhIds.includes(requestedWhId)) {
        return NextResponse.json(
          { error: 'You are not authorized to access this warehouse.' },
          { status: 403 }
        );
      }
      scopedWarehouseIds = [requestedWhId];
    }

    // ১. Excel/PDF এক্সপোর্টের জন্য সব সিলেক্টেড আইটেমের লেনদেন একসাথে লোড (Optional as_of_date সাপোর্টসহ)
    if (action === 'get_bulk_transactions') {
      const requestedKeys: string[] = Array.isArray(payload?.keys)
        ? payload.keys.map((k: any) => String(k || '').trim()).filter(Boolean)
        : [];
      const keySet = requestedKeys.length > 0 ? new Set(requestedKeys) : null;
      const asOfRaw = String(payload?.as_of_date || '').split('T')[0].trim();
      const validAsOf = /^\d{4}-\d{2}-\d{2}$/.test(asOfRaw) ? asOfRaw : null;

      const rawTxns = await fetchAllInventoryTransactions(
        supabase,
        scopedWarehouseIds,
        null,
        validAsOf ? gmt6EndOfDayIso(validAsOf) : null
      );
      const { grouped } = await enrichTransactionsList(supabase, rawTxns);

      const transactionsByKey: Record<string, EnrichedStockTransaction[]> = {};
      for (const [k, list] of grouped.entries()) {
        if (keySet && !keySet.has(k)) continue;
        transactionsByKey[k] = validAsOf
          ? list.filter((t) => !t.tx_date_gmt6 || t.tx_date_gmt6 <= validAsOf)
          : list;
      }

      return NextResponse.json(
        { ok: true, transactions_by_key: transactionsByKey },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // ২. চেক মিসম্যাচ (Common Master Password সুরক্ষিত — শুধু প্রিভিউ, ডেটাবেজে পরিবর্তন করে না)
    if (action === 'check_mismatch') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Reconciliation access denied.' },
          { status: 403 }
        );
      }

      const result = await computeInventoryMismatches(supabase, scopedWarehouseIds);
      const totalAbsDiff = result.mismatches.reduce((s, m) => s + Math.abs(m.difference), 0);

      return NextResponse.json(
        {
          ok: true,
          checked_at_gmt6: getGmt6NowDisplay(),
          checked_pairs: result.checked_pairs,
          total_transactions_scanned: result.total_transactions_scanned,
          mismatch_count: result.mismatches.length,
          total_abs_diff: totalAbsDiff,
          mismatches: result.mismatches.map(({ inv_row_ids: _omit, ...rest }) => rest),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // ৩. কনফার্মড অ্যাডজাস্ট (Common Master Password বাধ্যতামূলক)
    if (action === 'adjust_mismatch') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Inventory adjustment blocked.' },
          { status: 403 }
        );
      }

      const selectedKeys: string[] = Array.isArray(payload?.selected_keys)
        ? payload.selected_keys.map((k: any) => String(k || '').trim()).filter(Boolean)
        : [];
      const selectedKeySet = selectedKeys.length > 0 ? new Set(selectedKeys) : null;

      const { mismatches } = await computeInventoryMismatches(supabase, scopedWarehouseIds);
      const targets = selectedKeySet
        ? mismatches.filter((m) => selectedKeySet.has(m.key))
        : mismatches;

      if (targets.length === 0) {
        return NextResponse.json({
          ok: true,
          adjusted_count: 0,
          inserted_count: 0,
          updated_count: 0,
          deduped_count: 0,
          message: 'No inventory mismatches found to adjust. Inventory already matches the ledger!',
        });
      }

      const nowIso = new Date().toISOString();
      let insertedCount = 0;
      let updatedCount = 0;
      let dedupedCount = 0;

      for (const item of targets) {
        if (item.inv_row_ids.length === 0) {
          if (item.ledger_qty !== 0) {
            const { error: insErr } = await supabase.from('inventory').insert([
              {
                warehouse_id: item.warehouse_id,
                product_id: item.product_id,
                quantity: item.ledger_qty,
                last_updated: nowIso,
              },
            ]);
            if (insErr) throw insErr;
            insertedCount += 1;
          }
        } else {
          const primaryId = item.inv_row_ids[0];
          const extraIds = item.inv_row_ids.slice(1);

          const { error: updErr } = await supabase
            .from('inventory')
            .update({
              quantity: item.ledger_qty,
              last_updated: nowIso,
            })
            .eq('id', primaryId);
          if (updErr) throw updErr;
          updatedCount += 1;

          if (extraIds.length > 0) {
            const { error: delErr } = await supabase
              .from('inventory')
              .delete()
              .in('id', extraIds);
            if (delErr) throw delErr;
            dedupedCount += extraIds.length;
          }
        }
      }

      const adjustedTotal = insertedCount + updatedCount;
      return NextResponse.json({
        ok: true,
        adjusted_count: adjustedTotal,
        inserted_count: insertedCount,
        updated_count: updatedCount,
        deduped_count: dedupedCount,
        message: `Inventory reconciled successfully! Updated ${updatedCount}, inserted ${insertedCount}${
          dedupedCount > 0 ? `, cleaned ${dedupedCount} duplicate row(s)` : ''
        } to match transaction ledger 100%.`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Inventory operation failed.' },
      { status: 500 }
    );
  }
}