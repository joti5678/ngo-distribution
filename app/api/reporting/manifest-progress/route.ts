import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

const GLOBAL_SETTINGS_ID = 'manifest_progress_report';

type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

function isValidHhCalcMode(val: any): val is HhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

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

  const isoMatch = s.match(/^(\d{4})-(\d{1,2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`;

  const wordMatch = s.match(/^([A-Za-z]+)[\s-]+(\d{4})$/);
  if (wordMatch) {
    const mNum = MONTH_NAME_TO_NUM[wordMatch[1].toLowerCase()];
    if (mNum) return `${wordMatch[2]}-${mNum}`;
  }

  const revWordMatch = s.match(/^(\d{4})[\s-]+([A-Za-z]+)$/);
  if (revWordMatch) {
    const mNum = MONTH_NAME_TO_NUM[revWordMatch[2].toLowerCase()];
    if (mNum) return `${revWordMatch[1]}-${mNum}`;
  }

  const slashMatch = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (slashMatch) return `${slashMatch[2]}-${slashMatch[1].padStart(2, '0')}`;

  return '';
}

function formatAchievementPct(achieved: number, target: number): string {
  if (target > 0) return `${((achieved / target) * 100).toFixed(2)}%`;
  if (achieved > 0) return '100.00%';
  return '0.00%';
}

function isRefillSectionType(val?: string | null): boolean {
  return String(val || '').toLowerCase().includes('refill');
}

// নির্বাচিত ডেট রেঞ্জ [fromDate, toDate]-এর মধ্যে ম্যানিফেস্টটি অ্যাক্টিভ কি না যাচাই
function isManifestActiveInRange(m: any, fromDate: string, toDate: string): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;

  const statusLow = String(m.status || '').trim().toLowerCase();
  if (statusLow === 'hold') return false;

  const vf = m.valid_from ? String(m.valid_from).split('T')[0].trim() : '';
  const vt = m.valid_to ? String(m.valid_to).split('T')[0].trim() : '';

  if (vf && vt) return vf <= toDate && vt >= fromDate;
  if (vt) return vt >= fromDate;
  if (vf) return vf <= toDate;

  if (statusLow === 'inactive') return false;
  return Boolean(m.is_active ?? statusLow === 'active');
}

function resolveManifestHhMode(m: any, typeHhModeMap: Map<string, HhCalcMode>): HhCalcMode {
  if (isValidHhCalcMode(m?.hh_calc_mode)) return m.hh_calc_mode;
  const tKey = String(m?.manifest_type || '').trim().toLowerCase();
  return typeHhModeMap.get(tKey) || 'sum_item_hh';
}

// মাস্টার ম্যানিফেস্ট টার্গেট (GDT বা ম্যানুয়াল target_total অগ্রাধিকার, না থাকলে লেগ্যাসি ফলব্যাক)
function getManifestTargetHh(m: any, hhMode: HhCalcMode): number {
  const masterTarget = Math.max(0, Number(m?.target_total) || 0);
  if (masterTarget > 0) return masterTarget;

  const directLegacy = Math.max(
    0,
    Number(m?.target_hh ?? m?.total_hh ?? m?.beneficiary_count ?? m?.total_beneficiaries ?? 0) || 0
  );
  if (directLegacy > 0) return directLegacy;

  const items = Array.isArray(m?.manifest_items) ? m.manifest_items : [];
  if (items.length === 0) return 0;

  if (hhMode === 'sum_item_hh') {
    return items.reduce((sum: number, mi: any) => sum + Math.max(0, Number(mi.target_qty) || 0), 0);
  }
  return items.reduce(
    (mx: number, mi: any) => Math.max(mx, Math.max(0, Number(mi.target_qty) || 0)),
    0
  );
}

// প্রতি (distribution_id, manifest_id) সাবমিশনে manifest_total_hh একবার করে যোগ (ডিডুপ্লিকেটেড + লেগ্যাসি ফলব্যাক)
function computeDedupManifestHh(
  distributions: any[],
  activeManifestIds: Set<string>,
  manifestHhModeMap: Map<string, HhCalcMode>,
  typeHhModeMap: Map<string, HhCalcMode>
): number {
  if (activeManifestIds.size === 0 || distributions.length === 0) return 0;

  const grouped = new Map<
    string,
    {
      manifestId: string;
      manifestType: string;
      manifestHhModeOverride: any;
      explicitManifestHh: number | null;
      itemHhs: number[];
    }
  >();

  for (const d of distributions) {
    for (const di of d.distribution_items || []) {
      const mId = String(di.manifest_id || di.manifests?.id || '').trim();
      if (!mId || !activeManifestIds.has(mId)) continue;

      const groupKey = `${d.id}__${mId}`;
      let grp = grouped.get(groupKey);
      if (!grp) {
        grp = {
          manifestId: mId,
          manifestType: String(di.manifests?.manifest_type || '').trim(),
          manifestHhModeOverride: di.manifests?.hh_calc_mode,
          explicitManifestHh: null,
          itemHhs: [],
        };
        grouped.set(groupKey, grp);
      }

      if (di.manifest_total_hh !== null && di.manifest_total_hh !== undefined) {
        const parsedExplicit = Number(di.manifest_total_hh);
        if (Number.isFinite(parsedExplicit) && parsedExplicit > 0) {
          grp.explicitManifestHh =
            grp.explicitManifestHh === null
              ? parsedExplicit
              : Math.max(grp.explicitManifestHh, parsedExplicit);
        }
      }

      const hhVal = Number(di.total_hh) || 0;
      const qtyVal = Number(di.quantity) || 0;
      const candidate = hhVal > 0 ? hhVal : qtyVal;
      if (candidate > 0) {
        grp.itemHhs.push(candidate);
      }
    }
  }

  let totalHh = 0;
  for (const grp of grouped.values()) {
    if (grp.explicitManifestHh !== null && grp.explicitManifestHh > 0) {
      totalHh += grp.explicitManifestHh;
      continue;
    }

    if (grp.itemHhs.length === 0) continue;
    const hhMode: HhCalcMode =
      manifestHhModeMap.get(grp.manifestId) ||
      (isValidHhCalcMode(grp.manifestHhModeOverride)
        ? grp.manifestHhModeOverride
        : typeHhModeMap.get(grp.manifestType.toLowerCase()) || 'sum_item_hh');

    if (hhMode === 'sum_item_hh') {
      totalHh += grp.itemHhs.reduce((s, v) => s + v, 0);
    } else {
      totalHh += grp.itemHhs.reduce((mx, v) => Math.max(mx, v), 0);
    }
  }

  return totalHh;
}

// ৭-কলামের পূর্ণাঙ্গ মেট্রিক্স হিসাব (#1 থেকে #7)
function computeSevenColMetrics(
  activeManifests: any[],
  dpPastDist: any[],
  dpRangeDist: any[],
  typeHhModeMap: Map<string, HhCalcMode>
) {
  const activeManifestIds = new Set<string>();
  const manifestHhModeMap = new Map<string, HhCalcMode>();
  let totalManifestTarget = 0;

  for (const m of activeManifests) {
    const mId = String(m.id);
    if (activeManifestIds.has(mId)) continue;
    activeManifestIds.add(mId);

    const hhMode = resolveManifestHhMode(m, typeHhModeMap);
    manifestHhModeMap.set(mId, hhMode);
    totalManifestTarget += getManifestTargetHh(m, hhMode);
  }

  const prevDistributed = computeDedupManifestHh(
    dpPastDist,
    activeManifestIds,
    manifestHhModeMap,
    typeHhModeMap
  );
  const rangeAchieved = computeDedupManifestHh(
    dpRangeDist,
    activeManifestIds,
    manifestHhModeMap,
    typeHhModeMap
  );
  const totalDistributed = prevDistributed + rangeAchieved;
  const totalPct = formatAchievementPct(totalDistributed, totalManifestTarget);
  const rangeTarget = Math.max(0, totalManifestTarget - prevDistributed);
  const rangePct = formatAchievementPct(rangeAchieved, rangeTarget);

  return {
    totalManifestTarget,
    totalDistributed,
    totalPct,
    prevDistributed,
    rangeTarget,
    rangeAchieved,
    rangePct,
  };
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
        'id, distribution_point_id, distribution_date, distribution_items(quantity, total_hh, manifest_total_hh, manifest_id, products(name), manifests(id, title, manifest_type, hh_calc_mode))'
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
      supabase
        .from('manifest_types')
        .select('name, hh_calc_mode')
        .order('sort_order', { ascending: true }),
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

    // ৩. রিপোর্ট জেনারেট (সার্ভার-সাইড ৭-কলাম + LPG Refill ৩-কলাম হিসাব)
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

      const [dpRowsRes, typeRowsRes, distData, pastDistData, mnfData, refillTargets, backlogRes] =
        await Promise.all([
          supabase
            .from('distribution_points')
            .select('id, name, code, sort_order')
            .in('id', selectedDpIds)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true }),
          supabase.from('manifest_types').select('name, hh_calc_mode'),
          fetchAllDistributions(supabase, selectedDpIds, 'range', fromDate, toDate),
          fetchAllDistributions(supabase, selectedDpIds, 'past', fromDate, toDate),
          fetchAllManifests(supabase, selectedDpIds),
          fetchAllLpgRefillTargets(supabase, selectedDpIds, fromDate, toDate),
          supabase.from('lpg_monthly_backlogs').select('*').in('dp_id', selectedDpIds),
        ]);

      if (dpRowsRes.error) throw dpRowsRes.error;
      const tabDps = dpRowsRes.data || [];

      const typeHhModeMap = new Map<string, HhCalcMode>();
      for (const t of typeRowsRes.data || []) {
        if (t.name && isValidHhCalcMode(t.hh_calc_mode)) {
          typeHhModeMap.set(String(t.name).trim().toLowerCase(), t.hh_calc_mode);
        }
      }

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
        const allowedTypeSet = new Set(mTypes.map((t) => String(t).trim().toLowerCase()));

        const tabRows = tabDps.map((dp: any, index: number) => {
          const rowData: Record<string, any> = {
            sl: index + 1,
            dp_id: dp.id,
            dp_name: dp.name,
            dp_code: dp.code || '',
          };

          const dpRangeDist = distData.filter((d) => d.distribution_point_id === dp.id);
          const dpPastDist = pastDistData.filter((d) => d.distribution_point_id === dp.id);

          // রেঞ্জের ভেতর যেসব ম্যানিফেস্টে ডিস্ট্রিবিউশন হয়েছে তাদের ID সংগ্রহ
          const rangeDistManifestIds = new Set<string>();
          for (const d of dpRangeDist) {
            for (const di of d.distribution_items || []) {
              const mId = String(di.manifest_id || di.manifests?.id || '').trim();
              if (mId) rangeDistManifestIds.add(mId);
            }
          }

          // এই DP ও ট্যাবের টাইপ অনুযায়ী অ্যাক্টিভ (বা রেঞ্জে ডিস্ট্রিবিউটেড) ম্যানিফেস্টসমূহ
          const dpTabManifests = mnfData.filter((m) => {
            if (m.distribution_point_id !== dp.id) return false;
            const mTypeLower = String(m.manifest_type || '').trim().toLowerCase();
            if (allowedTypeSet.size > 0 && !allowedTypeSet.has(mTypeLower)) return false;
            return (
              isManifestActiveInRange(m, fromDate, toDate) ||
              rangeDistManifestIds.has(String(m.id))
            );
          });

          const collectManifestNames = (manifestList: any[], extraDistItems: any[] = []): string => {
            const names = new Set<string>();
            for (const m of manifestList) {
              if (m?.title) names.add(String(m.title).trim());
            }
            for (const di of extraDistItems) {
              if (di?.manifests?.title) names.add(String(di.manifests.title).trim());
            }
            return Array.from(names).join(', ');
          };

          // ================= STANDARD LAYOUT =================
          if (tab.layout === 'STANDARD') {
            const usedManifestsForNames: any[] = [];

            for (const sec of tab.sections || []) {
              const secTypeLower = String(sec.type || '').trim().toLowerCase();
              const isRefill = isRefillSectionType(sec.type || sec.title);

              if (isRefill) {
                const secDistItems = dpRangeDist
                  .flatMap((d) => d.distribution_items || [])
                  .filter(
                    (di: any) =>
                      String(di.manifests?.manifest_type || '').trim().toLowerCase() ===
                      secTypeLower
                  );
                const secAchieved = secDistItems.reduce(
                  (sum, item: any) => sum + (Number(item.quantity) || 0),
                  0
                );
                const secDailyTarget = refillTargets
                  .filter((r: any) => String(r.dp_id) === String(dp.id))
                  .reduce(
                    (sum, r: any) =>
                      sum + Math.max(0, Number(r.final_target ?? r.target_quantity ?? 0) || 0),
                    0
                  );
                const secMonthlyBacklog = backlogByDpId.get(String(dp.id)) || 0;
                const secTarget = secDailyTarget + secMonthlyBacklog;

                rowData[`${sec.id}__is_refill`] = true;
                rowData[`${sec.id}__is_seven_col`] = false;
                rowData[`${sec.id}__daily_target`] = secDailyTarget;
                rowData[`${sec.id}__backlog`] = secMonthlyBacklog;
                rowData[`${sec.id}_Target`] = secTarget;
                rowData[`${sec.id}_Achieved`] = secAchieved;
                rowData[`${sec.id}_Achievement %`] = formatAchievementPct(secAchieved, secTarget);
              } else {
                const secActiveMnfs = dpTabManifests.filter(
                  (m) => String(m.manifest_type || '').trim().toLowerCase() === secTypeLower
                );
                usedManifestsForNames.push(...secActiveMnfs);

                const metrics = computeSevenColMetrics(
                  secActiveMnfs,
                  dpPastDist,
                  dpRangeDist,
                  typeHhModeMap
                );

                rowData[`${sec.id}__is_refill`] = false;
                rowData[`${sec.id}__is_seven_col`] = true;
                rowData[`${sec.id}__total_target`] = metrics.totalManifestTarget;
                rowData[`${sec.id}__total_distributed`] = metrics.totalDistributed;
                rowData[`${sec.id}__total_pct`] = metrics.totalPct;
                rowData[`${sec.id}__prev_distributed`] = metrics.prevDistributed;
                rowData[`${sec.id}__range_target`] = metrics.rangeTarget;
                rowData[`${sec.id}__range_achieved`] = metrics.rangeAchieved;
                rowData[`${sec.id}__range_pct`] = metrics.rangePct;
              }
            }

            const stdDistItems = dpRangeDist
              .flatMap((d) => d.distribution_items || [])
              .filter((di: any) => {
                const tLow = String(di.manifests?.manifest_type || '').trim().toLowerCase();
                return di.manifests && (allowedTypeSet.size === 0 || allowedTypeSet.has(tLow));
              });

            rowData['Manifest Name'] = collectManifestNames(usedManifestsForNames, stdDistItems);
          }

          // ================= CRI LAYOUT (7-COLUMN HH BLOCK + ITEMS) =================
          else if (tab.layout === 'CRI') {
            const criDistItems = dpRangeDist
              .flatMap((d) => d.distribution_items || [])
              .filter((di: any) => {
                const tLow = String(di.manifests?.manifest_type || '').trim().toLowerCase();
                return di.manifests && (allowedTypeSet.size === 0 || allowedTypeSet.has(tLow));
              });

            const metrics = computeSevenColMetrics(
              dpTabManifests,
              dpPastDist,
              dpRangeDist,
              typeHhModeMap
            );

            rowData['cri__total_target'] = metrics.totalManifestTarget;
            rowData['cri__total_distributed'] = metrics.totalDistributed;
            rowData['cri__total_pct'] = metrics.totalPct;
            rowData['cri__prev_distributed'] = metrics.prevDistributed;
            rowData['cri__range_target'] = metrics.rangeTarget;
            rowData['cri__range_achieved'] = metrics.rangeAchieved;
            rowData['cri__range_pct'] = metrics.rangePct;

            for (const itemName of tab.items || []) {
              rowData[itemName] = criDistItems
                .filter((di: any) => di.products?.name === itemName)
                .reduce((sum, di: any) => sum + (Number(di.quantity) || 0), 0);
            }

            rowData['Manifest Name'] = collectManifestNames(dpTabManifests, criDistItems);
          }

          // ================= PRODUCT TARGETS LAYOUT (REGULAR NFI — 7-COLUMN PER SECTION) =================
          else if (tab.layout === 'PRODUCT_TARGETS') {
            const tabDistItems = dpRangeDist
              .flatMap((d) => d.distribution_items || [])
              .filter((di: any) => {
                const tLow = String(di.manifests?.manifest_type || '').trim().toLowerCase();
                return di.manifests && (allowedTypeSet.size === 0 || allowedTypeSet.has(tLow));
              });

            const usedManifestsForNames: any[] = [];

            for (const sec of tab.sections || []) {
              const prodName = String(sec.title || '').trim();
              const prodDistManifestIds = new Set<string>(
                tabDistItems
                  .filter((di: any) => di.products?.name === prodName)
                  .map((di: any) => String(di.manifest_id || di.manifests?.id || '').trim())
                  .filter(Boolean)
              );

              const secActiveMnfs = dpTabManifests.filter((m) => {
                const hasProductInItems = (m.manifest_items || []).some(
                  (mi: any) => mi.products?.name === prodName
                );
                return hasProductInItems || prodDistManifestIds.has(String(m.id));
              });

              usedManifestsForNames.push(...secActiveMnfs);

              const metrics = computeSevenColMetrics(
                secActiveMnfs,
                dpPastDist,
                dpRangeDist,
                typeHhModeMap
              );

              rowData[`${sec.id}__is_seven_col`] = true;
              rowData[`${sec.id}__total_target`] = metrics.totalManifestTarget;
              rowData[`${sec.id}__total_distributed`] = metrics.totalDistributed;
              rowData[`${sec.id}__total_pct`] = metrics.totalPct;
              rowData[`${sec.id}__prev_distributed`] = metrics.prevDistributed;
              rowData[`${sec.id}__range_target`] = metrics.rangeTarget;
              rowData[`${sec.id}__range_achieved`] = metrics.rangeAchieved;
              rowData[`${sec.id}__range_pct`] = metrics.rangePct;
            }

            rowData['Manifest Name'] = collectManifestNames(usedManifestsForNames, tabDistItems);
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