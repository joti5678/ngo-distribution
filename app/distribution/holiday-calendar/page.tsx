'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Briefcase,
  Calendar as CalendarIcon,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Filter,
  Lock,
  PlusCircle,
  Settings,
  Target,
  Trash2,
  Unlock,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

interface DpItem {
  id: string;
  name: string;
  code: string | null;
  sort_order?: number;
}

interface HolidayRecord {
  id: number | string;
  holiday_date: string;
  description: string;
  shift_to_date: string | null;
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

const EMPTY_BUCKET: DayBucket = {
  target: 0,
  base_target: 0,
  lpg_achieved_qty: 0,
  lpg_achieved_hh: 0,
  nfi_achieved_qty: 0,
  nfi_achieved_hh: 0,
  report_count: 0,
};

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseAssignedDpIds(rawIds: any): string[] {
  let dpIds: string[] = [];
  if (typeof rawIds === 'string') {
    try {
      const parsed = JSON.parse(rawIds);
      if (Array.isArray(parsed)) dpIds = parsed;
      else if (parsed) dpIds = [String(parsed)];
    } catch {
      dpIds = rawIds.includes(',') ? rawIds.split(',') : [rawIds];
    }
  } else if (Array.isArray(rawIds)) {
    dpIds = rawIds;
  } else if (rawIds && typeof rawIds === 'object') {
    dpIds = Object.values(rawIds);
  }
  return Array.from(new Set(dpIds.map((id) => String(id).trim()).filter(Boolean)));
}

function formatDateString(y: number, m1To12: number, d: number): string {
  return `${y}-${String(m1To12).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatFullPrettyDate(isoDate: string): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatShortDate(isoDate: string): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

function getDayName(isoDate: string): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  });
}

function getMonthTitle(y: number, m1To12: number): string {
  const dt = new Date(Date.UTC(y, m1To12 - 1, 1));
  return dt.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getMonthShort(y: number, m1To12: number): string {
  const dt = new Date(Date.UTC(y, m1To12 - 1, 1));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
}

function normalizeExcelDate(rawVal: any): string {
  if (rawVal === undefined || rawVal === null || rawVal === '') return '';
  if (typeof rawVal === 'number' && rawVal > 20000) {
    // Convert Excel serial date number safely to YYYY-MM-DD
    const utcMs = Math.round((rawVal - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!isNaN(dt.getTime())) {
      const yyyy = dt.getUTCFullYear();
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  const str = String(rawVal).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const dt = new Date(str);
  if (!isNaN(dt.getTime())) {
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return str;
}

export default function HolidayCalendarAdvanced() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const settingsSectionRef = useRef<HTMLDivElement>(null);

  // User Scope (Assigned DP Restriction)
  const [scopeReady, setScopeReady] = useState(false);
  const [dpScopeParam, setDpScopeParam] = useState<string>('NONE-NO-ACCESS');
  const [noDpAssigned, setNoDpAssigned] = useState(false);

  // GMT+6 Calendar State
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [viewYear, setViewYear] = useState<number>(0);
  const [viewMonth, setViewMonth] = useState<number>(0); // 1 - 12

  // Data States
  const [fetching, setFetching] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [dailyStats, setDailyStats] = useState<Record<string, Record<string, DayBucket>>>({});
  const [systemDps, setSystemDps] = useState<DpItem[]>([]);
  const [selectedDp, setSelectedDp] = useState<string>('ALL');

  // Interactive Hover & Pinned Day Inspector
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [pinnedDate, setPinnedDate] = useState<string | null>(null);

  // Settings & Master Authentication (Verified strictly on server API)
  const [weeklyDays, setWeeklyDays] = useState<number[]>([5, 6]);
  const [isSettingsUnlocked, setIsSettingsUnlocked] = useState(false);
  const [verifiedMasterPwd, setVerifiedMasterPwd] = useState<string>('');

  const [manualAddDate, setManualAddDate] = useState('');
  const [manualAddDesc, setManualAddDesc] = useState('');
  const [shiftFromDate, setShiftFromDate] = useState('');
  const [shiftToDate, setShiftToDate] = useState('');

  const [passModalOpen, setPassModalOpen] = useState(false);
  const [inputPassword, setInputPassword] = useState('');
  const [passError, setPassError] = useState('');
  const [pendingAction, setPendingAction] = useState<{ type: string; payload?: any } | null>(null);

  // Clean Toast Notice
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  };

  // 1. Initialize GMT+6 date + resolve user assigned_dp_ids
  useEffect(() => {
    const today = getTodayGmt6();
    const [y, m] = today.split('-').map(Number);
    setTodayGmt6(today);
    setViewYear(y);
    setViewMonth(m);

    const resolveScope = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const sessionStr =
          typeof window !== 'undefined' ? localStorage.getItem('user_session') : null;
        const sessionUser = sessionStr ? JSON.parse(sessionStr) : null;

        let profile: any = null;
        if (user) {
          const { data } = await supabase
            .from('profiles')
            .select('role, assigned_dp_ids')
            .eq('id', user.id)
            .maybeSingle();
          profile = data;
        }

        const roleStr = String(profile?.role || sessionUser?.role || '').toUpperCase();
        const isSuperAdmin =
          roleStr === 'SUPER ADMIN' || roleStr === 'ADMIN' || roleStr.includes('WEB ADMIN');

        if (isSuperAdmin) {
          setDpScopeParam('');
          setNoDpAssigned(false);
        } else {
          const cleanIds = parseAssignedDpIds(
            profile?.assigned_dp_ids ?? sessionUser?.assigned_dp_ids ?? []
          );
          if (cleanIds.length > 0) {
            setDpScopeParam(cleanIds.join(','));
            setNoDpAssigned(false);
          } else {
            setDpScopeParam('NONE-NO-ACCESS');
            setNoDpAssigned(true);
          }
        }
      } catch (err) {
        console.error('Error resolving DP scope:', err);
        setDpScopeParam('NONE-NO-ACCESS');
        setNoDpAssigned(true);
      } finally {
        setScopeReady(true);
      }
    };

    resolveScope();
  }, []);

  // 2. Fetch Calendar Data via Secure Server API
  const fetchCalendarData = useCallback(async () => {
    if (!scopeReady || !viewYear || !viewMonth) return;
    setFetching(true);
    try {
      const params = new URLSearchParams({
        year: String(viewYear),
        month: String(viewMonth),
      });
      if (dpScopeParam) params.set('dpIds', dpScopeParam);

      const res = await fetch(`/api/dp/holiday-calendar?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load calendar data');

      if (data.today_gmt6) setTodayGmt6(data.today_gmt6);
      const allowedDps: DpItem[] = data.distribution_points || [];
      setSystemDps(allowedDps);
      setHolidays(data.holidays || []);
      setDailyStats(data.daily_stats || {});

      setSelectedDp((prev) => {
        if (allowedDps.length === 0) return 'ALL';
        if (allowedDps.length === 1) return allowedDps[0].id;
        if (prev === 'ALL') return 'ALL';
        if (allowedDps.some((d) => d.id === prev)) return prev;
        return 'ALL';
      });
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load DP Calendar.');
    } finally {
      setFetching(false);
    }
  }, [scopeReady, dpScopeParam, viewYear, viewMonth]);

  useEffect(() => {
    fetchCalendarData();
  }, [fetchCalendarData]);

  // Helper lookups for holidays & shifts
  const holidayByDate = useMemo(() => {
    const map = new Map<string, HolidayRecord>();
    holidays.forEach((h) => {
      const d = String(h.holiday_date || '').split('T')[0];
      if (d) map.set(d, h);
    });
    return map;
  }, [holidays]);

  const shiftedIncomingByDate = useMemo(() => {
    const map = new Map<string, HolidayRecord[]>();
    holidays.forEach((h) => {
      const hDate = String(h.holiday_date || '').split('T')[0];
      const sDate = String(h.shift_to_date || '').split('T')[0];
      if (sDate && hDate && sDate !== hDate) {
        const list = map.get(sDate) || [];
        list.push(h);
        map.set(sDate, list);
      }
    });
    return map;
  }, [holidays]);

  const daysInMonth = useMemo(() => {
    if (!viewYear || !viewMonth) return 30;
    return new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
  }, [viewYear, viewMonth]);

  const firstDay = useMemo(() => {
    if (!viewYear || !viewMonth) return 0;
    return new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToTodayMonth = () => {
    const [y, m] = (todayGmt6 || getTodayGmt6()).split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m);
    }
  };

  // Monthly Statistics (Working Days, Weekends, Holidays, Monthly LPG Target vs Achieved)
  const monthSummary = useMemo(() => {
    let workingDays = 0;
    let weekends = 0;
    let publicHolidays = 0;
    let maxTarget = 0;
    let totalMonthlyTarget = 0;
    let totalMonthlyAchieved = 0;

    if (!viewYear || !viewMonth) {
      return {
        workingDays,
        weekends,
        publicHolidays,
        maxTarget,
        totalMonthlyTarget,
        totalMonthlyAchieved,
        monthlyPct: 0,
      };
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const ds = formatDateString(viewYear, viewMonth, d);
      const hRec = holidayByDate.get(ds);
      if (hRec) {
        if (hRec.description.includes('[Working Day]')) workingDays++;
        else if (hRec.description.toLowerCase().includes('weekend')) weekends++;
        else publicHolidays++;
      } else {
        workingDays++;
      }

      const b = dailyStats[ds]?.[selectedDp] || EMPTY_BUCKET;
      if (b.target > maxTarget) maxTarget = b.target;
      totalMonthlyTarget += b.target;
      totalMonthlyAchieved += b.lpg_achieved_hh || b.lpg_achieved_qty;
    }

    const monthlyPct =
      totalMonthlyTarget > 0
        ? Math.min(100, Math.round((totalMonthlyAchieved / totalMonthlyTarget) * 1000) / 10)
        : 0;

    return {
      workingDays,
      weekends,
      publicHolidays,
      maxTarget,
      totalMonthlyTarget,
      totalMonthlyAchieved,
      monthlyPct,
    };
  }, [viewYear, viewMonth, daysInMonth, holidayByDate, dailyStats, selectedDp]);

  const currentMonthHolidays = useMemo(() => {
    if (!viewYear || !viewMonth) return [];
    const prefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}-`;
    return holidays.filter((h) => String(h.holiday_date || '').startsWith(prefix));
  }, [holidays, viewYear, viewMonth]);

  // Secure Server API Action Executor
  const callCalendarAction = async (action: string, payload: any, passwordToUse: string) => {
    const res = await fetch('/api/dp/holiday-calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword: passwordToUse }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Action failed');
    return data;
  };

  const runAuthenticatedAction = async (type: string, payload: any, pwd: string) => {
    setMutating(true);
    try {
      if (type === 'unlock_settings') {
        await callCalendarAction('verify_password', {}, pwd);
        setVerifiedMasterPwd(pwd);
        setIsSettingsUnlocked(true);
        showNotice('ok', 'Holiday settings unlocked.');
        return true;
      }

      const res = await callCalendarAction(type, payload, pwd);
      setVerifiedMasterPwd(pwd);
      setIsSettingsUnlocked(true);

      if (type === 'manual_add') {
        setManualAddDate('');
        setManualAddDesc('');
      } else if (type === 'shift_target') {
        setShiftFromDate('');
        setShiftToDate('');
      }

      showNotice('ok', res.message || 'Updated successfully!');
      await fetchCalendarData();
      return true;
    } catch (err: any) {
      const msg = err?.message || 'Operation failed.';
      if (msg.toLowerCase().includes('password')) {
        setPassError(msg);
      } else {
        showNotice('err', msg);
      }
      return false;
    } finally {
      setMutating(false);
    }
  };

  const requestAction = async (type: string, payload?: any) => {
    if (type !== 'unlock_settings' && isSettingsUnlocked && verifiedMasterPwd) {
      await runAuthenticatedAction(type, payload, verifiedMasterPwd);
      return;
    }
    setPendingAction({ type, payload });
    setInputPassword('');
    setPassError('');
    setPassModalOpen(true);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAction) return;
    setPassError('');
    const ok = await runAuthenticatedAction(
      pendingAction.type,
      pendingAction.payload,
      inputPassword
    );
    if (ok) {
      setPassModalOpen(false);
      setPendingAction(null);
      setInputPassword('');
    }
  };

  // Styled Excel Demo Format Download
  const downloadDemo = async () => {
    await exportStyledExcelWorkbook('Holiday_Upload_Demo.xlsx', [
      {
        sheetName: 'Holidays',
        title: 'DP Holiday & Target Shift Upload Template',
        subtitle:
          'Keep Date format as YYYY-MM-DD. Set Shift_To_Date to move LPG targets from a holiday to a working day.',
        columns: [
          { key: 'Date', header: 'Date', width: 16, align: 'center' },
          { key: 'Description', header: 'Description', width: 28, align: 'left' },
          { key: 'Shift_To_Date', header: 'Shift_To_Date', width: 16, align: 'center' },
        ],
        rows: [
          {
            Date: `${viewYear || 2026}-${String(viewMonth || 12).padStart(2, '0')}-16`,
            Description: 'Victory Day (Public Holiday)',
            Shift_To_Date: `${viewYear || 2026}-${String(viewMonth || 12).padStart(2, '0')}-15`,
          },
          {
            Date: `${viewYear || 2026}-${String(viewMonth || 12).padStart(2, '0')}-25`,
            Description: 'Christmas Day',
            Shift_To_Date: `${viewYear || 2026}-${String(viewMonth || 12).padStart(2, '0')}-24`,
          },
        ],
      },
    ]);
  };

  // Styled Excel Export for Current Month's DP Calendar (Target vs Achievement)
  const exportMonthCalendarExcel = async () => {
    if (!viewYear || !viewMonth) return;
    setExportingExcel(true);
    try {
      const monthLabel = getMonthTitle(viewYear, viewMonth);
      const dpLabel =
        selectedDp === 'ALL'
          ? `All Locations (${systemDps.length} DPs)`
          : systemDps.find((d) => d.id === selectedDp)?.name || 'Selected DP';

      const cols: StyledExcelColumn[] = [
        { key: 'date', header: 'Date', width: 14, align: 'center' },
        { key: 'day', header: 'Day', width: 13, align: 'center' },
        { key: 'status', header: 'Day Status', width: 24, align: 'left' },
        { key: 'shift', header: 'Shift Info', width: 22, align: 'center' },
        { key: 'target', header: 'LPG Target', width: 14, align: 'right', numFmt: '#,##0' },
        { key: 'achieved', header: 'LPG Achieved', width: 14, align: 'right', numFmt: '#,##0' },
        { key: 'remaining', header: 'Remaining', width: 14, align: 'right', numFmt: '#,##0' },
        {
          key: 'pct',
          header: 'Achievement %',
          width: 15,
          align: 'right',
          numFmt: '0.0%',
          isProgressBar: true,
          progressColor: 'FF059669',
        },
        { key: 'nfi_qty', header: 'NFI Dist. Qty', width: 14, align: 'right', numFmt: '#,##0' },
      ];

      const firstDataRow = 5;
      const excelRows: Record<string, any>[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const ds = formatDateString(viewYear, viewMonth, d);
        const hRec = holidayByDate.get(ds);
        const incoming = shiftedIncomingByDate.get(ds) || [];
        const b = dailyStats[ds]?.[selectedDp] || EMPTY_BUCKET;
        const achieved = b.lpg_achieved_hh || b.lpg_achieved_qty;
        const rNum = firstDataRow + excelRows.length;

        let statusText = 'Working Day';
        if (hRec) {
          if (hRec.description.includes('[Working Day]')) {
            statusText = `${hRec.description.replace(' [Working Day]', '')} (Working)`;
          } else {
            statusText = hRec.description;
          }
        }

        let shiftText = '-';
        if (hRec?.shift_to_date && hRec.shift_to_date !== ds) {
          shiftText = `Shifted → ${formatShortDate(hRec.shift_to_date)}`;
        } else if (incoming.length > 0) {
          shiftText = `From ${incoming.map((x) => formatShortDate(x.holiday_date)).join(', ')}`;
        }

        excelRows.push({
          date: ds,
          day: getDayName(ds),
          status: statusText,
          shift: shiftText,
          target: b.target,
          achieved,
          remaining: { formula: `MAX(0,E${rNum}-F${rNum})`, result: Math.max(0, b.target - achieved) },
          pct: {
            formula: `IF(E${rNum}>0,MIN(1,F${rNum}/E${rNum}),0)`,
            result: b.target > 0 ? Math.min(1, achieved / b.target) : 0,
          },
          nfi_qty: b.nfi_achieved_qty,
        });
      }

      const lastRow = firstDataRow + excelRows.length - 1;
      const totRow = lastRow + 1;

      await exportStyledExcelWorkbook(
        `DP_Calendar_${monthLabel.replace(/\s+/g, '_')}.xlsx`,
        [
          {
            sheetName: monthLabel.slice(0, 31),
            title: `DP Calendar — LPG Target & Achievement (${monthLabel})`,
            subtitle: `Location: ${dpLabel}  |  Working Days: ${monthSummary.workingDays}  |  Weekends: ${monthSummary.weekends}  |  Holidays: ${monthSummary.publicHolidays}`,
            columns: cols,
            rows: excelRows,
            totalsRow: {
              date: 'TOTAL',
              day: `${daysInMonth} Days`,
              status: '',
              shift: '',
              target: { formula: `SUM(E${firstDataRow}:E${lastRow})` },
              achieved: { formula: `SUM(F${firstDataRow}:F${lastRow})` },
              remaining: { formula: `MAX(0,E${totRow}-F${totRow})` },
              pct: { formula: `IF(E${totRow}>0,MIN(1,F${totRow}/E${totRow}),0)` },
              nfi_qty: { formula: `SUM(I${firstDataRow}:I${lastRow})` },
            },
          },
        ]
      );
    } finally {
      setExportingExcel(false);
    }
  };

  // Excel Upload Handler (Reads locally, verifies & saves on Server API)
  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'binary' });
        const rawSheet = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(rawSheet, { header: 1 }) as any[][];

        // Locate header row (works for both plain Excel and our Styled Excel template)
        const headerIdx = matrix.findIndex(
          (row) =>
            Array.isArray(row) &&
            row.some((cell) => String(cell || '').trim().toLowerCase() === 'date')
        );
        const startRow = headerIdx >= 0 ? headerIdx : 0;
        const headers = (matrix[startRow] || []).map((h) => String(h || '').trim().toLowerCase());

        const dateCol = headers.findIndex((h) => h === 'date' || h === 'holiday_date');
        const descCol = headers.findIndex((h) => h.includes('desc'));
        const shiftCol = headers.findIndex((h) => h.includes('shift'));

        const parsedRows = matrix
          .slice(startRow + 1)
          .map((row) => {
            if (!Array.isArray(row) || row.length === 0) return null;
            const hDate = normalizeExcelDate(row[dateCol >= 0 ? dateCol : 0]);
            if (!hDate || !/^\d{4}-\d{2}-\d{2}$/.test(hDate)) return null;
            const desc = String(row[descCol >= 0 ? descCol : 1] || 'Holiday').trim();
            const sDate =
              shiftCol >= 0 && row[shiftCol]
                ? normalizeExcelDate(row[shiftCol]) || hDate
                : hDate;
            return { holiday_date: hDate, description: desc, shift_to_date: sDate };
          })
          .filter(Boolean);

        if (parsedRows.length === 0) {
          showNotice('err', 'No valid YYYY-MM-DD holiday rows found in uploaded Excel.');
          return;
        }

        await requestAction('excel_upload', { rows: parsedRows });
      } catch {
        showNotice('err', 'Failed to read Excel file. Please use the Demo Format.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  // Build Detailed Info Object for Any Hovered / Pinned Date
  const getDayDetails = (dateStr: string) => {
    const bucket = dailyStats[dateStr]?.[selectedDp] || EMPTY_BUCKET;
    const holidayInfo = holidayByDate.get(dateStr) || null;
    const incomingShifts = shiftedIncomingByDate.get(dateStr) || [];
    const achieved = bucket.lpg_achieved_hh || bucket.lpg_achieved_qty;
    const remaining = Math.max(0, bucket.target - achieved);
    const pct =
      bucket.target > 0
        ? Math.min(100, Math.round((achieved / bucket.target) * 1000) / 10)
        : achieved > 0
        ? 100
        : 0;
    const isPastOrToday = Boolean(todayGmt6 && dateStr <= todayGmt6);

    const dpBreakdown =
      selectedDp === 'ALL'
        ? systemDps
            .map((dp) => {
              const b = dailyStats[dateStr]?.[dp.id] || EMPTY_BUCKET;
              const dpAch = b.lpg_achieved_hh || b.lpg_achieved_qty;
              return {
                id: dp.id,
                name: dp.name,
                code: dp.code,
                target: b.target,
                achieved: dpAch,
                nfiQty: b.nfi_achieved_qty,
              };
            })
            .filter((x) => x.target > 0 || x.achieved > 0 || x.nfiQty > 0)
        : [];

    return {
      dateStr,
      prettyDate: formatFullPrettyDate(dateStr),
      bucket,
      holidayInfo,
      incomingShifts,
      achieved,
      remaining,
      pct,
      isPastOrToday,
      dpBreakdown,
    };
  };

  const getHeatmapColor = (val: number, max: number) => {
    if (val === 0) return 'bg-slate-100 text-slate-500 border-slate-200';
    if (max <= 0) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    const ratio = val / max;
    if (ratio > 0.65) return 'bg-rose-100 text-rose-800 border-rose-200';
    if (ratio > 0.3) return 'bg-sky-100 text-sky-800 border-sky-200';
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  };

  const handleQuickPrefillAction = (mode: 'holiday' | 'shift', dateStr: string) => {
    setPinnedDate(null);
    if (mode === 'holiday') {
      setManualAddDate(dateStr);
    } else {
      setShiftFromDate(dateStr);
    }
    settingsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (!viewYear || !viewMonth) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50 text-slate-500 font-bold">
        Loading DP Calendar...
      </div>
    );
  }

  const pinnedDetails = pinnedDate ? getDayDetails(pinnedDate) : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-12">
      {/* Master Password Modal (Verified strictly on Server API) */}
      {passModalOpen && (
        <div
          className="fixed inset-0 flex items-center justify-center z-50 bg-slate-900/65 backdrop-blur-sm px-4"
          onClick={() => !mutating && setPassModalOpen(false)}
        >
          <div
            className="bg-white p-6 rounded-2xl shadow-2xl max-w-sm w-full border border-indigo-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3 text-indigo-600">
              <div className="p-2.5 rounded-xl bg-indigo-50">
                <Lock size={22} />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">Master Authentication</h3>
                <p className="text-[11px] text-slate-500 font-semibold">
                  Server-verified admin access required
                </p>
              </div>
            </div>
            <form onSubmit={handlePasswordSubmit} className="space-y-3">
              <input
                type="password"
                autoFocus
                required
                placeholder="Enter Master Password"
                value={inputPassword}
                onChange={(e) => {
                  setInputPassword(e.target.value);
                  setPassError('');
                }}
                className="w-full px-3.5 py-2.5 border-2 border-slate-200 focus:border-indigo-600 rounded-xl text-slate-900 font-bold text-sm outline-none"
              />
              {passError && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
                  ⚠️ {passError}
                </p>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setPassModalOpen(false)}
                  className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mutating}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-md transition disabled:opacity-50"
                >
                  {mutating ? 'Verifying...' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pinned Day Full Inspector Modal (On Click) */}
      {pinnedDetails && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => setPinnedDate(null)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-indigo-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  Daily Target &amp; Achievement Details
                </span>
                <h3 className="text-base sm:text-lg font-black leading-tight mt-0.5">
                  {pinnedDetails.prettyDate}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPinnedDate(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Holiday / Shift Status Badges */}
              <div className="flex flex-wrap gap-1.5">
                {pinnedDetails.holidayInfo ? (
                  <span
                    className={`px-2.5 py-1 rounded-full font-extrabold border ${
                      pinnedDetails.holidayInfo.description.includes('[Working Day]')
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : pinnedDetails.holidayInfo.description.toLowerCase().includes('weekend')
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-rose-50 text-rose-800 border-rose-300'
                    }`}
                  >
                    {pinnedDetails.holidayInfo.description
                      .replace(/Weekly Weekend/gi, 'Weekend')
                      .replace(' [Working Day]', ' (Marked Working Day)')}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    ✓ Regular Working Day
                  </span>
                )}

                {pinnedDetails.holidayInfo?.shift_to_date &&
                  pinnedDetails.holidayInfo.shift_to_date !== pinnedDetails.dateStr && (
                    <span className="px-2.5 py-1 rounded-full font-extrabold bg-indigo-100 text-indigo-900 border border-indigo-300">
                      ⇄ Targets Shifted → {formatShortDate(pinnedDetails.holidayInfo.shift_to_date)}
                    </span>
                  )}

                {pinnedDetails.incomingShifts.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full font-extrabold bg-purple-100 text-purple-900 border border-purple-300">
                    ↙ Includes Shifted Target from{' '}
                    {pinnedDetails.incomingShifts
                      .map((x) => formatShortDate(x.holiday_date))
                      .join(', ')}
                  </span>
                )}
              </div>

              {/* LPG Target vs Achievement Scoreboard */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-emerald-50 border-2 border-indigo-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wide text-indigo-950">
                    ⛽ LPG Refill Performance
                  </span>
                  <span className="text-sm font-black text-emerald-700 tabular-nums">
                    {pinnedDetails.pct}% Achieved
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all"
                    style={{ width: `${pinnedDetails.pct}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-white border border-indigo-200">
                    <span className="block text-[9px] font-extrabold uppercase text-indigo-700">
                      Target
                    </span>
                    <span className="text-base font-black text-slate-900 tabular-nums">
                      {pinnedDetails.bucket.target.toLocaleString()}
                    </span>
                    {pinnedDetails.bucket.base_target !== pinnedDetails.bucket.target && (
                      <span className="block text-[9px] text-slate-500 font-semibold">
                        Base: {pinnedDetails.bucket.base_target.toLocaleString()}
                      </span>
                    )}
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-emerald-300">
                    <span className="block text-[9px] font-extrabold uppercase text-emerald-700">
                      Achieved
                    </span>
                    <span className="text-base font-black text-emerald-800 tabular-nums">
                      {pinnedDetails.achieved.toLocaleString()}
                    </span>
                    <span className="block text-[9px] text-emerald-600 font-semibold">
                      Qty: {pinnedDetails.bucket.lpg_achieved_qty.toLocaleString()}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-violet-200">
                    <span className="block text-[9px] font-extrabold uppercase text-violet-700">
                      Remaining
                    </span>
                    <span className="text-base font-black text-violet-900 tabular-nums">
                      {pinnedDetails.remaining.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* NFI Activity & Report Count */}
              {(pinnedDetails.bucket.nfi_achieved_qty > 0 ||
                pinnedDetails.bucket.report_count > 0) && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase text-slate-500 block">
                      Other Activity (NFI &amp; Submissions)
                    </span>
                    <span className="font-bold text-slate-800">
                      NFI Distributed:{' '}
                      <strong className="text-emerald-700">
                        {pinnedDetails.bucket.nfi_achieved_qty.toLocaleString()} Qty
                      </strong>{' '}
                      ({pinnedDetails.bucket.nfi_achieved_hh.toLocaleString()} HH)
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-black text-indigo-700">
                    {pinnedDetails.bucket.report_count} Report(s)
                  </span>
                </div>
              )}

              {/* DP-Wise Breakdown (When viewing ALL DPs) */}
              {selectedDp === 'ALL' && pinnedDetails.dpBreakdown.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                    DP-Wise Breakdown ({pinnedDetails.dpBreakdown.length} DPs)
                  </div>
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {pinnedDetails.dpBreakdown.map((dpRow) => {
                      const dpPct =
                        dpRow.target > 0
                          ? Math.min(100, Math.round((dpRow.achieved / dpRow.target) * 100))
                          : dpRow.achieved > 0
                          ? 100
                          : 0;
                      return (
                        <div
                          key={dpRow.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                        >
                          <span className="font-bold text-slate-800 truncate">{dpRow.name}</span>
                          <div className="flex items-center gap-3 shrink-0 tabular-nums">
                            <span className="text-slate-600 font-semibold">
                              🎯 {dpRow.target.toLocaleString()}
                            </span>
                            <span className="text-emerald-700 font-black">
                              ✓ {dpRow.achieved.toLocaleString()}
                            </span>
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 w-11 text-center">
                              {dpPct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Admin Prefill Actions */}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleQuickPrefillAction('holiday', pinnedDetails.dateStr)}
                  className="flex-1 py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold text-xs transition"
                >
                  + Set Holiday on {formatShortDate(pinnedDetails.dateStr)}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPrefillAction('shift', pinnedDetails.dateStr)}
                  className="flex-1 py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-extrabold text-xs transition"
                >
                  ⇄ Shift Targets From Here
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="p-3 md:p-6 pt-20 md:pt-24 md:pr-20 max-w-[1440px] mx-auto space-y-6">
        {/* Toast Notification Banner */}
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle size={18} /> : <XCircle size={18} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* Header & DP Filter */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="p-2.5 bg-white rounded-full shadow-xs hover:bg-slate-100 border border-slate-200 text-slate-700 transition"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                DP Calendar
              </h1>
              <p className="text-xs text-slate-500 font-semibold">
                Hover any date to preview LPG Target vs Achievement • Click a date for full
                breakdown
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <button
              type="button"
              onClick={exportMonthCalendarExcel}
              disabled={exportingExcel || noDpAssigned}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-extrabold flex items-center gap-1.5 transition disabled:opacity-40"
            >
              <Download size={15} />
              <span>{exportingExcel ? 'Exporting...' : 'Export Month Excel'}</span>
            </button>

            <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-xl border-2 border-indigo-200 shadow-xs flex-1 lg:flex-none lg:min-w-[260px]">
              <Filter size={16} className="text-indigo-600 shrink-0" />
              <select
                value={selectedDp}
                onChange={(e) => setSelectedDp(e.target.value)}
                disabled={systemDps.length === 0}
                className="bg-transparent text-xs md:text-sm font-extrabold text-slate-900 focus:outline-none py-0.5 cursor-pointer w-full"
              >
                {systemDps.length === 0 && <option value="ALL">No Assigned DPs</option>}
                {systemDps.length > 1 && (
                  <option value="ALL">All DP Locations ({systemDps.length} DPs)</option>
                )}
                {systemDps.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.code ? `[${dp.code}] ` : ''}
                    {dp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {noDpAssigned ? (
          <div className="bg-white border-2 border-dashed border-rose-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
            <p className="text-3xl">🔒</p>
            <h2 className="text-base font-black text-slate-900">
              No Distribution Point Assigned to Your Account
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Contact your administrator to assign your Distribution Point(s) before viewing the DP
              Calendar.
            </p>
          </div>
        ) : (
          <>
            {/* Top Stats (Original 3 Cards + Sporty Monthly LPG Target/Achievement Card) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-5">
              <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between hover:border-emerald-300 transition">
                <div>
                  <p className="text-[11px] md:text-xs font-bold uppercase tracking-wide text-slate-500">
                    Working Days ({getMonthShort(viewYear, viewMonth)})
                  </p>
                  <h3 className="text-2xl md:text-3xl font-black text-emerald-600 mt-1 tabular-nums">
                    {monthSummary.workingDays}
                  </h3>
                </div>
                <div className="p-2.5 md:p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                  <Briefcase className="text-emerald-600" size={20} />
                </div>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between hover:border-amber-300 transition">
                <div>
                  <p className="text-[11px] md:text-xs font-bold uppercase tracking-wide text-slate-500">
                    Weekends ({getMonthShort(viewYear, viewMonth)})
                  </p>
                  <h3 className="text-2xl md:text-3xl font-black text-amber-500 mt-1 tabular-nums">
                    {monthSummary.weekends}
                  </h3>
                </div>
                <div className="p-2.5 md:p-3 bg-amber-50 rounded-xl border border-amber-100">
                  <CalendarIcon className="text-amber-500" size={20} />
                </div>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between hover:border-rose-300 transition">
                <div>
                  <p className="text-[11px] md:text-xs font-bold uppercase tracking-wide text-slate-500">
                    Public Holidays ({getMonthShort(viewYear, viewMonth)})
                  </p>
                  <h3 className="text-2xl md:text-3xl font-black text-rose-600 mt-1 tabular-nums">
                    {monthSummary.publicHolidays}
                  </h3>
                </div>
                <div className="p-2.5 md:p-3 bg-rose-50 rounded-xl border border-rose-100">
                  <Settings className="text-rose-600" size={20} />
                </div>
              </div>

              <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 text-white p-4 md:p-5 rounded-2xl shadow-md border border-indigo-800 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] md:text-[11px] font-extrabold uppercase tracking-wider text-indigo-200">
                    {getMonthShort(viewYear, viewMonth)} LPG Target vs Ach.
                  </p>
                  <span className="text-xs font-black px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 border border-emerald-400/30 tabular-nums">
                    {monthSummary.monthlyPct}%
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-xl md:text-2xl font-black tabular-nums text-emerald-300">
                    {monthSummary.totalMonthlyAchieved.toLocaleString()}
                  </span>
                  <span className="text-xs font-bold text-indigo-200 tabular-nums">
                    / {monthSummary.totalMonthlyTarget.toLocaleString()}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden mt-2">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 rounded-full transition-all duration-500"
                    style={{ width: `${monthSummary.monthlyPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 1. Full-Screen Interactive Calendar (overflow-visible so hover tooltips never clip!) */}
            <div className="bg-white p-3.5 md:p-5 rounded-2xl border border-slate-200 shadow-sm overflow-visible">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg md:text-xl font-black text-slate-900">
                    {getMonthTitle(viewYear, viewMonth)}
                  </h2>
                  {fetching && (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 animate-pulse">
                      Syncing...
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="hidden md:flex items-center gap-2.5 text-[10px] font-bold text-slate-500 mr-2">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Achieved
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Weekend
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Holiday
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" /> Shifted
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={goToTodayMonth}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={prevMonth}
                    className="p-1.5 md:p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
                    title="Previous Month"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={nextMonth}
                    className="p-1.5 md:p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
                    title="Next Month"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                  <div
                    key={day}
                    className={`text-center text-[10px] md:text-xs font-black uppercase py-1.5 rounded-lg ${
                      day === 'Fri' || day === 'Sat'
                        ? 'text-rose-500 bg-rose-50/60'
                        : 'text-slate-500 bg-slate-100/70'
                    }`}
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5 relative">
                {Array.from({ length: firstDay }, (_, i) => (
                  <div
                    key={`blank-${i}`}
                    className="p-1 md:p-2 rounded-xl border border-slate-100 bg-slate-50/70 min-h-[76px] md:min-h-[104px]"
                  />
                ))}

                {Array.from({ length: daysInMonth }, (_, idx) => {
                  const d = idx + 1;
                  const cellPosition = firstDay + idx;
                  const colIdx = cellPosition % 7;
                  const rowIdx = Math.floor(cellPosition / 7);
                  const dateStr = formatDateString(viewYear, viewMonth, d);
                  const isToday = dateStr === todayGmt6;
                  const isHovered = hoveredDate === dateStr;

                  const details = getDayDetails(dateStr);
                  const { bucket, holidayInfo, incomingShifts, achieved, pct, isPastOrToday } =
                    details;
                  const targetVal = bucket.target;
                  const isShiftedOut = Boolean(
                    holidayInfo?.shift_to_date && holidayInfo.shift_to_date !== dateStr
                  );
                  const isShiftedIn = incomingShifts.length > 0;

                  let borderStyle = 'border-slate-200/90 bg-white';
                  if (holidayInfo) {
                    if (holidayInfo.description.includes('[Working Day]')) {
                      borderStyle = 'border-slate-200 border-l-4 border-l-emerald-500 bg-emerald-50/20';
                    } else if (holidayInfo.description.toLowerCase().includes('weekend')) {
                      borderStyle = 'border-amber-200/80 border-l-4 border-l-amber-400 bg-amber-50/35';
                    } else {
                      borderStyle = 'border-rose-200/80 border-l-4 border-l-rose-500 bg-rose-50/35';
                    }
                  }

                  const todayRing = isToday
                    ? 'ring-2 ring-indigo-600 bg-indigo-50/70 shadow-sm'
                    : '';
                  const heatColor = getHeatmapColor(targetVal, monthSummary.maxTarget);
                  const displayHolidayDesc = holidayInfo
                    ? holidayInfo.description
                        .replace(/Weekly Weekend/gi, 'Weekend')
                        .replace(' [Working Day]', '')
                    : '';

                  // Smart horizontal & vertical tooltip alignment to avoid clipping
                  const horizPos =
                    colIdx <= 1
                      ? 'left-0'
                      : colIdx >= 5
                      ? 'right-0'
                      : 'left-1/2 -translate-x-1/2';
                  const vertPos = rowIdx >= 3 ? 'bottom-full mb-2' : 'top-full mt-2';

                  return (
                    <div
                      key={dateStr}
                      onMouseEnter={() => setHoveredDate(dateStr)}
                      onMouseLeave={() =>
                        setHoveredDate((cur) => (cur === dateStr ? null : cur))
                      }
                      onClick={() => setPinnedDate(dateStr)}
                      className={`p-1.5 md:p-2 flex flex-col justify-between rounded-xl min-h-[78px] md:min-h-[106px] border cursor-pointer transition-all relative hover:shadow-md hover:border-indigo-400 ${borderStyle} ${todayRing} ${
                        isHovered ? 'z-30' : 'z-0'
                      }`}
                    >
                      {/* Top row: Day number + Shift Icon */}
                      <div className="flex items-center justify-between w-full gap-1">
                        <span
                          className={`text-xs sm:text-sm md:text-base font-black leading-none ${
                            isToday
                              ? 'text-white bg-indigo-600 px-2 py-0.5 rounded-full shadow-2xs'
                              : 'text-slate-800'
                          }`}
                        >
                          {d}
                        </span>

                        {(isShiftedOut || isShiftedIn) && (
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-md ${
                              isShiftedOut
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-purple-100 text-purple-800'
                            }`}
                            title={
                              isShiftedOut
                                ? `Shifted to ${holidayInfo?.shift_to_date}`
                                : 'Includes shifted target'
                            }
                          >
                            {isShiftedOut ? '⇄' : '↙'}
                          </span>
                        )}
                      </div>

                      {/* Middle: Target & Achievement Pills */}
                      <div className="space-y-1 my-1 w-full">
                        <div
                          className={`text-[8px] md:text-[11px] font-black px-1 md:px-2 py-0.5 rounded-md border text-center truncate tabular-nums ${heatColor}`}
                        >
                          🎯 {targetVal.toLocaleString()}
                        </div>

                        {isPastOrToday && achieved > 0 && (
                          <div className="text-[8px] md:text-[10px] font-black px-1 md:px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-center truncate tabular-nums">
                            ✓ {achieved.toLocaleString()}
                            {targetVal > 0 ? ` (${Math.round(pct)}%)` : ''}
                          </div>
                        )}
                      </div>

                      {/* Bottom: Holiday label + Mini Achievement Progress Bar */}
                      <div className="w-full space-y-1">
                        {displayHolidayDesc && (
                          <p className="text-[8px] md:text-[10px] font-extrabold text-slate-800 text-center leading-tight truncate">
                            {displayHolidayDesc}
                          </p>
                        )}
                        {isPastOrToday && targetVal > 0 && (
                          <div className="w-full h-1 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100
                                  ? 'bg-emerald-500'
                                  : pct >= 50
                                  ? 'bg-indigo-500'
                                  : 'bg-amber-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>

                      {/* INTERACTIVE HOVER DETAIL POPOVER (Desktop) */}
                      {isHovered && (
                        <div
                          className={`hidden md:block absolute ${vertPos} ${horizPos} w-72 sm:w-80 bg-slate-950 text-white rounded-2xl shadow-2xl border border-slate-700 p-3.5 pointer-events-none z-50 text-left`}
                        >
                          <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/10">
                            <div>
                              <p className="text-xs font-black text-white">{details.prettyDate}</p>
                              <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                {holidayInfo
                                  ? holidayInfo.description
                                      .replace(/Weekly Weekend/gi, 'Weekend')
                                      .replace(' [Working Day]', ' • Marked Working Day')
                                  : 'Regular Working Day'}
                              </p>
                            </div>
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                isToday
                                  ? 'bg-indigo-500 text-white'
                                  : isPastOrToday
                                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                                  : 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                              }`}
                            >
                              {isToday ? 'TODAY' : isPastOrToday ? `${pct}% Done` : 'UPCOMING'}
                            </span>
                          </div>

                          {/* Shift notices inside hover card */}
                          {(isShiftedOut || isShiftedIn) && (
                            <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/30 text-[10px] font-bold text-indigo-200 space-y-0.5">
                              {isShiftedOut && holidayInfo?.shift_to_date && (
                                <p>
                                  ⇄ Targets shifted → {formatShortDate(holidayInfo.shift_to_date)}
                                </p>
                              )}
                              {isShiftedIn && (
                                <p>
                                  ↙ Includes shifted targets from{' '}
                                  {incomingShifts
                                    .map((x) => formatShortDate(x.holiday_date))
                                    .join(', ')}
                                </p>
                              )}
                            </div>
                          )}

                          {/* LPG Target vs Achievement Mini Grid */}
                          <div className="mt-2.5 space-y-2">
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                                <span className="block text-[9px] font-bold uppercase text-slate-400">
                                  LPG Target
                                </span>
                                <span className="text-sm font-black text-white tabular-nums">
                                  {targetVal.toLocaleString()}
                                </span>
                              </div>
                              <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30">
                                <span className="block text-[9px] font-bold uppercase text-emerald-300">
                                  Achieved
                                </span>
                                <span className="text-sm font-black text-emerald-300 tabular-nums">
                                  {achieved.toLocaleString()}
                                </span>
                              </div>
                              <div className="p-2 rounded-xl bg-violet-500/15 border border-violet-400/30">
                                <span className="block text-[9px] font-bold uppercase text-violet-300">
                                  Remaining
                                </span>
                                <span className="text-sm font-black text-violet-200 tabular-nums">
                                  {details.remaining.toLocaleString()}
                                </span>
                              </div>
                            </div>

                            {targetVal > 0 && (
                              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}

                            {bucket.nfi_achieved_qty > 0 && (
                              <div className="flex items-center justify-between text-[10px] pt-1 text-slate-300">
                                <span>NFI Distributed:</span>
                                <span className="font-black text-teal-300">
                                  {bucket.nfi_achieved_qty.toLocaleString()} Qty (
                                  {bucket.nfi_achieved_hh.toLocaleString()} HH)
                                </span>
                              </div>
                            )}

                            {/* Top DPs Preview when viewing ALL DPs */}
                            {selectedDp === 'ALL' && details.dpBreakdown.length > 0 && (
                              <div className="pt-2 border-t border-white/10 space-y-1">
                                <span className="block text-[9px] font-extrabold uppercase text-slate-400">
                                  DP Snapshot ({details.dpBreakdown.length} DPs)
                                </span>
                                {details.dpBreakdown.slice(0, 4).map((dpRow) => (
                                  <div
                                    key={dpRow.id}
                                    className="flex items-center justify-between text-[10px] gap-2"
                                  >
                                    <span className="text-slate-200 truncate">{dpRow.name}</span>
                                    <span className="font-mono font-bold shrink-0">
                                      <span className="text-sky-300">
                                        {dpRow.target.toLocaleString()}
                                      </span>
                                      <span className="text-slate-500 mx-1">/</span>
                                      <span className="text-emerald-300">
                                        {dpRow.achieved.toLocaleString()}
                                      </span>
                                    </span>
                                  </div>
                                ))}
                                {details.dpBreakdown.length > 4 && (
                                  <p className="text-[9px] text-indigo-300 font-bold">
                                    +{details.dpBreakdown.length - 4} more DP(s) — click date to
                                    view all
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          <p className="text-[9px] text-slate-400 mt-2.5 pt-1.5 border-t border-white/10 text-center">
                            Click date to open full details &amp; quick actions
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Middle Section: Current Month's Holiday List */}
            <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2.5 border-b border-slate-200">
                <h2 className="text-base md:text-lg font-black text-slate-900">
                  Holidays in {getMonthTitle(viewYear, viewMonth)}
                </h2>
                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {currentMonthHolidays.length} Record{currentMonthHolidays.length === 1 ? '' : 's'}
                </span>
              </div>

              {currentMonthHolidays.length === 0 ? (
                <p className="text-xs font-semibold text-slate-400 text-center py-6">
                  No holidays or weekends recorded for {getMonthTitle(viewYear, viewMonth)}.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {currentMonthHolidays.map((h) => {
                    const isWorking = h.description.includes('[Working Day]');
                    const isWeekend = h.description.toLowerCase().includes('weekend');
                    const displayDesc = h.description
                      .replace(/Weekly Weekend/gi, 'Weekend')
                      .replace(' [Working Day]', '');

                    return (
                      <div
                        key={h.id}
                        className={`p-3.5 border-l-4 border-y border-r rounded-xl flex items-center justify-between transition hover:shadow-xs ${
                          isWorking
                            ? 'border-l-emerald-500 border-emerald-200 bg-emerald-50/40'
                            : isWeekend
                            ? 'border-l-amber-400 border-amber-200 bg-amber-50/25'
                            : 'border-l-rose-500 border-rose-200 bg-rose-50/25'
                        }`}
                      >
                        <div className="overflow-hidden pr-2 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <p
                              className={`text-sm font-black ${
                                isWorking ? 'text-emerald-800' : 'text-slate-900'
                              }`}
                            >
                              {formatShortDate(h.holiday_date)}
                            </p>
                            <span className="text-[10px] font-bold text-slate-500">
                              ({getDayName(h.holiday_date).slice(0, 3)})
                            </span>
                            {isWorking && (
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                WORKING
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-xs font-semibold truncate ${
                              isWorking ? 'text-emerald-700' : 'text-slate-600'
                            }`}
                          >
                            {displayDesc}
                          </p>
                          {h.shift_to_date && h.shift_to_date !== h.holiday_date && (
                            <p className="text-[10px] text-indigo-600 font-extrabold mt-1">
                              ⇄ Shifted to: {formatShortDate(h.shift_to_date)}
                            </p>
                          )}
                        </div>

                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() =>
                              requestAction('mark_work', { id: h.id, desc: h.description })
                            }
                            className={`p-2 rounded-lg transition ${
                              isWorking
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                            title={isWorking ? 'Revert to Holiday' : 'Mark as Working Day'}
                          >
                            <Briefcase size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() =>
                              requestAction('delete', {
                                id: h.id,
                                hDate: h.holiday_date,
                                sDate: h.shift_to_date,
                              })
                            }
                            className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white transition"
                            title="Delete & Revert Shifted Targets"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Bottom Section: Server-Verified Settings Overlay Grid */}
            <div
              ref={settingsSectionRef}
              className="relative rounded-2xl overflow-hidden shadow-sm border border-slate-200 bg-white"
            >
              {isSettingsUnlocked && (
                <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                    <Unlock size={14} /> Holiday &amp; Target Shift Controls Unlocked
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsUnlocked(false);
                      setVerifiedMasterPwd('');
                      showNotice('ok', 'Holiday settings locked.');
                    }}
                    className="text-xs font-bold px-3 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 flex items-center gap-1"
                  >
                    <Lock size={12} /> Lock Settings
                  </button>
                </div>
              )}

              {!isSettingsUnlocked && (
                <div className="absolute inset-0 z-10 bg-white/75 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
                  <div className="bg-white p-4 rounded-2xl shadow-md mb-3 text-indigo-600 border border-indigo-100">
                    <Lock size={30} />
                  </div>
                  <h3 className="text-lg font-black text-slate-900 mb-1">
                    Holiday Settings are Locked
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 mb-4 max-w-sm">
                    Enter server-verified master password to add holidays, shift LPG targets, or
                    configure yearly weekends.
                  </p>
                  <button
                    type="button"
                    onClick={() => requestAction('unlock_settings')}
                    className="px-6 py-2.5 bg-indigo-600 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md hover:bg-indigo-700 transition flex items-center gap-2"
                  >
                    <Unlock size={16} /> Unlock Settings
                  </button>
                </div>
              )}

              <div
                className={`p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 ${
                  !isSettingsUnlocked ? 'opacity-30 pointer-events-none select-none' : ''
                }`}
              >
                {/* Card 1: Add Holiday */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <PlusCircle size={16} className="text-indigo-600" /> Add Holiday
                  </h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (manualAddDate && manualAddDesc) {
                        requestAction('manual_add', {
                          date: manualAddDate,
                          desc: manualAddDesc,
                        });
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <input
                      type="date"
                      required
                      value={manualAddDate}
                      onChange={(e) => setManualAddDate(e.target.value)}
                      title="Holiday Date"
                      className="w-full px-3 py-2 text-xs font-bold text-slate-900 border border-slate-300 rounded-lg bg-white focus:border-indigo-500 outline-none"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Description (e.g. Public Holiday)"
                      value={manualAddDesc}
                      onChange={(e) => setManualAddDesc(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold text-slate-900 border border-slate-300 rounded-lg bg-white focus:border-indigo-500 outline-none"
                    />
                    <button
                      type="submit"
                      disabled={mutating}
                      className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg shadow-xs transition disabled:opacity-50"
                    >
                      Save Holiday
                    </button>
                  </form>
                </div>

                {/* Card 2: Shift Targets */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <ArrowRightLeft size={16} className="text-indigo-600" /> Shift Targets
                  </h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (shiftFromDate && shiftToDate) {
                        requestAction('shift_target', {
                          hDate: shiftFromDate,
                          sDate: shiftToDate,
                        });
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                        From Date (Holiday)
                      </label>
                      <input
                        type="date"
                        required
                        value={shiftFromDate}
                        onChange={(e) => setShiftFromDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold text-slate-900 border border-slate-300 rounded-lg bg-white focus:border-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                        Shift Targets To Date
                      </label>
                      <input
                        type="date"
                        required
                        value={shiftToDate}
                        onChange={(e) => setShiftToDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold text-slate-900 border border-slate-300 rounded-lg bg-white focus:border-indigo-500 outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={mutating}
                      className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg shadow-xs transition disabled:opacity-50"
                    >
                      Apply Shift Safely
                    </button>
                  </form>
                </div>

                {/* Card 3: Excel Upload */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 flex flex-col justify-between">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <UploadCloud size={16} className="text-indigo-600" /> Excel Upload
                  </h3>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={downloadDemo}
                      className="w-full py-2 border-2 border-emerald-500 text-emerald-700 bg-white font-extrabold text-xs rounded-lg hover:bg-emerald-50 flex items-center justify-center gap-1.5 transition"
                    >
                      <Download size={14} /> Styled Demo Format
                    </button>
                    <label className="w-full py-2.5 bg-slate-900 text-white font-extrabold text-xs rounded-lg hover:bg-black flex items-center justify-center gap-1.5 cursor-pointer transition">
                      <FileSpreadsheet size={14} /> Upload Holiday Excel
                      <input
                        type="file"
                        accept=".xlsx, .xls"
                        className="hidden"
                        ref={fileInputRef}
                        onChange={handleExcelUpload}
                      />
                    </label>
                  </div>
                </div>

                {/* Card 4: Auto Weekends */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 flex flex-col justify-between">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Target size={16} className="text-indigo-600" /> Auto Weekends
                  </h3>
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, idx) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          setWeeklyDays((prev) =>
                            prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                          )
                        }
                        className={`px-2.5 py-1.5 text-[11px] font-black rounded-lg border transition ${
                          weeklyDays.includes(idx)
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() =>
                      requestAction('yearly_weekends', { year: viewYear, weeklyDays })
                    }
                    className="w-full py-2 bg-indigo-50 text-indigo-800 font-black text-xs rounded-lg border border-indigo-200 hover:bg-indigo-100 transition disabled:opacity-50"
                  >
                    Set Weekends for {viewYear}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}