import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getMonthBounds(year: number, month1To12: number): { start: string; end: string } {
  const mm = String(month1To12).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function formatTargetMonthLabel(isoDate: string): string {
  const [yStr, mStr] = String(isoDate || '').split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return '';
  return `${SHORT_MONTHS[m - 1]} ${y}`;
}

function isLpgRefillItem(item: any): boolean {
  const prod = Array.isArray(item.products) ? item.products[0] : item.products;
  const man = Array.isArray(item.manifests) ? item.manifests[0] : item.manifests;
  const text = `${prod?.name || ''} ${prod?.product_type || ''} ${man?.manifest_type || ''} ${
    man?.title || ''
  }`.toLowerCase();

  if (
    text.includes('pressure cooker') ||
    text.includes('pcrep') ||
    text.includes('stove') ||
    text.includes('regulator') ||
    text.includes('hose')
  ) {
    return false;
  }
  return text.includes('lpg') || text.includes('refill');
}

async function verifyHolidayMasterPassword(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  inputPassword: string
): Promise<boolean> {
  const cleanPwd = String(inputPassword || '');
  if (!cleanPwd) return false;

  const { data, error } = await supabase
    .from('master_passwords')
    .select('password')
    .eq('module_name', 'holiday_settings')
    .maybeSingle();

  if (error || !data?.password) return false;
  return String(data.password) === cleanPwd;
}

async function shiftTargetsSafe(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  hDate: string,
  sDate: string
): Promise<{ shiftedDps: number; totalMoved: number }> {
  if (!hDate || !sDate || hDate === sDate) {
    return { shiftedDps: 0, totalMoved: 0 };
  }

  const [{ data: hTargets, error: hErr }, { data: sTargets, error: sErr }] = await Promise.all([
    supabase.from('lpg_refill_targets').select('*').eq('target_date', hDate),
    supabase.from('lpg_refill_targets').select('*').eq('target_date', sDate),
  ]);

  if (hErr) throw hErr;
  if (sErr) throw sErr;
  if (!hTargets || hTargets.length === 0) {
    return { shiftedDps: 0, totalMoved: 0 };
  }

  const sTargetByDp = new Map<string, any>();
  for (const st of sTargets || []) {
    if (st.dp_id) sTargetByDp.set(String(st.dp_id), st);
  }

  const destMonthLabel = formatTargetMonthLabel(sDate);
  let shiftedDps = 0;
  let totalMoved = 0;

  for (const ht of hTargets) {
    const moveQty = Math.max(0, Number(ht.final_target ?? ht.target_quantity ?? 0) || 0);
    if (moveQty <= 0) continue;

    const existingDest = sTargetByDp.get(String(ht.dp_id));
    if (existingDest) {
      const nextFinal = (Number(existingDest.final_target) || 0) + moveQty;
      const { error: uErr } = await supabase
        .from('lpg_refill_targets')
        .update({ final_target: nextFinal })
        .eq('id', existingDest.id);
      if (uErr) throw uErr;
    } else {
      const { error: iErr } = await supabase.from('lpg_refill_targets').insert([
        {
          target_date: sDate,
          target_month: destMonthLabel || ht.target_month || '',
          dp_id: ht.dp_id,
          pdf_dp_name: ht.pdf_dp_name || '',
          target_quantity: 0,
          final_target: moveQty,
        },
      ]);
      if (iErr) throw iErr;
    }

    const { error: zErr } = await supabase
      .from('lpg_refill_targets')
      .update({ final_target: 0 })
      .eq('id', ht.id);
    if (zErr) throw zErr;

    shiftedDps++;
    totalMoved += moveQty;
  }

  return { shiftedDps, totalMoved };
}

async function revertTargetsSafe(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  hDate: string,
  sDate: string
): Promise<{ revertedDps: number; totalReverted: number }> {
  if (!hDate || !sDate || hDate === sDate) {
    return { revertedDps: 0, totalReverted: 0 };
  }

  const [{ data: hTargets, error: hErr }, { data: sTargets, error: sErr }] = await Promise.all([
    supabase.from('lpg_refill_targets').select('*').eq('target_date', hDate),
    supabase.from('lpg_refill_targets').select('*').eq('target_date', sDate),
  ]);

  if (hErr) throw hErr;
  if (sErr) throw sErr;
  if (!hTargets || hTargets.length === 0) {
    return { revertedDps: 0, totalReverted: 0 };
  }

  const sTargetByDp = new Map<string, any>();
  for (const st of sTargets || []) {
    if (st.dp_id) sTargetByDp.set(String(st.dp_id), st);
  }

  let revertedDps = 0;
  let totalReverted = 0;

  for (const ht of hTargets) {
    const restoreQty = Math.max(0, Number(ht.target_quantity) || 0);
    if (restoreQty <= 0) continue;

    const existingDest = sTargetByDp.get(String(ht.dp_id));
    if (existingDest) {
      const nextFinal = Math.max(0, (Number(existingDest.final_target) || 0) - restoreQty);
      const { error: uErr } = await supabase
        .from('lpg_refill_targets')
        .update({ final_target: nextFinal })
        .eq('id', existingDest.id);
      if (uErr) throw uErr;
    }

    const { error: rErr } = await supabase
      .from('lpg_refill_targets')
      .update({ final_target: restoreQty })
      .eq('id', ht.id);
    if (rErr) throw rErr;

    revertedDps++;
    totalReverted += restoreQty;
  }

  return { revertedDps, totalReverted };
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
    const [defY, defM] = todayGmt6.split('-').map(Number);

    const year = Math.max(
      2020,
      Math.min(2099, parseInt(req.nextUrl.searchParams.get('year') || String(defY), 10) || defY)
    );
    const month = Math.max(
      1,
      Math.min(12, parseInt(req.nextUrl.searchParams.get('month') || String(defM), 10) || defM)
    );
    const { start: monthStart, end: monthEnd } = getMonthBounds(year, month);

    const hasDpScope = !auth.isSuperAdmin;
    const requestedDpIds = auth.isSuperAdmin ? [] : auth.assignedDpIds;
    const isNoAccess = hasDpScope && requestedDpIds.length === 0;

    const authUserPayload = {
      id: auth.userId,
      name: auth.userName,
      email: auth.userEmail || '',
      role_name: auth.roleName,
      is_super_admin: auth.isSuperAdmin,
      no_dp_assigned: isNoAccess,
    };

    if (isNoAccess) {
      return NextResponse.json(
        {
          ok: true,
          auth_user: authUserPayload,
          no_dp_assigned: true,
          today_gmt6: todayGmt6,
          year,
          month,
          distribution_points: [],
          holidays: [],
          daily_stats: {},
          monthly_backlogs: { ALL: 0 },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    let dpQuery = supabase
      .from('distribution_points')
      .select('id, name, code, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (hasDpScope) dpQuery = dpQuery.in('id', requestedDpIds);

    let targetQuery = supabase
      .from('lpg_refill_targets')
      .select('target_date, dp_id, target_quantity, final_target')
      .gte('target_date', monthStart)
      .lte('target_date', monthEnd);
    if (hasDpScope) targetQuery = targetQuery.in('dp_id', requestedDpIds);

    let backlogQuery = supabase
      .from('lpg_monthly_backlogs')
      .select('target_month, dp_id, backlog_quantity');
    if (hasDpScope) backlogQuery = backlogQuery.in('dp_id', requestedDpIds);

    let distQuery = supabase
      .from('distributions')
      .select(
        `
        id, distribution_point_id, distribution_date,
        distribution_items (
          quantity, total_hh,
          products (name, product_type),
          manifests (title, manifest_type)
        )
      `
      )
      .gte('distribution_date', monthStart)
      .lte('distribution_date', monthEnd);
    if (hasDpScope) distQuery = distQuery.in('distribution_point_id', requestedDpIds);

    const [
      { data: dps, error: dpErr },
      { data: holidays, error: hErr },
      { data: targets, error: tErr },
      { data: backlogs, error: bErr },
      { data: dists, error: dErr },
    ] = await Promise.all([
      dpQuery,
      supabase.from('holiday_calendar').select('*').order('holiday_date', { ascending: true }),
      targetQuery,
      backlogQuery,
      distQuery,
    ]);

    if (dpErr) throw dpErr;
    if (hErr) throw hErr;
    if (tErr) throw tErr;
    if (bErr) throw bErr;
    if (dErr) throw dErr;

    // বর্তমান মাসের Monthly Backlog (প্রতি DP ও ALL-এর জন্য)
    const shortMonthKey = `${SHORT_MONTHS[month - 1]} ${year}`.toLowerCase();
    const fullMonthKey = `${FULL_MONTHS[month - 1]} ${year}`.toLowerCase();
    const ymKey = `${year}-${String(month).padStart(2, '0')}`;

    const monthly_backlogs: Record<string, number> = { ALL: 0 };
    for (const row of backlogs || []) {
      const dpId = String(row.dp_id || '').trim();
      const tm = String(row.target_month || '').trim().toLowerCase();
      if (!dpId) continue;
      if (tm !== shortMonthKey && tm !== fullMonthKey && tm !== ymKey) continue;

      const qty = Math.max(0, Number(row.backlog_quantity) || 0);
      if (qty <= 0) continue;

      monthly_backlogs.ALL = (monthly_backlogs.ALL || 0) + qty;
      monthly_backlogs[dpId] = (monthly_backlogs[dpId] || 0) + qty;
    }

    interface DayBucket {
      target: number;
      base_target: number;
      lpg_achieved_qty: number;
      lpg_achieved_hh: number;
      nfi_achieved_qty: number;
      nfi_achieved_hh: number;
      report_count: number;
    }

    const emptyBucket = (): DayBucket => ({
      target: 0,
      base_target: 0,
      lpg_achieved_qty: 0,
      lpg_achieved_hh: 0,
      nfi_achieved_qty: 0,
      nfi_achieved_hh: 0,
      report_count: 0,
    });

    const daily_stats: Record<string, Record<string, DayBucket>> = {};

    const ensureBucket = (dateStr: string, dpKey: string): DayBucket => {
      if (!daily_stats[dateStr]) daily_stats[dateStr] = { ALL: emptyBucket() };
      if (!daily_stats[dateStr][dpKey]) daily_stats[dateStr][dpKey] = emptyBucket();
      return daily_stats[dateStr][dpKey];
    };

    for (const row of targets || []) {
      const ds = String(row.target_date || '').split('T')[0];
      const dpId = String(row.dp_id || '').trim();
      if (!ds || !dpId) continue;

      const finalT = Math.max(0, Number(row.final_target) || 0);
      const baseT = Math.max(0, Number(row.target_quantity) || 0);

      const allB = ensureBucket(ds, 'ALL');
      allB.target += finalT;
      allB.base_target += baseT;

      const dpB = ensureBucket(ds, dpId);
      dpB.target += finalT;
      dpB.base_target += baseT;
    }

    for (const dist of dists || []) {
      const ds = String(dist.distribution_date || '').split('T')[0];
      const dpId = String(dist.distribution_point_id || '').trim();
      if (!ds || !dpId) continue;

      const allB = ensureBucket(ds, 'ALL');
      const dpB = ensureBucket(ds, dpId);
      allB.report_count += 1;
      dpB.report_count += 1;

      for (const item of dist.distribution_items || []) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        const hh = Math.max(0, Number(item.total_hh) || 0);
        if (qty <= 0 && hh <= 0) continue;

        if (isLpgRefillItem(item)) {
          allB.lpg_achieved_qty += qty;
          allB.lpg_achieved_hh += hh;
          dpB.lpg_achieved_qty += qty;
          dpB.lpg_achieved_hh += hh;
        } else {
          allB.nfi_achieved_qty += qty;
          allB.nfi_achieved_hh += hh;
          dpB.nfi_achieved_qty += qty;
          dpB.nfi_achieved_hh += hh;
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        auth_user: authUserPayload,
        no_dp_assigned: false,
        today_gmt6: todayGmt6,
        year,
        month,
        distribution_points: dps || [],
        holidays: holidays || [],
        daily_stats,
        monthly_backlogs,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load holiday calendar data.' },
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

    if (!action) {
      return NextResponse.json({ error: 'Action is required.' }, { status: 400 });
    }

    const supabase = getGdtAdminSupabase();
    const isPasswordValid = await verifyHolidayMasterPassword(supabase, masterPassword);
    if (!isPasswordValid) {
      return NextResponse.json({ error: 'Invalid Master Password!' }, { status: 403 });
    }

    if (action === 'verify_password') {
      return NextResponse.json({ ok: true, message: 'Settings unlocked.' });
    }

    if (action === 'manual_add') {
      const holiday_date = String(payload?.date || '').split('T')[0];
      const description = String(payload?.desc || '').trim();
      if (!holiday_date || !description) {
        return NextResponse.json(
          { error: 'Date and description are required.' },
          { status: 400 }
        );
      }
      const { error } = await supabase
        .from('holiday_calendar')
        .upsert([{ holiday_date, description, shift_to_date: holiday_date }], {
          onConflict: 'holiday_date',
        });
      if (error) throw error;
      return NextResponse.json({ ok: true, message: `Holiday saved for ${holiday_date}.` });
    }

    if (action === 'shift_target') {
      const hDate = String(payload?.hDate || '').split('T')[0];
      const sDate = String(payload?.sDate || '').split('T')[0];
      if (!hDate || !sDate) {
        return NextResponse.json(
          { error: 'From date and To date are required.' },
          { status: 400 }
        );
      }
      if (hDate === sDate) {
        return NextResponse.json(
          { error: 'From date and Shift-To date cannot be the same.' },
          { status: 400 }
        );
      }

      const { data: extHoliday } = await supabase
        .from('holiday_calendar')
        .select('*')
        .eq('holiday_date', hDate)
        .maybeSingle();

      const desc = extHoliday?.description || 'Shifted Holiday';
      const { error: upErr } = await supabase
        .from('holiday_calendar')
        .upsert([{ holiday_date: hDate, description: desc, shift_to_date: sDate }], {
          onConflict: 'holiday_date',
        });
      if (upErr) throw upErr;

      const shiftRes = await shiftTargetsSafe(supabase, hDate, sDate);
      return NextResponse.json({
        ok: true,
        message: `Shifted ${shiftRes.totalMoved.toLocaleString()} HH across ${shiftRes.shiftedDps} DP(s) from ${hDate} → ${sDate}.`,
      });
    }

    if (action === 'delete') {
      const id = payload?.id;
      const hDate = String(payload?.hDate || '').split('T')[0];
      const sDate = String(payload?.sDate || '').split('T')[0];
      if (!id) {
        return NextResponse.json({ error: 'Holiday ID is required.' }, { status: 400 });
      }

      let revertedInfo = { revertedDps: 0, totalReverted: 0 };
      if (hDate && sDate && hDate !== sDate) {
        revertedInfo = await revertTargetsSafe(supabase, hDate, sDate);
      }

      const { error } = await supabase.from('holiday_calendar').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message:
          revertedInfo.totalReverted > 0
            ? `Holiday deleted and ${revertedInfo.totalReverted.toLocaleString()} shifted target(s) reverted.`
            : 'Holiday deleted successfully.',
      });
    }

    if (action === 'mark_work') {
      const id = payload?.id;
      const desc = String(payload?.desc || '');
      if (!id) {
        return NextResponse.json({ error: 'Holiday ID is required.' }, { status: 400 });
      }
      const newDesc = desc.includes('[Working Day]')
        ? desc.replace(' [Working Day]', '')
        : `${desc} [Working Day]`;
      const { error } = await supabase
        .from('holiday_calendar')
        .update({ description: newDesc })
        .eq('id', id);
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: newDesc.includes('[Working Day]')
          ? 'Marked as Working Day.'
          : 'Reverted back to Holiday.',
      });
    }

    if (action === 'yearly_weekends') {
      const targetYear = Number(payload?.year);
      const weeklyDays: number[] = Array.isArray(payload?.weeklyDays)
        ? payload.weeklyDays.map(Number)
        : [];
      if (!targetYear || weeklyDays.length === 0) {
        return NextResponse.json(
          { error: 'Select a valid year and at least one weekend day.' },
          { status: 400 }
        );
      }

      const inserts: { holiday_date: string; description: string; shift_to_date: string }[] = [];
      const cur = new Date(Date.UTC(targetYear, 0, 1));
      const end = new Date(Date.UTC(targetYear, 11, 31));

      while (cur.getTime() <= end.getTime()) {
        if (weeklyDays.includes(cur.getUTCDay())) {
          const yyyy = cur.getUTCFullYear();
          const mm = String(cur.getUTCMonth() + 1).padStart(2, '0');
          const dd = String(cur.getUTCDate()).padStart(2, '0');
          const dateStr = `${yyyy}-${mm}-${dd}`;
          inserts.push({ holiday_date: dateStr, description: 'Weekend', shift_to_date: dateStr });
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }

      for (let i = 0; i < inserts.length; i += 100) {
        const { error } = await supabase
          .from('holiday_calendar')
          .upsert(inserts.slice(i, i + 100), { onConflict: 'holiday_date' });
        if (error) throw error;
      }

      return NextResponse.json({
        ok: true,
        message: `Generated ${inserts.length} weekend entries for year ${targetYear}.`,
      });
    }

    if (action === 'excel_upload') {
      const rows = Array.isArray(payload?.rows) ? payload.rows : [];
      if (rows.length === 0) {
        return NextResponse.json(
          { error: 'No valid rows found in Excel file.' },
          { status: 400 }
        );
      }

      const inserts = rows
        .map((r: any) => {
          const hDate = String(r.holiday_date || '').split('T')[0].trim();
          const sDate = String(r.shift_to_date || hDate).split('T')[0].trim();
          const desc = String(r.description || 'Holiday').trim();
          return hDate
            ? { holiday_date: hDate, description: desc, shift_to_date: sDate || hDate }
            : null;
        })
        .filter(Boolean) as { holiday_date: string; description: string; shift_to_date: string }[];

      if (inserts.length === 0) {
        return NextResponse.json(
          { error: 'No valid dates found in uploaded file.' },
          { status: 400 }
        );
      }

      const { error } = await supabase
        .from('holiday_calendar')
        .upsert(inserts, { onConflict: 'holiday_date' });
      if (error) throw error;

      let totalMoved = 0;
      for (const item of inserts) {
        if (item.holiday_date !== item.shift_to_date) {
          const res = await shiftTargetsSafe(supabase, item.holiday_date, item.shift_to_date);
          totalMoved += res.totalMoved;
        }
      }

      return NextResponse.json({
        ok: true,
        message: `Uploaded ${inserts.length} holiday row(s)${
          totalMoved > 0 ? ` and shifted ${totalMoved.toLocaleString()} target HH.` : '.'
        }`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Operation failed safely.' },
      { status: 500 }
    );
  }
}