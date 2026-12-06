import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

const GLOBAL_SETTINGS_ID = 'manifest_progress_report';

const MONTH_NAME_TO_NUM: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getMonthsInRange(fromDate: string, toDate: string): Set<string> {
  const months = new Set<string>();
  const [sy, sm] = fromDate.split('-').map(Number);
  const [ey, em] = toDate.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return months;

  const cur = new Date(Date.UTC(sy, sm - 1, 1));
  const end = new Date(Date.UTC(ey, em - 1, 1));
  while (cur <= end) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    months.add(`${y}-${m}`);
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return months;
}

function normalizeMonthKey(raw: any): string {
  const s = String(raw || '').trim();
  if (!s) return '';

  // Format: YYYY-MM or YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`;
  }

  // Format: "Dec 2026", "December 2026", "Dec-2026"
  const wordMatch = s.match(/^([A-Za-z]+)[\s-]+(\d{4})$/);
  if (wordMatch) {
    const mNum = MONTH_NAME_TO_NUM[wordMatch[1].toLowerCase()];
    if (mNum) return `${wordMatch[2]}-${mNum}`;
  }

  // Format: "2026 Dec"
  const revWordMatch = s.match(/^(\d{4})[\s-]+([A-Za-z]+)$/);
  if (revWordMatch) {
    const mNum = MONTH_NAME_TO_NUM[revWordMatch[2].toLowerCase()];
    if (mNum) return `${revWordMatch[1]}-${mNum}`;
  }

  // Format: "12/2026" or "12-2026"
  const slashMatch = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    return `${slashMatch[2]}-${slashMatch[1].padStart(2, '0')}`;
  }

  return '';
}

