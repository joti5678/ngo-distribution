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
  FileText,
  Filter,
  LayoutGrid,
  List,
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
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';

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

function getGmt6NowDisplay(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh24 = nowGmt6.getUTCHours();
  const min = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`;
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

function getDayOfWeekUtc(isoDate: string): number {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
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

// প্রতিদিনের জন্য আলাদা স্পোর্টি কালার প্যাটার্ন (Day Cards View)
function getSportyDayCardStyle(params: {
  dayOfWeek: number;
  isToday: boolean;
  isPublicHoliday: boolean;
  isWeekend: boolean;
  isWorkingOverride: boolean;
  isOverachieved: boolean;
}): { cardCls: string; badgeCls: string } {
  const {
    dayOfWeek,
    isToday,
    isPublicHoliday,
    isWeekend,
    isWorkingOverride,
    isOverachieved,
  } = params;

  let cardCls = '';
  let badgeCls = '';

  if (isPublicHoliday) {
    cardCls =
      'bg-gradient-to-br from-rose-50 via-pink-50/70 to-red-50/80 border-rose-300 border-t-4 border-t-rose-500';
    badgeCls = 'bg-gradient-to-br from-rose-600 to-pink-600 text-white shadow-sm';
  } else if (isWeekend) {
    cardCls =
      'bg-gradient-to-br from-amber-50 via-orange-50/50 to-yellow-50/80 border-amber-300 border-t-4 border-t-amber-500';
    badgeCls = 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm';
  } else if (isOverachieved) {
    cardCls =
      'bg-gradient-to-br from-emerald-50 via-teal-50/70 to-cyan-50/80 border-emerald-300 border-t-4 border-t-emerald-500';
    badgeCls = 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-sm';
  } else if (isWorkingOverride) {
    cardCls =
      'bg-gradient-to-br from-teal-50 via-emerald-50/60 to-white border-teal-300 border-t-4 border-t-teal-500';
    badgeCls = 'bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-sm';
  } else {
    // রবি থেকে শনি — প্রতিটি কর্মদিবসের জন্য আলাদা স্পোর্টি কালার প্যাটার্ন
    const weekdayThemes: Record<number, { cardCls: string; badgeCls: string }> = {
      0: {
        // Sunday
        cardCls:
          'bg-gradient-to-br from-sky-50/90 via-white to-blue-50/80 border-sky-200 border-t-4 border-t-sky-500',
        badgeCls: 'bg-gradient-to-br from-sky-600 to-blue-600 text-white shadow-sm',
      },
      1: {
        // Monday
        cardCls:
          'bg-gradient-to-br from-indigo-50/90 via-white to-slate-50/80 border-indigo-200 border-t-4 border-t-indigo-500',
        badgeCls: 'bg-gradient-to-br from-indigo-600 to-blue-700 text-white shadow-sm',
      },
      2: {
        // Tuesday
        cardCls:
          'bg-gradient-to-br from-emerald-50/85 via-white to-teal-50/75 border-emerald-200 border-t-4 border-t-emerald-500',
        badgeCls: 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-sm',
      },
      3: {
        // Wednesday
        cardCls:
          'bg-gradient-to-br from-cyan-50/90 via-white to-sky-50/75 border-cyan-200 border-t-4 border-t-cyan-500',
        badgeCls: 'bg-gradient-to-br from-cyan-600 to-sky-700 text-white shadow-sm',
      },
      4: {
        // Thursday
        cardCls:
          'bg-gradient-to-br from-violet-50/90 via-white to-fuchsia-50/75 border-violet-200 border-t-4 border-t-violet-500',
        badgeCls: 'bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-sm',
      },
      5: {
        // Friday (if marked working)
        cardCls:
          'bg-gradient-to-br from-orange-50/85 via-white to-amber-50/75 border-orange-200 border-t-4 border-t-orange-500',
        badgeCls: 'bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-sm',
      },
      6: {
        // Saturday (if marked working)
        cardCls:
          'bg-gradient-to-br from-blue-50/85 via-white to-indigo-50/75 border-blue-200 border-t-4 border-t-blue-500',
        badgeCls: 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm',
      },
    };
    const picked = weekdayThemes[dayOfWeek] || weekdayThemes[0];
    cardCls = picked.cardCls;
    badgeCls = picked.badgeCls;
  }

  if (isToday) {
    cardCls += ' ring-2 ring-indigo-600 shadow-md';
    badgeCls = 'bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-500 text-white shadow-md';
  }

  return { cardCls, badgeCls };
}

export default function HolidayCalendarAdvanced() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const settingsSectionRef = useRef<HTMLDivElement>(null);

  // সার্ভার-ভেরিফাইড ইউজার স্কোপ
  const [noDpAssigned, setNoDpAssigned] = useState(false);

  // GMT+6 Calendar State
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [viewYear, setViewYear] = useState<number>(0);
  const [viewMonth, setViewMonth] = useState<number>(0); // 1 - 12

  // Responsive View Mode ('grid' | 'cards') + Cards Quick Filter
  const [viewMode, setViewMode] = useState<'grid' | 'cards'>('grid');
  const [cardFilter, setCardFilter] = useState<'all' | 'targets' | 'achieved' | 'holidays'>('all');

  // Data States
  const [fetching, setFetching] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [dailyStats, setDailyStats] = useState<Record<string, Record<string, DayBucket>>>({});
  const [monthlyBacklogs, setMonthlyBacklogs] = useState<Record<string, number>>({ ALL: 0 });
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

  // ১. GMT+6 আজকের তারিখ সেট
  useEffect(() => {
    const today = getTodayGmt6();
    const [y, m] = today.split('-').map(Number);
    setTodayGmt6(today);
    setViewYear(y);
    setViewMonth(m);
  }, []);

  // ২. সিকিউর সার্ভার API থেকে ক্যালেন্ডার ও ব্যাকলগ ডেটা লোড
  const fetchCalendarData = useCallback(async () => {
    if (!viewYear || !viewMonth) return;
    setFetching(true);
    try {
      const params = new URLSearchParams({
        year: String(viewYear),
        month: String(viewMonth),
      });

      const res = await fetch(`/api/dp/holiday-calendar?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load calendar data');

      if (data.today_gmt6) setTodayGmt6(data.today_gmt6);
      setNoDpAssigned(Boolean(data.no_dp_assigned || data.auth_user?.no_dp_assigned));

      const allowedDps: DpItem[] = data.distribution_points || [];
      setSystemDps(allowedDps);
      setHolidays(data.holidays || []);
      setDailyStats(data.daily_stats || {});
      setMonthlyBacklogs(data.monthly_backlogs || { ALL: 0 });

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
  }, [viewYear, viewMonth]);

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

  // Monthly Statistics (Daily Targets + Monthly Backlog = Grand Monthly Target)
  const monthSummary = useMemo(() => {
    let workingDays = 0;
    let weekends = 0;
    let publicHolidays = 0;
    let maxTarget = 0;
    let totalDailyTarget = 0;
    let totalMonthlyAchieved = 0;

    if (!viewYear || !viewMonth) {
      return {
        workingDays,
        weekends,
        publicHolidays,
        maxTarget,
        totalDailyTarget,
        monthlyBacklog: 0,
        grandMonthlyTarget: 0,
        totalMonthlyAchieved,
        monthlyRemaining: 0,
        monthlyOverachieved: 0,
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
      totalDailyTarget += b.target;
      totalMonthlyAchieved += b.lpg_achieved_hh || b.lpg_achieved_qty;
    }

    const monthlyBacklog = Math.max(0, Number(monthlyBacklogs[selectedDp] || 0));
    const grandMonthlyTarget = totalDailyTarget + monthlyBacklog;
    const monthlyRemaining = Math.max(0, grandMonthlyTarget - totalMonthlyAchieved);
    const monthlyOverachieved = Math.max(0, totalMonthlyAchieved - grandMonthlyTarget);
    const monthlyPct =
      grandMonthlyTarget > 0
        ? Math.round((totalMonthlyAchieved / grandMonthlyTarget) * 1000) / 10
        : 0;

    return {
      workingDays,
      weekends,
      publicHolidays,
      maxTarget,
      totalDailyTarget,
      monthlyBacklog,
      grandMonthlyTarget,
      totalMonthlyAchieved,
      monthlyRemaining,
      monthlyOverachieved,
      monthlyPct,
    };
  }, [viewYear, viewMonth, daysInMonth, holidayByDate, dailyStats, monthlyBacklogs, selectedDp]);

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
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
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

  // Styled Excel Export (Includes Monthly Backlog Row before Grand Total + LPG Refill Distributed + Overachieved)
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
        { key: 'date', header: 'Date', width: 15, align: 'center' },
        { key: 'day', header: 'Day', width: 13, align: 'center' },
        { key: 'status', header: 'Day Status', width: 24, align: 'left' },
        { key: 'shift', header: 'Shift Info', width: 22, align: 'center' },
        { key: 'target', header: 'LPG Target', width: 14, align: 'right', numFmt: '#,##0' },
        {
          key: 'achieved',
          header: 'LPG Refill Distributed',
          width: 20,
          align: 'right',
          numFmt: '#,##0',
        },
        { key: 'remaining', header: 'Remaining', width: 14, align: 'right', numFmt: '#,##0' },
        {
          key: 'overachieved',
          header: 'Overachieved (+)',
          width: 17,
          align: 'right',
          numFmt: '+#,##0;-#,##0;0',
        },
        {
          key: 'pct',
          header: 'Achievement %',
          width: 16,
          align: 'right',
          numFmt: '0.0%',
          isProgressBar: true,
          progressColor: 'FF059669',
        },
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
          remaining: {
            formula: `MAX(0,E${rNum}-F${rNum})`,
            result: Math.max(0, b.target - achieved),
          },
          overachieved: {
            formula: `MAX(0,F${rNum}-E${rNum})`,
            result: Math.max(0, achieved - b.target),
          },
          pct: {
            formula: `IF(E${rNum}>0,F${rNum}/E${rNum},0)`,
            result: b.target > 0 ? achieved / b.target : 0,
          },
        });
      }

      // Grand Total-এর ঠিক আগে Monthly Backlog রো যুক্ত
      const backlogRowNum = firstDataRow + excelRows.length;
      excelRows.push({
        date: 'MONTHLY BACKLOG',
        day: 'Pending HHs',
        status: 'Carried-over Monthly Backlog',
        shift: '-',
        target: monthSummary.monthlyBacklog,
        achieved: 0,
        remaining: {
          formula: `MAX(0,E${backlogRowNum}-F${backlogRowNum})`,
          result: monthSummary.monthlyBacklog,
        },
        overachieved: 0,
        pct: 0,
      });

      const lastRow = firstDataRow + excelRows.length - 1; // includes Backlog row
      const totRow = lastRow + 1;

      await exportStyledExcelWorkbook(
        `DP_Calendar_${monthLabel.replace(/\s+/g, '_')}.xlsx`,
        [
          {
            sheetName: monthLabel.slice(0, 31),
            title: `DP Calendar — LPG Refill Target & Distribution (${monthLabel})`,
            subtitle: `Location: ${dpLabel}  |  Daily Target: ${monthSummary.totalDailyTarget.toLocaleString()} + Backlog: ${monthSummary.monthlyBacklog.toLocaleString()} = ${monthSummary.grandMonthlyTarget.toLocaleString()}  |  Working Days: ${monthSummary.workingDays}  |  Weekends: ${monthSummary.weekends}  |  Holidays: ${monthSummary.publicHolidays}`,
            columns: cols,
            rows: excelRows,
            totalsRow: {
              date: 'GRAND TOTAL',
              day: `${daysInMonth} Days + Backlog`,
              status: 'Daily Targets + Monthly Backlog',
              shift: '',
              target: { formula: `SUM(E${firstDataRow}:E${lastRow})` },
              achieved: { formula: `SUM(F${firstDataRow}:F${lastRow})` },
              remaining: { formula: `MAX(0,E${totRow}-F${totRow})` },
              overachieved: { formula: `MAX(0,F${totRow}-E${totRow})` },
              pct: { formula: `IF(E${totRow}>0,F${totRow}/E${totRow},0)` },
            },
          },
        ]
      );
    } finally {
      setExportingExcel(false);
    }
  };

  // PDF Export (Daily Table + Daily Subtotal + Monthly Backlog + Grand Total)
  const exportMonthCalendarPDF = () => {
    if (!viewYear || !viewMonth) return;
    const monthLabel = getMonthTitle(viewYear, viewMonth);
    const dpLabel =
      selectedDp === 'ALL'
        ? `All Locations (${systemDps.length} DPs)`
        : systemDps.find((d) => d.id === selectedDp)?.name || 'Selected DP';

    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`DP Calendar — LPG Refill Target & Distribution (${monthLabel})`, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Location: ${dpLabel}  |  Target: ${monthSummary.totalDailyTarget.toLocaleString()} + Backlog: ${monthSummary.monthlyBacklog.toLocaleString()} = ${monthSummary.grandMonthlyTarget.toLocaleString()}  |  LPG Refill Distributed: ${monthSummary.totalMonthlyAchieved.toLocaleString()} (${monthSummary.monthlyPct}%)`,
      14,
      21
    );
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Working Days: ${monthSummary.workingDays}  |  Weekends: ${monthSummary.weekends}  |  Public Holidays: ${monthSummary.publicHolidays}  |  Generated (GMT+6): ${getGmt6NowDisplay()}`,
      14,
      26
    );

    const bodyRows: any[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = formatDateString(viewYear, viewMonth, d);
      const hRec = holidayByDate.get(ds);
      const incoming = shiftedIncomingByDate.get(ds) || [];
      const b = dailyStats[ds]?.[selectedDp] || EMPTY_BUCKET;
      const achieved = b.lpg_achieved_hh || b.lpg_achieved_qty;
      const remaining = Math.max(0, b.target - achieved);
      const over = Math.max(0, achieved - b.target);
      const pctNum =
        b.target > 0
          ? Math.round((achieved / b.target) * 1000) / 10
          : achieved > 0
          ? 100
          : 0;

      let statusText = 'Working Day';
      if (hRec) {
        statusText = hRec.description.includes('[Working Day]')
          ? `${hRec.description.replace(' [Working Day]', '')} (Working)`
          : hRec.description;
      }

      let shiftText = '-';
      if (hRec?.shift_to_date && hRec.shift_to_date !== ds) {
        shiftText = `Shifted -> ${formatShortDate(hRec.shift_to_date)}`;
      } else if (incoming.length > 0) {
        shiftText = `From ${incoming.map((x) => formatShortDate(x.holiday_date)).join(', ')}`;
      }

      const balanceText =
        over > 0 ? `Overachieved +${over.toLocaleString()}` : remaining.toLocaleString();

      bodyRows.push([
        formatShortDate(ds),
        getDayName(ds),
        statusText,
        shiftText,
        b.target.toLocaleString(),
        achieved.toLocaleString(),
        balanceText,
        b.target > 0 || achieved > 0 ? `${pctNum}%` : '-',
      ]);
    }

    // Daily Subtotal, Monthly Backlog & Grand Total Rows
    const dailyOver = Math.max(0, monthSummary.totalMonthlyAchieved - monthSummary.totalDailyTarget);
    const dailyRem = Math.max(0, monthSummary.totalDailyTarget - monthSummary.totalMonthlyAchieved);
    const dailyPct =
      monthSummary.totalDailyTarget > 0
        ? Math.round((monthSummary.totalMonthlyAchieved / monthSummary.totalDailyTarget) * 1000) /
          10
        : 0;

    const dailySubtotalIdx = bodyRows.length;
    bodyRows.push([
      'DAILY SUBTOTAL',
      `${daysInMonth} Days`,
      `Working: ${monthSummary.workingDays} | Off: ${monthSummary.weekends + monthSummary.publicHolidays}`,
      '-',
      monthSummary.totalDailyTarget.toLocaleString(),
      monthSummary.totalMonthlyAchieved.toLocaleString(),
      dailyOver > 0 ? `Overachieved +${dailyOver.toLocaleString()}` : dailyRem.toLocaleString(),
      `${dailyPct}%`,
    ]);

    const backlogIdx = bodyRows.length;
    bodyRows.push([
      'MONTHLY BACKLOG',
      'Pending HHs',
      'Carried-over Monthly Backlog',
      '-',
      monthSummary.monthlyBacklog.toLocaleString(),
      '0',
      monthSummary.monthlyBacklog.toLocaleString(),
      '-',
    ]);

    const grandTotalIdx = bodyRows.length;
    bodyRows.push([
      'GRAND TOTAL',
      'Daily + Backlog',
      `${monthSummary.totalDailyTarget.toLocaleString()} + ${monthSummary.monthlyBacklog.toLocaleString()}`,
      '-',
      monthSummary.grandMonthlyTarget.toLocaleString(),
      monthSummary.totalMonthlyAchieved.toLocaleString(),
      monthSummary.monthlyOverachieved > 0
        ? `Overachieved +${monthSummary.monthlyOverachieved.toLocaleString()}`
        : monthSummary.monthlyRemaining.toLocaleString(),
      `${monthSummary.monthlyPct}%`,
    ]);

    autoTable(doc, {
      head: [
        [
          'Date',
          'Day',
          'Day Status',
          'Shift Info',
          'LPG Target',
          'LPG Refill Distributed',
          'Remaining / Overachieved',
          'Ach. %',
        ],
      ],
      body: bodyRows,
      startY: 31,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const rowIdx = data.row.index;
        const cellText = String(data.cell.raw || '');
        if (data.column.index === 6 && cellText.startsWith('Overachieved')) {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        }
        if (rowIdx === dailySubtotalIdx) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.fontStyle = 'bold';
        } else if (rowIdx === backlogIdx) {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [146, 64, 14];
          data.cell.styles.fontStyle = 'bold';
        } else if (rowIdx === grandTotalIdx) {
          data.cell.styles.fillColor = [30, 27, 75];
          data.cell.styles.textColor = [255, 255, 255];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    doc.save(`DP_Calendar_${monthLabel.replace(/\s+/g, '_')}.pdf`);
  };

  // Excel Upload Handler
  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'binary' });
        const rawSheet = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(rawSheet, { header: 1 }) as any[][];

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

  // Build Detailed Info Object for Any Date (Includes Overachieved Calculation)
  const getDayDetails = useCallback(
    (dateStr: string) => {
      const bucket = dailyStats[dateStr]?.[selectedDp] || EMPTY_BUCKET;
      const holidayInfo = holidayByDate.get(dateStr) || null;
      const incomingShifts = shiftedIncomingByDate.get(dateStr) || [];
      const achieved = bucket.lpg_achieved_hh || bucket.lpg_achieved_qty;
      const remaining = Math.max(0, bucket.target - achieved);
      const overachieved = Math.max(0, achieved - bucket.target);
      const isOverachieved = achieved > bucket.target && achieved > 0;
      const pct =
        bucket.target > 0
          ? Math.round((achieved / bucket.target) * 1000) / 10
          : achieved > 0
          ? 100
          : 0;
      const barPct = Math.min(100, pct);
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
                  overachieved: Math.max(0, dpAch - b.target),
                };
              })
              .filter((x) => x.target > 0 || x.achieved > 0)
          : [];

      const isWorkingOverride = Boolean(holidayInfo?.description.includes('[Working Day]'));
      const isWeekend = Boolean(
        holidayInfo && !isWorkingOverride && holidayInfo.description.toLowerCase().includes('weekend')
      );
      const isPublicHoliday = Boolean(holidayInfo && !isWorkingOverride && !isWeekend);

      const displayHolidayDesc = holidayInfo
        ? holidayInfo.description
            .replace(/Weekly Weekend/gi, 'Weekend')
            .replace(' [Working Day]', '')
        : '';

      return {
        dateStr,
        dayOfWeek: getDayOfWeekUtc(dateStr),
        prettyDate: formatFullPrettyDate(dateStr),
        shortDate: formatShortDate(dateStr),
        dayName: getDayName(dateStr),
        bucket,
        holidayInfo,
        incomingShifts,
        achieved,
        remaining,
        overachieved,
        isOverachieved,
        pct,
        barPct,
        isPastOrToday,
        isWorkingOverride,
        isWeekend,
        isPublicHoliday,
        displayHolidayDesc,
        dpBreakdown,
      };
    },
    [dailyStats, selectedDp, holidayByDate, shiftedIncomingByDate, todayGmt6, systemDps]
  );

  // Precomputed full month day items
  const monthDaysList = useMemo(() => {
    if (!viewYear || !viewMonth) return [];
    const list = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = formatDateString(viewYear, viewMonth, d);
      list.push({ dayNum: d, ...getDayDetails(dateStr) });
    }
    return list;
  }, [viewYear, viewMonth, daysInMonth, getDayDetails]);

  const filteredDayCards = useMemo(() => {
    return monthDaysList.filter((item) => {
      if (cardFilter === 'targets') return item.bucket.target > 0;
      if (cardFilter === 'achieved') return item.achieved > 0;
      if (cardFilter === 'holidays') return item.isWeekend || item.isPublicHoliday;
      return true;
    });
  }, [monthDaysList, cardFilter]);

  const getHeatmapPill = (val: number, max: number) => {
    if (val <= 0) return 'bg-slate-100 text-slate-400 border-slate-200';
    if (max <= 0) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    const ratio = val / max;
    if (ratio > 0.65) return 'bg-rose-50 text-rose-700 border-rose-200';
    if (ratio > 0.3) return 'bg-sky-50 text-sky-800 border-sky-200';
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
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
      {/* Master Password Modal */}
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

      {/* Pinned Day Full Inspector Modal (On Click / Tap) */}
      {pinnedDetails && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-3 sm:p-4"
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

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {pinnedDetails.holidayInfo ? (
                  <span
                    className={`px-2.5 py-1 rounded-full font-extrabold border ${
                      pinnedDetails.isWorkingOverride
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : pinnedDetails.isWeekend
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-rose-50 text-rose-800 border-rose-300'
                    }`}
                  >
                    {pinnedDetails.displayHolidayDesc}
                    {pinnedDetails.isWorkingOverride ? ' (Marked Working Day)' : ''}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    ✓ Regular Working Day
                  </span>
                )}

                {pinnedDetails.isOverachieved && (
                  <span className="px-2.5 py-1 rounded-full font-black bg-emerald-600 text-white shadow-2xs">
                    ★ Overachieved +{pinnedDetails.overachieved.toLocaleString()}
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

              <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-emerald-50 border-2 border-indigo-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wide text-indigo-950">
                    LPG Refill Performance
                  </span>
                  <span className="text-sm font-black text-emerald-700 tabular-nums">
                    {pinnedDetails.pct}% Achieved
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all"
                    style={{ width: `${pinnedDetails.barPct}%` }}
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

                  {pinnedDetails.isOverachieved ? (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border-2 border-emerald-400">
                      <span className="block text-[9px] font-black uppercase text-emerald-700">
                        Overachieved
                      </span>
                      <span className="text-base font-black text-emerald-700 tabular-nums">
                        +{pinnedDetails.overachieved.toLocaleString()}
                      </span>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-white border border-violet-200">
                      <span className="block text-[9px] font-extrabold uppercase text-violet-700">
                        Remaining
                      </span>
                      <span className="text-base font-black text-violet-900 tabular-nums">
                        {pinnedDetails.remaining.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {(pinnedDetails.bucket.lpg_achieved_qty > 0 ||
                pinnedDetails.bucket.report_count > 0) && (
                <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase text-slate-500 block">
                      LPG Refill Distribution &amp; Submissions
                    </span>
                    <span className="font-bold text-slate-800">
                      LPG Refill Distributed:{' '}
                      <strong className="text-emerald-700">
                        {pinnedDetails.bucket.lpg_achieved_qty.toLocaleString()} Qty
                      </strong>{' '}
                      ({pinnedDetails.bucket.lpg_achieved_hh.toLocaleString()} HH)
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-black text-indigo-700">
                    {pinnedDetails.bucket.report_count} Report(s)
                  </span>
                </div>
              )}

              {selectedDp === 'ALL' && pinnedDetails.dpBreakdown.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                    DP-Wise Breakdown ({pinnedDetails.dpBreakdown.length} DPs)
                  </div>
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {pinnedDetails.dpBreakdown.map((dpRow) => {
                      const dpPct =
                        dpRow.target > 0
                          ? Math.round((dpRow.achieved / dpRow.target) * 100)
                          : dpRow.achieved > 0
                          ? 100
                          : 0;
                      return (
                        <div
                          key={dpRow.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                        >
                          <span className="font-bold text-slate-800 truncate">{dpRow.name}</span>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="text-slate-600 font-bold">
                              {dpRow.target.toLocaleString()}
                            </span>
                            <span className="text-emerald-700 font-black">
                              ✓ {dpRow.achieved.toLocaleString()}
                            </span>
                            {dpRow.overachieved > 0 && (
                              <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                +{dpRow.overachieved.toLocaleString()}
                              </span>
                            )}
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 w-12 text-center">
                              {dpPct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleQuickPrefillAction('holiday', pinnedDetails.dateStr)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold text-xs transition"
                >
                  + Set Holiday on {pinnedDetails.shortDate}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPrefillAction('shift', pinnedDetails.dateStr)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-extrabold text-xs transition"
                >
                  ⇄ Shift Targets From Here
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="px-2.5 sm:px-4 md:px-6 pt-4 md:pt-6 max-w-[1520px] mx-auto space-y-5">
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

        {/* Header, DP Filter & Excel + PDF Export Buttons */}
        <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => router.back()}
              className="p-2.5 bg-white rounded-full shadow-xs hover:bg-slate-100 border border-slate-200 text-slate-700 transition shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight truncate">
                DP Calendar
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 font-semibold">
                Tap any day card for full breakdown • Switch Grid or Day Cards anytime
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border-2 border-indigo-200 shadow-xs flex-1 sm:min-w-[250px]">
              <Filter size={15} className="text-indigo-600 shrink-0" />
              <select
                value={selectedDp}
                onChange={(e) => setSelectedDp(e.target.value)}
                disabled={systemDps.length === 0}
                className="bg-transparent text-xs md:text-sm font-extrabold text-slate-900 focus:outline-none cursor-pointer w-full min-w-0"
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

            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={exportMonthCalendarExcel}
                disabled={exportingExcel || noDpAssigned}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <Download size={15} />
                <span>{exportingExcel ? 'Exporting...' : 'Export Excel'}</span>
              </button>

              <button
                type="button"
                onClick={exportMonthCalendarPDF}
                disabled={noDpAssigned}
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <FileText size={15} />
                <span>Export PDF</span>
              </button>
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
            {/* Top 4 Sporty KPI Cards (4th Card Includes Monthly Backlog + Grand Total) */}
            <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 md:gap-4">
              <div className="lg:col-span-3 bg-white p-3.5 md:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between hover:border-emerald-300 transition">
                <div>
                  <p className="text-[10px] md:text-xs font-extrabold uppercase tracking-wide text-slate-500">
                    Working Days ({getMonthShort(viewYear, viewMonth)})
                  </p>
                  <h3 className="text-2xl md:text-3xl font-black text-emerald-600 mt-1 tabular-nums">
                    {monthSummary.workingDays}
                  </h3>
                </div>
                <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-100 shrink-0">
                  <Briefcase className="text-emerald-600" size={18} />
                </div>
              </div>

              <div className="lg:col-span-2 bg-white p-3.5 md:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between hover:border-amber-300 transition">
                <div>
                  <p className="text-[10px] md:text-xs font-extrabold uppercase tracking-wide text-slate-500">
                    Weekends ({getMonthShort(viewYear, viewMonth)})
                  </p>
                  <h3 className="text-2xl md:text-3xl font-black text-amber-500 mt-1 tabular-nums">
                    {monthSummary.weekends}
                  </h3>
                </div>
                <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-100 shrink-0">
                  <CalendarIcon className="text-amber-500" size={18} />
                </div>
              </div>

              <div className="lg:col-span-2 bg-white p-3.5 md:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between hover:border-rose-300 transition">
                <div>
                  <p className="text-[10px] md:text-xs font-extrabold uppercase tracking-wide text-slate-500">
                    Holidays ({getMonthShort(viewYear, viewMonth)})
                  </p>
                  <h3 className="text-2xl md:text-3xl font-black text-rose-600 mt-1 tabular-nums">
                    {monthSummary.publicHolidays}
                  </h3>
                </div>
                <div className="p-2.5 bg-rose-50 rounded-xl border border-rose-100 shrink-0">
                  <Settings className="text-rose-600" size={18} />
                </div>
              </div>

              {/* 4th KPI Card: Achieved / Daily Target + Backlog = Grand Total */}
              <div className="col-span-2 lg:col-span-5 bg-gradient-to-br from-slate-950 via-indigo-950 to-indigo-900 text-white p-4 md:p-5 rounded-2xl shadow-md border border-indigo-800 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] md:text-xs font-extrabold uppercase tracking-wider text-indigo-200">
                    {getMonthShort(viewYear, viewMonth)} LPG Refill Target + Backlog
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {monthSummary.monthlyOverachieved > 0 && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 tabular-nums">
                        Overachieved +{monthSummary.monthlyOverachieved.toLocaleString()}
                      </span>
                    )}
                    <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 border border-emerald-400/35 tabular-nums">
                      {monthSummary.monthlyPct}%
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-2xl md:text-3xl font-black tabular-nums text-emerald-300 leading-none">
                    {monthSummary.totalMonthlyAchieved.toLocaleString()}
                  </span>
                  <div className="text-[11px] sm:text-xs font-bold text-indigo-100 tabular-nums flex flex-wrap items-center gap-1">
                    <span className="text-slate-300">/</span>
                    <span>{monthSummary.totalDailyTarget.toLocaleString()}</span>
                    <span className="text-amber-300 font-extrabold">
                      + Backlog {monthSummary.monthlyBacklog.toLocaleString()}
                    </span>
                    <span className="text-slate-300">=</span>
                    <span className="px-2 py-0.5 rounded-md bg-white/15 text-white font-black border border-white/15">
                      {monthSummary.grandMonthlyTarget.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, monthSummary.monthlyPct)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 1. Interactive Calendar Workspace (Grid View + Sporty Day Cards View) */}
            <div className="bg-white p-2.5 sm:p-4 md:p-5 rounded-2xl border border-slate-200 shadow-sm overflow-visible space-y-3.5">
              {/* Calendar Top Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5">
                  <h2 className="text-lg md:text-xl font-black text-slate-900">
                    {getMonthTitle(viewYear, viewMonth)}
                  </h2>
                  {fetching && (
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 animate-pulse">
                      Syncing...
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition ${
                        viewMode === 'grid'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <LayoutGrid size={13} />
                      <span>Grid</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('cards')}
                      className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition ${
                        viewMode === 'cards'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <List size={13} />
                      <span>Day Cards</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={goToTodayMonth}
                      className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs transition"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={prevMonth}
                      className="p-1.5 sm:p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
                      title="Previous Month"
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <button
                      type="button"
                      onClick={nextMonth}
                      className="p-1.5 sm:p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
                      title="Next Month"
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact Legend Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-[10px] sm:text-[11px] font-bold text-slate-600">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> Target
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Achieved / Overachieved
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Weekend
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Public Holiday
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" /> Shifted
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 font-semibold hidden sm:inline">
                  Click any day to open full DP breakdown
                </span>
              </div>

              {/* VIEW A: RESPONSIVE ZERO-TRUNCATION CALENDAR GRID */}
              {viewMode === 'grid' && (
                <div>
                  <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                      <div
                        key={day}
                        className={`text-center text-[10px] sm:text-xs font-black uppercase py-1.5 rounded-lg ${
                          day === 'Fri' || day === 'Sat'
                            ? 'text-rose-600 bg-rose-50/70'
                            : 'text-slate-600 bg-slate-100/80'
                        }`}
                      >
                        {day}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1 sm:gap-2 relative">
                    {Array.from({ length: firstDay }, (_, i) => (
                      <div
                        key={`blank-${i}`}
                        className="p-1 sm:p-2 rounded-xl border border-slate-100 bg-slate-50/60 min-h-[74px] sm:min-h-[108px] md:min-h-[120px]"
                      />
                    ))}

                    {monthDaysList.map((details, idx) => {
                      const d = details.dayNum;
                      const cellPosition = firstDay + idx;
                      const colIdx = cellPosition % 7;
                      const rowIdx = Math.floor(cellPosition / 7);
                      const dateStr = details.dateStr;
                      const isToday = dateStr === todayGmt6;
                      const isHovered = hoveredDate === dateStr;

                      const {
                        bucket,
                        holidayInfo,
                        incomingShifts,
                        achieved,
                        overachieved,
                        isOverachieved,
                        pct,
                        barPct,
                        isPastOrToday,
                        isWorkingOverride,
                        isWeekend,
                        isPublicHoliday,
                        displayHolidayDesc,
                      } = details;

                      const targetVal = bucket.target;
                      const isShiftedOut = Boolean(
                        holidayInfo?.shift_to_date && holidayInfo.shift_to_date !== dateStr
                      );
                      const isShiftedIn = incomingShifts.length > 0;

                      let cardTone = 'border-slate-200 bg-white hover:border-indigo-400';
                      if (isOverachieved) {
                        cardTone =
                          'border-emerald-300 border-l-[3px] sm:border-l-4 border-l-emerald-600 bg-emerald-50/35 hover:border-emerald-500';
                      } else if (isWorkingOverride) {
                        cardTone =
                          'border-emerald-200 border-l-[3px] sm:border-l-4 border-l-emerald-500 bg-emerald-50/20 hover:border-emerald-400';
                      } else if (isWeekend) {
                        cardTone =
                          'border-amber-200 border-l-[3px] sm:border-l-4 border-l-amber-400 bg-amber-50/40 hover:border-amber-400';
                      } else if (isPublicHoliday) {
                        cardTone =
                          'border-rose-200 border-l-[3px] sm:border-l-4 border-l-rose-500 bg-rose-50/40 hover:border-rose-400';
                      }

                      const todayRing = isToday
                        ? 'ring-2 ring-indigo-600 bg-indigo-50/70 shadow-sm'
                        : '';
                      const heatPill = getHeatmapPill(targetVal, monthSummary.maxTarget);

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
                          className={`p-1 sm:p-2 md:p-2.5 flex flex-col justify-between rounded-xl sm:rounded-2xl min-h-[76px] sm:min-h-[108px] md:min-h-[120px] border cursor-pointer transition-all relative hover:shadow-md ${cardTone} ${todayRing} ${
                            isHovered ? 'z-30' : 'z-0'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-0.5 w-full">
                            <span
                              className={`text-[11px] sm:text-sm md:text-base font-black leading-none ${
                                isToday
                                  ? 'text-white bg-indigo-600 px-1.5 sm:px-2 py-0.5 rounded-full shadow-2xs'
                                  : isPublicHoliday
                                  ? 'text-rose-700'
                                  : isWeekend
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {d}
                            </span>

                            <div className="flex items-center gap-0.5">
                              {(isShiftedOut || isShiftedIn) && (
                                <span
                                  className={`text-[8px] sm:text-[10px] font-black px-1 py-0.5 rounded ${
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

                              {isPastOrToday && targetVal > 0 && (
                                <span
                                  className={`hidden md:inline-block text-[9.5px] font-black px-1.5 py-0.5 rounded-full tabular-nums ${
                                    isOverachieved
                                      ? 'bg-emerald-600 text-white'
                                      : pct >= 100
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : pct > 0
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {Math.round(pct)}%
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="my-1 w-full space-y-1">
                            {targetVal > 0 ? (
                              <>
                                <div
                                  className={`px-0.5 sm:px-1.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg border text-center sm:flex sm:items-center sm:justify-between ${heatPill}`}
                                >
                                  <span className="hidden lg:inline text-[8.5px] font-extrabold uppercase tracking-wider opacity-75">
                                    Target
                                  </span>
                                  <span className="block text-[9.5px] sm:text-[11px] lg:text-xs font-black tabular-nums tracking-tighter sm:tracking-normal leading-tight whitespace-nowrap">
                                    {targetVal.toLocaleString()}
                                  </span>
                                </div>

                                {isPastOrToday && achieved > 0 && (
                                  <div className="px-0.5 sm:px-1.5 py-0.5 rounded-md sm:rounded-lg bg-emerald-600 text-white text-center sm:flex sm:items-center sm:justify-between shadow-2xs">
                                    <span className="hidden lg:inline text-[8.5px] font-extrabold uppercase opacity-90">
                                      {isOverachieved ? 'Over' : 'Done'}
                                    </span>
                                    <span className="block text-[9px] sm:text-[11px] font-black tabular-nums tracking-tighter sm:tracking-normal leading-tight whitespace-nowrap">
                                      <span className="hidden sm:inline">✓ </span>
                                      {achieved.toLocaleString()}
                                      {isOverachieved && (
                                        <span className="hidden xl:inline text-[9px] text-amber-200 ml-1">
                                          (+{overachieved.toLocaleString()})
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className="flex flex-col items-center justify-center py-0.5">
                                {isWeekend ? (
                                  <span className="text-[8.5px] sm:text-[10px] font-extrabold px-1 sm:px-2 py-0.5 rounded-md bg-amber-100/90 text-amber-800 border border-amber-200/80 leading-tight text-center">
                                    <span className="sm:hidden">Wknd</span>
                                    <span className="hidden sm:inline">Weekend</span>
                                  </span>
                                ) : isPublicHoliday ? (
                                  <span className="text-[8px] sm:text-[10px] font-extrabold px-1 sm:px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 leading-tight text-center line-clamp-2 break-words w-full">
                                    {displayHolidayDesc}
                                  </span>
                                ) : achieved > 0 ? (
                                  <div className="px-0.5 sm:px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-center w-full">
                                    <span className="block text-[9px] sm:text-[11px] font-black tabular-nums whitespace-nowrap">
                                      ✓ {achieved.toLocaleString()}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[9px] sm:text-[10px] font-bold text-slate-300">
                                    —
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="w-full space-y-1">
                            {targetVal > 0 && displayHolidayDesc && (
                              <p className="text-[8px] sm:text-[9.5px] font-extrabold text-slate-700 text-center leading-tight line-clamp-1">
                                {displayHolidayDesc}
                              </p>
                            )}
                            {isPastOrToday && targetVal > 0 && (
                              <div className="w-full h-1 sm:h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    pct >= 100
                                      ? 'bg-emerald-500'
                                      : pct >= 50
                                      ? 'bg-indigo-500'
                                      : pct > 0
                                      ? 'bg-amber-500'
                                      : 'bg-slate-300'
                                  }`}
                                  style={{ width: `${barPct}%` }}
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
                                  <p className="text-xs font-black text-white">
                                    {details.prettyDate}
                                  </p>
                                  <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                                    {holidayInfo
                                      ? `${displayHolidayDesc}${
                                          isWorkingOverride ? ' • Marked Working Day' : ''
                                        }`
                                      : 'Regular Working Day'}
                                  </p>
                                </div>
                                <span
                                  className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                    isToday
                                      ? 'bg-indigo-500 text-white'
                                      : isOverachieved
                                      ? 'bg-emerald-500 text-white'
                                      : isPastOrToday
                                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                                      : 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                                  }`}
                                >
                                  {isToday
                                    ? 'TODAY'
                                    : isPastOrToday
                                    ? `${pct}% Done`
                                    : 'UPCOMING'}
                                </span>
                              </div>

                              {(isShiftedOut || isShiftedIn) && (
                                <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/30 text-[10px] font-bold text-indigo-200 space-y-0.5">
                                  {isShiftedOut && holidayInfo?.shift_to_date && (
                                    <p>
                                      ⇄ Targets shifted →{' '}
                                      {formatShortDate(holidayInfo.shift_to_date)}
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
                                  {isOverachieved ? (
                                    <div className="p-2 rounded-xl bg-emerald-500/25 border border-emerald-400/50">
                                      <span className="block text-[8.5px] font-black uppercase text-emerald-200">
                                        Overachieved
                                      </span>
                                      <span className="text-sm font-black text-emerald-200 tabular-nums">
                                        +{overachieved.toLocaleString()}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="p-2 rounded-xl bg-violet-500/15 border border-violet-400/30">
                                      <span className="block text-[9px] font-bold uppercase text-violet-300">
                                        Remaining
                                      </span>
                                      <span className="text-sm font-black text-violet-200 tabular-nums">
                                        {details.remaining.toLocaleString()}
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {targetVal > 0 && (
                                  <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                                    <div
                                      className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 rounded-full"
                                      style={{ width: `${barPct}%` }}
                                    />
                                  </div>
                                )}

                                {bucket.lpg_achieved_qty > 0 && (
                                  <div className="flex items-center justify-between text-[10px] pt-1 text-slate-300">
                                    <span>LPG Refill Distributed:</span>
                                    <span className="font-black text-emerald-300">
                                      {bucket.lpg_achieved_qty.toLocaleString()} Qty (
                                      {bucket.lpg_achieved_hh.toLocaleString()} HH)
                                    </span>
                                  </div>
                                )}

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
                                        <span className="text-slate-200 truncate">
                                          {dpRow.name}
                                        </span>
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
                                        +{details.dpBreakdown.length - 4} more DP(s) — click date
                                        to view all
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
              )}

              {/* VIEW B: INTERACTIVE SPORTY DAY CARDS VIEW (Distinct Color Pattern Per Day) */}
              {viewMode === 'cards' && (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all', label: `All Days (${monthDaysList.length})` },
                      {
                        id: 'targets',
                        label: `With Target (${monthDaysList.filter((x) => x.bucket.target > 0).length})`,
                      },
                      {
                        id: 'achieved',
                        label: `Achieved (${monthDaysList.filter((x) => x.achieved > 0).length})`,
                      },
                      {
                        id: 'holidays',
                        label: `Holidays & Weekends (${
                          monthDaysList.filter((x) => x.isWeekend || x.isPublicHoliday).length
                        })`,
                      },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setCardFilter(pill.id as any)}
                        className={`px-3 py-1.5 rounded-full text-xs font-extrabold border transition ${
                          cardFilter === pill.id
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {filteredDayCards.length === 0 ? (
                    <div className="py-10 text-center text-xs font-bold text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                      No days match this filter for {getMonthTitle(viewYear, viewMonth)}.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                      {filteredDayCards.map((item) => {
                        const isToday = item.dateStr === todayGmt6;
                        const isShiftedOut = Boolean(
                          item.holidayInfo?.shift_to_date &&
                            item.holidayInfo.shift_to_date !== item.dateStr
                        );
                        const isShiftedIn = item.incomingShifts.length > 0;

                        const { cardCls, badgeCls } = getSportyDayCardStyle({
                          dayOfWeek: item.dayOfWeek,
                          isToday,
                          isPublicHoliday: item.isPublicHoliday,
                          isWeekend: item.isWeekend,
                          isWorkingOverride: item.isWorkingOverride,
                          isOverachieved: item.isOverachieved,
                        });

                        return (
                          <div
                            key={item.dateStr}
                            onClick={() => setPinnedDate(item.dateStr)}
                            className={`rounded-2xl border p-3.5 shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between space-y-3 ${cardCls}`}
                          >
                            {/* Card Header */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 font-black ${badgeCls}`}
                                >
                                  <span className="text-base leading-none">{item.dayNum}</span>
                                  <span className="text-[8.5px] uppercase tracking-wider opacity-90 mt-0.5">
                                    {item.dayName.slice(0, 3)}
                                  </span>
                                </div>
                                <div>
                                  <p className="text-xs font-black text-slate-900 leading-tight">
                                    {item.shortDate} {viewYear}
                                  </p>
                                  <p className="text-[10.5px] font-bold text-slate-600 mt-0.5">
                                    {item.holidayInfo
                                      ? `${item.displayHolidayDesc}${
                                          item.isWorkingOverride ? ' (Working)' : ''
                                        }`
                                      : 'Working Day'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-col items-end gap-1 shrink-0">
                                {isToday && (
                                  <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-indigo-600 text-white shadow-2xs">
                                    TODAY
                                  </span>
                                )}
                                {(item.bucket.target > 0 || item.achieved > 0) && (
                                  <span
                                    className={`text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                                      item.isOverachieved
                                        ? 'bg-emerald-600 text-white shadow-2xs'
                                        : item.pct >= 100
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                        : item.pct > 0
                                        ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                        : 'bg-white/90 text-slate-600 border border-slate-200'
                                    }`}
                                  >
                                    {item.pct}%
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Overachieved / Shift Badges */}
                            {(item.isOverachieved || isShiftedOut || isShiftedIn) && (
                              <div className="flex flex-wrap gap-1 text-[9.5px] font-extrabold">
                                {item.isOverachieved && (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                                    ★ Overachieved +{item.overachieved.toLocaleString()}
                                  </span>
                                )}
                                {isShiftedOut && item.holidayInfo?.shift_to_date && (
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800">
                                    ⇄ Shifted → {formatShortDate(item.holidayInfo.shift_to_date)}
                                  </span>
                                )}
                                {isShiftedIn && (
                                  <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800">
                                    ↙ From{' '}
                                    {item.incomingShifts
                                      .map((x) => formatShortDate(x.holiday_date))
                                      .join(', ')}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* 3-Column Full Metrics (Target | Achieved | Remaining / Overachieved) */}
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="p-2 rounded-xl bg-white/90 border border-sky-200 shadow-2xs">
                                <span className="block text-[8.5px] font-extrabold uppercase text-sky-700">
                                  Target
                                </span>
                                <span className="text-sm font-black text-slate-900 tabular-nums">
                                  {item.bucket.target.toLocaleString()}
                                </span>
                              </div>

                              <div className="p-2 rounded-xl bg-white/90 border border-emerald-200 shadow-2xs">
                                <span className="block text-[8.5px] font-extrabold uppercase text-emerald-700">
                                  Achieved
                                </span>
                                <span className="text-sm font-black text-emerald-800 tabular-nums">
                                  {item.achieved.toLocaleString()}
                                </span>
                              </div>

                              {item.isOverachieved ? (
                                <div className="p-2 rounded-xl bg-emerald-600 text-white border border-emerald-700 shadow-2xs">
                                  <span className="block text-[8px] font-black uppercase tracking-tight text-emerald-100">
                                    Overachieved
                                  </span>
                                  <span className="text-sm font-black tabular-nums">
                                    +{item.overachieved.toLocaleString()}
                                  </span>
                                </div>
                              ) : (
                                <div className="p-2 rounded-xl bg-white/90 border border-violet-200 shadow-2xs">
                                  <span className="block text-[8.5px] font-extrabold uppercase text-violet-700">
                                    Remaining
                                  </span>
                                  <span className="text-sm font-black text-violet-900 tabular-nums">
                                    {item.remaining.toLocaleString()}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Progress Bar + LPG Refill Distributed Tag */}
                            <div className="space-y-1.5">
                              <div className="w-full h-1.5 rounded-full bg-white/90 border border-slate-200/80 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    item.isOverachieved
                                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                                      : 'bg-gradient-to-r from-indigo-500 to-emerald-500'
                                  }`}
                                  style={{ width: `${item.barPct}%` }}
                                />
                              </div>
                              {item.bucket.lpg_achieved_qty > 0 && (
                                <p className="text-[10px] font-extrabold text-emerald-800 flex justify-between">
                                  <span>LPG Refill Distributed:</span>
                                  <span className="tabular-nums">
                                    {item.bucket.lpg_achieved_qty.toLocaleString()} Qty
                                  </span>
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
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