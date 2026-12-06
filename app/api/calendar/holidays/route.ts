import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';

interface HolidayEntry {
  date: string;
  name: string;
}

const CANDIDATE_TABLES = [
  'holidays',
  'holiday_calendar',
  'lpg_holidays',
  'public_holidays',
  'calendar_holidays',
];

function extractIsoDate(raw: any): string {
  if (!raw) return '';
  const str = String(raw).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function normalizeHolidayRow(row: any): HolidayEntry | null {
  if (!row || typeof row !== 'object') return null;

  // সক্রিয় নয় এমন বা ক্যানসেলড হলিডে বাদ দেওয়া
  if (row.is_active === false || row.active === false) return null;
  if (String(row.status || '').toLowerCase() === 'inactive') return null;

  const date = extractIsoDate(
    row.holiday_date ?? row.date ?? row.target_date ?? row.off_date ?? row.calendar_date
  );
  if (!date) return null;

  const name = String(
    row.name ??
      row.title ??
      row.holiday_name ??
      row.reason ??
      row.description ??
      row.label ??
      'Public Holiday'
  ).trim();

  return { date, name: name || 'Public Holiday' };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const holidayMap = new Map<string, string>();

    // ১. ডাটাবেজের হলিডে টেবিল থেকে স্বয়ংক্রিয়ভাবে লোড করা
    for (const tableName of CANDIDATE_TABLES) {
      const { data, error } = await supabase.from(tableName).select('*').limit(1000);
      if (error || !Array.isArray(data)) continue;

      for (const row of data) {
        const entry = normalizeHolidayRow(row);
        if (entry) {
          const existing = holidayMap.get(entry.date);
          if (!existing) {
            holidayMap.set(entry.date, entry.name);
          } else if (!existing.includes(entry.name)) {
            holidayMap.set(entry.date, `${existing} / ${entry.name}`);
          }
        }
      }

      if (holidayMap.size > 0) break;
    }

    // ২. যদি app_settings টেবিলে কোনো হলিডে লিস্ট সেভ করা থাকে তাও চেক করা
    if (holidayMap.size === 0) {
      const { data: settingRows } = await supabase
        .from('app_settings')
        .select('id, settings')
        .in('id', ['holiday_calendar', 'holidays', 'holiday_settings']);

      for (const sRow of settingRows || []) {
        const rawList = Array.isArray(sRow?.settings)
          ? sRow.settings
          : Array.isArray(sRow?.settings?.holidays)
          ? sRow.settings.holidays
          : [];
        for (const item of rawList) {
          if (typeof item === 'string') {
            const d = extractIsoDate(item);
            if (d) holidayMap.set(d, 'Holiday');
          } else {
            const entry = normalizeHolidayRow(item);
            if (entry) holidayMap.set(entry.date, entry.name);
          }
        }
      }
    }

    const holidays: HolidayEntry[] = Array.from(holidayMap.entries())
      .map(([date, name]) => ({ date, name }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return NextResponse.json(
      { ok: true, holidays },
      { headers: { 'Cache-Control': 'private, max-age=180' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: true, holidays: [], warning: err?.message || 'Could not load holidays.' },
      { status: 200 }
    );
  }
}