async function fetchAllDistributions(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  selectedDpIds: string[],
  mode: 'range' | 'past',
  fromDate: string,
  toDate: string
) {
  if (selectedDpIds.length === 0) return [];
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 50000) {
    let q = supabase
      .from('distributions')
      .select(
        'id, distribution_point_id, distribution_date, distribution_items(quantity, total_hh, manifest_id, products(name), manifests(id, title, manifest_type))'
      )
      .in('distribution_point_id', selectedDpIds)
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (mode === 'range') {
      q = q.gte('distribution_date', fromDate).lte('distribution_date', toDate);
    } else {
      q = q.lt('distribution_date', fromDate);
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

async function fetchAllManifests(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  selectedDpIds: string[]
) {
  if (selectedDpIds.length === 0) return [];
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 25000) {
    const { data, error } = await supabase
      .from('manifests')
      .select('*, manifest_items(target_qty, products(name))')
      .in('distribution_point_id', selectedDpIds)
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return rows;
}

async function fetchAllLpgRefillTargets(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  selectedDpIds: string[],
  fromDate: string,
  toDate: string
) {
  if (selectedDpIds.length === 0) return [];
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;

  while (offset < 25000) {
    const { data, error } = await supabase
      .from('lpg_refill_targets')
      .select('*')
      .gte('target_date', fromDate)
      .lte('target_date', toDate)
      .in('dp_id', selectedDpIds)
      .order('target_date', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) break;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  return rows;
}

// একটি নির্দিষ্ট ডিস্ট্রিবিউশন লিস্ট থেকে CRI-এর জন্য সঠিক HH সংখ্যা গণনা
// (বেস প্রোডাক্ট দেওয়া থাকলে ওই প্রোডাক্ট অনুযায়ী, না থাকলে প্রতি ডিস্ট্রিবিউশন+ম্যানিফেস্টে Max HH যোগফল)
function computeCriHhFromDistributions(
  distributions: any[],
  manifestTypes: string[],
  baseTargetProduct?: string
): number {
  const allowedTypes = manifestTypes.length > 0 ? new Set(manifestTypes) : null;
  const cleanBase = String(baseTargetProduct || '').trim();

  if (cleanBase) {
    let total = 0;
    for (const d of distributions) {
      for (const di of d.distribution_items || []) {
        const mType = di.manifests?.manifest_type;
        if (allowedTypes && (!mType || !allowedTypes.has(mType))) continue;
        if (di.products?.name === cleanBase) {
          const hhVal = Number(di.total_hh) || 0;
          const qtyVal = Number(di.quantity) || 0;
          total += hhVal > 0 ? hhVal : qtyVal;
        }
      }
    }
    return total;
  }

  // Auto Max-HH Mode (নতুন ম্যানিফেস্ট অটোমেশন সিস্টেমের মতো প্রতিটি ডিস্ট্রিবিউশন + ম্যানিফেস্টের সর্বোচ্চ HH)
  const hhByDistManifest = new Map<string, number>();
  for (const d of distributions) {
    for (const di of d.distribution_items || []) {
      const mType = di.manifests?.manifest_type;
      if (allowedTypes && (!mType || !allowedTypes.has(mType))) continue;
      const mKey = String(di.manifest_id || di.manifests?.id || di.manifests?.title || 'default');
      const groupKey = `${d.id}__${mKey}`;
      const hhVal = Number(di.total_hh) || 0;
      const qtyVal = Number(di.quantity) || 0;
      const candidate = hhVal > 0 ? hhVal : qtyVal;
      const prev = hhByDistManifest.get(groupKey) || 0;
      if (candidate > prev) hhByDistManifest.set(groupKey, candidate);
    }
  }

  let sum = 0;
  for (const v of hhByDistManifest.values()) sum += v;
  return sum;
}

// একটি DP-র CRI ম্যানিফেস্টগুলো থেকে মোট ম্যানিফেস্ট HH টার্গেট গণনা
function computeCriTotalManifestTarget(
  dpManifests: any[],
  baseTargetProduct?: string
): number {
  const cleanBase = String(baseTargetProduct || '').trim();

  if (cleanBase) {
    return dpManifests
      .flatMap((m) => m.manifest_items || [])
      .filter((mi: any) => mi.products?.name === cleanBase)
      .reduce((sum, mi: any) => sum + (Number(mi.target_qty) || 0), 0);
  }

  // Auto Max-HH Mode: প্রতিটি ম্যানিফেস্টের ডাইরেক্ট টার্গেট HH (যদি থাকে) অথবা তার আইটেমগুলোর max(target_qty) যোগফল
  let totalTarget = 0;
  for (const m of dpManifests) {
    const directHh = Number(
      m.target_hh ?? m.total_hh ?? m.beneficiary_count ?? m.total_beneficiaries ?? 0
    );
    if (directHh > 0) {
      totalTarget += directHh;
    } else {
      const maxItemTarget = (m.manifest_items || []).reduce(
        (mx: number, mi: any) => Math.max(mx, Number(mi.target_qty) || 0),
        0
      );
      totalTarget += maxItemTarget;
    }
  }
  return totalTarget;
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

    const [dpRes, typeRes, prodRes, cfgRes] = await Promise.all([
      supabase
        .from('distribution_points')
        .select('id, name, code, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase.from('manifest_types').select('name').order('sort_order', { ascending: true }),
      supabase
        .from('products')
        .select('id, name, code, unit_type, sort_order')
        .eq('status', 'Active')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('report_builder_settings')
        .select('report_settings')
        .eq('id', GLOBAL_SETTINGS_ID)
        .maybeSingle(),
    ]);

    if (dpRes.error) throw dpRes.error;

    const allDps = dpRes.data || [];
    const validDpIds = new Set(allDps.map((d: any) => String(d.id)));
    const savedCfg = cfgRes.data?.report_settings || {};

    let selectedDpIds: string[] = allDps.map((d: any) => String(d.id));
    if (Array.isArray(savedCfg.selected_dp_ids)) {
      selectedDpIds = savedCfg.selected_dp_ids
        .map((id: any) => String(id))
        .filter((id: string) => validDpIds.has(id));
    }

    let tabs: any[] = [];
    if (Array.isArray(savedCfg.tabs) && savedCfg.tabs.length > 0) {
      tabs = savedCfg.tabs
        .filter((t: any) => t && t.layout !== 'STOCK_SUMMARY')
        .map((t: any) => ({
          id: String(t.id || t.tab_id),
          tab_id: String(t.tab_id || t.id),
          title: String(t.title || 'Untitled Tab'),
          layout:
            t.layout === 'CRI' || t.layout === 'PRODUCT_TARGETS' ? t.layout : 'STANDARD',
          manifestTypes: Array.isArray(t.manifestTypes) ? t.manifestTypes : [],
          sections: Array.isArray(t.sections) ? t.sections : [],
          items: Array.isArray(t.items) ? t.items : [],
          baseTargetProduct: t.baseTargetProduct || '',
        }));
    } else {
      const { data: legacyData } = await supabase
        .from('report_configurations')
        .select('*')
        .order('created_at', { ascending: true });

      if (legacyData && legacyData.length > 0) {
        tabs = legacyData
          .filter((cfg: any) => cfg.layout !== 'STOCK_SUMMARY')
          .map((cfg: any) => ({
            id: String(cfg.tab_id),
            tab_id: String(cfg.tab_id),
            title: String(cfg.title || 'Untitled Tab'),
            layout:
              cfg.layout === 'CRI' || cfg.layout === 'PRODUCT_TARGETS'
                ? cfg.layout
                : 'STANDARD',
            manifestTypes: cfg.manifest_types || [],
            sections: cfg.sections || [],
            items: cfg.items || [],
            baseTargetProduct: cfg.base_target_product || '',
          }));
      }
    }

    if (tabs.length === 0) {
      tabs = [
        {
          id: 'tab-default',
          tab_id: 'tab-default',
          title: 'LPG Regular',
          layout: 'STANDARD',
          manifestTypes: [],
          sections: [],
          items: [],
          baseTargetProduct: '',
        },
      ];
    }

    const todayGmt6 = getTodayGmt6();
    const monthStartGmt6 = `${todayGmt6.slice(0, 7)}-01`;

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        month_start_gmt6: monthStartGmt6,
        distribution_points: allDps,
        manifest_types: (typeRes.data || []).map((t: any) => t.name),
        products: prodRes.data || [],
        tabs,
        selected_dp_ids: selectedDpIds,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load Manifest Progress configuration.' },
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
    const updatedBy = auth.userEmail || auth.userName || 'System';

    // ১. গ্লোবাল ট্যাব ও DP সেটিংস সেভ
    if (action === 'save_settings') {
      const tabs = Array.isArray(payload?.tabs) ? payload.tabs : [];
      const selected_dp_ids = Array.isArray(payload?.selected_dp_ids)
        ? payload.selected_dp_ids.map(String)
        : [];

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: GLOBAL_SETTINGS_ID,
            report_settings: { tabs, selected_dp_ids },
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'Manifest Progress settings saved globally for all users!',
      });
    }

    // ২. ট্যাব ডিলিট (Common Master Password যাচাইসহ)
    if (action === 'delete_tab') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const tabs = Array.isArray(payload?.tabs) ? payload.tabs : [];
      const selected_dp_ids = Array.isArray(payload?.selected_dp_ids)
        ? payload.selected_dp_ids.map(String)
        : [];

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: GLOBAL_SETTINGS_ID,
            report_settings: { tabs, selected_dp_ids },
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Report tab deleted globally.' });
    }

    // ৩. রিপোর্ট জেনারেট (সার্ভার-সাইড সম্পূর্ণ হিসাব)
    if (action === 'generate') {
      const fromDate = String(payload?.from_date || '').split('T')[0].trim();
      const toDate = String(payload?.to_date || '').split('T')[0].trim();
      const selectedDpIds: string[] = Array.isArray(payload?.selected_dp_ids)
        ? payload.selected_dp_ids.map(String).filter(Boolean)
        : [];
      const tabs: any[] = Array.isArray(payload?.tabs) ? payload.tabs : [];

      if (!fromDate || !toDate || toDate < fromDate) {
        return NextResponse.json(
          { error: 'Please select a valid From Date and To Date.' },
          { status: 400 }
        );
      }
      if (selectedDpIds.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one Distribution Point.' },
          { status: 400 }
        );
      }

      const [dpRowsRes, distData, pastDistData, mnfData, refillTargets, backlogRes] =
        await Promise.all([
          supabase
            .from('distribution_points')
            .select('id, name, code, sort_order')
            .in('id', selectedDpIds)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true }),
          fetchAllDistributions(supabase, selectedDpIds, 'range', fromDate, toDate),
          fetchAllDistributions(supabase, selectedDpIds, 'past', fromDate, toDate),
          fetchAllManifests(supabase, selectedDpIds),
          fetchAllLpgRefillTargets(supabase, selectedDpIds, fromDate, toDate),
          supabase.from('lpg_monthly_backlogs').select('*').in('dp_id', selectedDpIds),
        ]);

      if (dpRowsRes.error) throw dpRowsRes.error;
      const tabDps = dpRowsRes.data || [];

      // ডেট রেঞ্জের মধ্যে পড়া মাসগুলোর Monthly Backlog (dp_id অনুযায়ী যোগফল)
      const coveredMonths = getMonthsInRange(fromDate, toDate);
      const backlogByDpId = new Map<string, number>();

      for (const b of backlogRes.data || []) {
        const dpId = String(b.dp_id || b.distribution_point_id || '').trim();
        if (!dpId) continue;
        const mKey = normalizeMonthKey(b.target_month || b.month || b.month_year);
        if (!mKey || !coveredMonths.has(mKey)) continue;
        const qty = Math.max(0, Number(b.backlog_quantity ?? b.backlog_qty ?? 0) || 0);
        backlogByDpId.set(dpId, (backlogByDpId.get(dpId) || 0) + qty);
      }

      const generatedData: Record<string, any[]> = {};

      for (const tab of tabs) {
        const mTypes: string[] = Array.isArray(tab.manifestTypes) ? tab.manifestTypes : [];

        const tabRows = tabDps.map((dp: any, index: number) => {
          const rowData: Record<string, any> = {
            sl: index + 1,
            dp_id: dp.id,
            dp_name: dp.name,
            dp_code: dp.code || '',
          };

          const dpDist = distData.filter((d) => d.distribution_point_id === dp.id);
          const dpPastDist = pastDistData.filter((d) => d.distribution_point_id === dp.id);
          const dpMnf = mnfData.filter(
            (m) =>
              m.distribution_point_id === dp.id &&
              (mTypes.length === 0 || mTypes.includes(m.manifest_type))
          );

          // ================= STANDARD LAYOUT =================
          if (tab.layout === 'STANDARD') {
            for (const sec of tab.sections || []) {
              let secTarget = 0;
              let secDailyTarget = 0;
              let secMonthlyBacklog = 0;
              let isRefillSec = false;

              const secDistItems = dpDist
                .flatMap((d) => d.distribution_items || [])
                .filter((di: any) => di.manifests && di.manifests.manifest_type === sec.type);
              const secAchieved = secDistItems.reduce(
                (sum, item: any) => sum + (Number(item.quantity) || 0),
                0
              );

              if (String(sec.type || '').toLowerCase().includes('refill')) {
                isRefillSec = true;
                secDailyTarget = refillTargets
                  .filter((r: any) => String(r.dp_id) === String(dp.id))
                  .reduce(
                    (sum, r: any) =>
                      sum + Math.max(0, Number(r.final_target ?? r.target_quantity ?? 0) || 0),
                    0
                  );
                secMonthlyBacklog = backlogByDpId.get(String(dp.id)) || 0;
                // আপনার নির্দেশনা অনুযায়ী: মোট মাসের Backlog সরাসরি LPG Refill Target-এ যোগ
                secTarget = secDailyTarget + secMonthlyBacklog;
              } else {
                const secMnfs = dpMnf.filter((m) => m.manifest_type === sec.type);
                const grossTarget = secMnfs
                  .flatMap((m) => m.manifest_items || [])
                  .reduce((sum, item: any) => sum + (Number(item.target_qty) || 0), 0);

                const pastDistItems = dpPastDist
                  .flatMap((d) => d.distribution_items || [])
                  .filter((di: any) => di.manifests && di.manifests.manifest_type === sec.type);
                const pastAchieved = pastDistItems.reduce(
                  (sum, item: any) => sum + (Number(item.quantity) || 0),
                  0
                );

                secTarget = Math.max(0, grossTarget - pastAchieved);
              }

              if (isRefillSec) {
                rowData[`${sec.id}__daily_target`] = secDailyTarget;
                rowData[`${sec.id}__backlog`] = secMonthlyBacklog;
                rowData[`${sec.id}__is_refill`] = true;
              }

              for (const col of sec.columns || []) {
                const lc = String(col).toLowerCase();
                if (lc === 'target') rowData[`${sec.id}_${col}`] = secTarget;
                else if (lc === 'achieved') rowData[`${sec.id}_${col}`] = secAchieved;
                else if (lc.includes('%') || lc.includes('achievement')) {
                  rowData[`${sec.id}_${col}`] =
                    secTarget > 0
                      ? `${((secAchieved / secTarget) * 100).toFixed(2)}%`
                      : secAchieved > 0
                      ? '100.00%'
                      : '0.00%';
                }
              }
            }

            const stdDistItems = dpDist
              .flatMap((d) => d.distribution_items || [])
              .filter(
                (di: any) =>
                  di.manifests &&
                  (mTypes.length === 0 || mTypes.includes(di.manifests.manifest_type))
              );
            const uniqueManifests = Array.from(
              new Set(stdDistItems.map((di: any) => di.manifests?.title).filter(Boolean))
            );
            rowData['Manifest Name'] = uniqueManifests.join(', ');
          }

          // ================= CRI LAYOUT (5-COLUMN HH BREAKDOWN) =================
          else if (tab.layout === 'CRI') {
            const criDistItems = dpDist
              .flatMap((d) => d.distribution_items || [])
              .filter(
                (di: any) =>
                  di.manifests &&
                  (mTypes.length === 0 || mTypes.includes(di.manifests.manifest_type))
              );

            const totalManifestTarget = computeCriTotalManifestTarget(
              dpMnf,
              tab.baseTargetProduct
            );
            const prevDistributedHh = computeCriHhFromDistributions(
              dpPastDist,
              mTypes,
              tab.baseTargetProduct
            );
            const targetHhInRange = Math.max(0, totalManifestTarget - prevDistributedHh);
            const hhCoveredInRange = computeCriHhFromDistributions(
              dpDist,
              mTypes,
              tab.baseTargetProduct
            );

            rowData['Total Manifest Target'] = totalManifestTarget;
            rowData['Prev Distributed HH'] = prevDistributedHh;
            rowData['HH Target'] = targetHhInRange;
            rowData['HH Covered'] = hhCoveredInRange;
            rowData['HH Achievement %'] =
              targetHhInRange > 0
                ? `${((hhCoveredInRange / targetHhInRange) * 100).toFixed(2)}%`
                : hhCoveredInRange > 0
                ? '100.00%'
                : '0.00%';

            for (const itemName of tab.items || []) {
              rowData[itemName] = criDistItems
                .filter((di: any) => di.products?.name === itemName)
                .reduce((sum, di: any) => sum + (Number(di.quantity) || 0), 0);
            }

            const uniqueManifests = Array.from(
              new Set(criDistItems.map((di: any) => di.manifests?.title).filter(Boolean))
            );
            rowData['Manifest Name'] = uniqueManifests.join(', ');
          }

          // ================= PRODUCT TARGETS LAYOUT =================
          else if (tab.layout === 'PRODUCT_TARGETS') {
            const distItems = dpDist
              .flatMap((d) => d.distribution_items || [])
              .filter(
                (di: any) =>
                  di.manifests &&
                  (mTypes.length === 0 || mTypes.includes(di.manifests.manifest_type))
              );
            const pastDistItems = dpPastDist
              .flatMap((d) => d.distribution_items || [])
              .filter(
                (di: any) =>
                  di.manifests &&
                  (mTypes.length === 0 || mTypes.includes(di.manifests.manifest_type))
              );

            for (const sec of tab.sections || []) {
              const prodName = sec.title;
              const grossTarget = dpMnf
                .flatMap((m) => m.manifest_items || [])
                .filter((mi: any) => mi.products?.name === prodName)
                .reduce((sum, item: any) => sum + (Number(item.target_qty) || 0), 0);
              const pastAchieved = pastDistItems
                .filter((di: any) => di.products?.name === prodName)
                .reduce((sum, di: any) => sum + (Number(di.quantity) || 0), 0);

              const prodTarget = Math.max(0, grossTarget - pastAchieved);
              const prodAchieved = distItems
                .filter((di: any) => di.products?.name === prodName)
                .reduce((sum, di: any) => sum + (Number(di.quantity) || 0), 0);

              for (const col of sec.columns || []) {
                const lc = String(col).toLowerCase();
                if (lc === 'target') rowData[`${sec.id}_${col}`] = prodTarget;
                else if (lc === 'achieved') rowData[`${sec.id}_${col}`] = prodAchieved;
                else if (lc.includes('%') || lc.includes('achievement')) {
                  rowData[`${sec.id}_${col}`] =
                    prodTarget > 0
                      ? `${((prodAchieved / prodTarget) * 100).toFixed(2)}%`
                      : prodAchieved > 0
                      ? '100.00%'
                      : '0.00%';
                }
              }
            }

            const uniqueManifests = Array.from(
              new Set(distItems.map((di: any) => di.manifests?.title).filter(Boolean))
            );
            rowData['Manifest Name'] = uniqueManifests.join(', ');
          }

          return rowData;
        });

        generatedData[tab.id] = tabRows;
      }

      return NextResponse.json(
        {
          ok: true,
          report_data: generatedData,
          covered_months: Array.from(coveredMonths),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Manifest Progress report operation failed.' },
      { status: 500 }
    );
  }
}