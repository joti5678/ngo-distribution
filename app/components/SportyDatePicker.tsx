'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_HEADER = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MONTHS_SHORT = [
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
const MONTHS_FULL = [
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

// পেজ লোডে সব SportyDatePicker-এর জন্য একবারই হলিডে ডেটা ক্যাশ করা
let cachedHolidayMap: Record<string, string> | null = null;
let holidayFetchPromise: Promise<Record<string, string>> | null = null;

async function loadSharedHolidays(): Promise<Record<string, string>> {
  if (cachedHolidayMap) return cachedHolidayMap;
  if (!holidayFetchPromise) {
    holidayFetchPromise = fetch('/api/calendar/holidays', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { holidays: [] }))
      .then((data) => {
        const map: Record<string, string> = {};
        if (Array.isArray(data?.holidays)) {
          for (const h of data.holidays) {
            if (h?.date) {
              map[String(h.date)] = String(h.name || 'Holiday');
            }
          }
        }
        cachedHolidayMap = map;
        return map;
      })
      .catch(() => {
        cachedHolidayMap = {};
        return {};
      });
  }
  return holidayFetchPromise;
}

function getGmt6IsoDate(offsetDays = 0): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000 + offsetDays * 86400000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const clean = String(iso || '').split('T')[0].trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatPrettyDisplay(iso: string): string {
  const parts = parseIsoParts(iso);
  if (!parts) return '';
  const dt = new Date(Date.UTC(parts.year, parts.month, parts.day));
  if (isNaN(dt.getTime())) return iso;
  const wk = WEEKDAYS_SHORT[dt.getUTCDay()];
  const dd = String(parts.day).padStart(2, '0');
  const mon = MONTHS_SHORT[parts.month];
  return `${wk}, ${dd} ${mon} ${parts.year}`;
}

export interface SportyDatePickerProps {
  value: string;
  onChange: (nextIsoDate: string) => void;
  label?: string;
  required?: boolean;
  placeholder?: string;
  allowClear?: boolean;
  compact?: boolean;
  align?: 'left' | 'right';
  disabled?: boolean;
  className?: string;
}

export default function SportyDatePicker({
  value,
  onChange,
  label,
  required = false,
  placeholder = 'Select Date',
  allowClear = false,
  compact = false,
  align = 'left',
  disabled = false,
  className = '',
}: SportyDatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [holidayMap, setHolidayMap] = useState<Record<string, string>>(cachedHolidayMap || {});
  const [hoveredHoliday, setHoveredHoliday] = useState<{ date: string; name: string } | null>(null);

  // Next.js 16 Cache Components প্রি-রেন্ডার-সেফ: Date.now() কেবল useEffect-এ চলবে
  const [todayIso, setTodayIso] = useState<string>('');
  const [yesterdayIso, setYesterdayIso] = useState<string>('');

  const initialParts = parseIsoParts(value);
  const [viewYear, setViewYear] = useState<number>(initialParts?.year ?? 2026);
  const [viewMonth, setViewMonth] = useState<number>(initialParts?.month ?? 0);

  useEffect(() => {
    const tIso = getGmt6IsoDate(0);
    const yIso = getGmt6IsoDate(-1);
    setTodayIso(tIso);
    setYesterdayIso(yIso);

    if (!parseIsoParts(value)) {
      const tParts = parseIsoParts(tIso);
      if (tParts) {
        setViewYear(tParts.year);
        setViewMonth(tParts.month);
      }
    }
  }, []);

  // ডাটাবেজ থেকে ডাইনামিক হলিডে লোড
  useEffect(() => {
    let mounted = true;
    loadSharedHolidays().then((map) => {
      if (mounted) setHolidayMap(map);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const parts = parseIsoParts(value);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const cleanValue = String(value || '').split('T')[0].trim();
  const selectedHolidayName = cleanValue ? holidayMap[cleanValue] || '' : '';

  const badgeInfo = useMemo(() => {
    if (!cleanValue) {
      return { text: 'SELECT', cls: 'bg-slate-200 text-slate-600' };
    }
    if (selectedHolidayName) {
      return { text: 'HOLIDAY', cls: 'bg-rose-600 text-white' };
    }
    if (todayIso && cleanValue === todayIso) {
      return { text: 'TODAY', cls: 'bg-emerald-600 text-white' };
    }
    if (yesterdayIso && cleanValue === yesterdayIso) {
      return { text: 'YESTERDAY', cls: 'bg-sky-600 text-white' };
    }
    if (todayIso && cleanValue > todayIso) {
      return { text: 'FUTURE', cls: 'bg-purple-600 text-white' };
    }
    return { text: 'PAST', cls: 'bg-slate-600 text-white' };
  }, [cleanValue, selectedHolidayName, todayIso, yesterdayIso]);

  const yearOptions = useMemo(() => {
    const currYear = parseIsoParts(todayIso)?.year || 2026;
    const minYear = Math.min(2023, viewYear - 1);
    const maxYear = Math.max(currYear + 3, viewYear + 1);
    const list: number[] = [];
    for (let y = minYear; y <= maxYear; y++) list.push(y);
    return list;
  }, [todayIso, viewYear]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const viewMonthHolidays = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    return Object.entries(holidayMap)
      .filter(([d]) => d.startsWith(prefix))
      .sort(([a], [b]) => a.localeCompare(b));
  }, [holidayMap, viewYear, viewMonth]);

  const handleSelectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    onChange(`${viewYear}-${mm}-${dd}`);
    setIsOpen(false);
  };

  const handlePrevMonth = () => {
    setHoveredHoliday(null);
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setHoveredHoliday(null);
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleQuickPick = (iso: string) => {
    if (!iso) return;
    onChange(iso);
    const parts = parseIsoParts(iso);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
    setIsOpen(false);
  };

  const displayText = cleanValue ? formatPrettyDisplay(cleanValue) : placeholder;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label className="block text-[10.5px] font-black text-slate-700 uppercase tracking-wider mb-1.5">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((v) => !v)}
        title={selectedHolidayName ? `Holiday: ${selectedHolidayName}` : undefined}
        className={`w-full flex items-center justify-between gap-2 rounded-2xl border-2 transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen
            ? 'bg-amber-50 border-amber-500 shadow-md ring-2 ring-amber-200/70'
            : selectedHolidayName
            ? 'bg-rose-50/75 border-rose-400 hover:border-rose-500 shadow-2xs'
            : 'bg-amber-50/75 border-amber-400/90 hover:border-amber-500 hover:bg-amber-50 shadow-2xs'
        } ${compact ? 'px-2.5 py-2' : 'px-3 py-2.5'}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs ${
              selectedHolidayName ? 'bg-rose-600' : 'bg-amber-500'
            } ${compact ? 'w-7 h-7' : 'w-8 h-8'}`}
          >
            <CalendarIcon size={compact ? 14 : 16} strokeWidth={2.4} />
          </span>
          <div className="min-w-0">
            <span
              className={`block font-black truncate ${
                cleanValue
                  ? selectedHolidayName
                    ? 'text-rose-800'
                    : 'text-slate-900'
                  : 'text-slate-400'
              } ${compact ? 'text-xs' : 'text-xs sm:text-sm'}`}
            >
              {displayText}
            </span>
            {selectedHolidayName && (
              <span className="block text-[9.5px] font-bold text-rose-600 truncate leading-tight">
                {selectedHolidayName}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-2xs ${badgeInfo.cls}`}
          >
            {badgeInfo.text}
          </span>

          {allowClear && cleanValue && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-100 transition"
              title="Clear date"
            >
              <X size={13} />
            </span>
          )}

          <ChevronDown
            size={15}
            className={`text-slate-600 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-amber-700' : ''
            }`}
          />
        </div>
      </button>

      {/* Interactive Calendar Popover */}
      {isOpen && (
        <div
          className={`absolute top-full mt-2 z-[90] w-[312px] max-w-[calc(100vw-2rem)] bg-white rounded-3xl border-2 border-amber-400 shadow-2xl p-4 space-y-3 animate-in fade-in zoom-in-95 duration-150 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Today & Yesterday Quick Buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleQuickPick(todayIso || getGmt6IsoDate(0))}
              className="py-2 px-3 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer shadow-2xs"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleQuickPick(yesterdayIso || getGmt6IsoDate(-1))}
              className={`py-2 px-3 rounded-xl text-xs font-black border transition cursor-pointer ${
                yesterdayIso && cleanValue === yesterdayIso
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-200'
              }`}
            >
              Yesterday
            </button>
          </div>

          {/* Month & Year Navigation Bar */}
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition shrink-0 cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft size={16} />
            </button>

            <div className="flex items-center gap-1.5 flex-1 justify-center">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-black text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
              >
                {MONTHS_FULL.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {mName}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-black text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition shrink-0 cursor-pointer"
              title="Next Month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Weekday Headers (FR & SA উভয়ই লাল রঙে) */}
          <div className="grid grid-cols-7 text-center gap-1 pt-0.5">
            {WEEKDAYS_HEADER.map((wk, idx) => (
              <span
                key={wk}
                className={`text-[10.5px] font-black tracking-wider ${
                  idx === 5 || idx === 6 ? 'text-rose-600' : 'text-slate-400'
                }`}
              >
                {wk}
              </span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="h-9" />;
              }
              const cellIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
                day
              ).padStart(2, '0')}`;
              const isSelected = cellIso === cleanValue;
              const isToday = Boolean(todayIso && cellIso === todayIso);
              const isWeekend = idx % 7 === 5 || idx % 7 === 6; // Friday & Saturday
              const holidayName = holidayMap[cellIso] || '';
              const isHoliday = Boolean(holidayName);

              return (
                <button
                  key={cellIso}
                  type="button"
                  title={
                    isHoliday
                      ? `Holiday: ${holidayName}`
                      : isWeekend
                      ? 'Weekly Holiday'
                      : undefined
                  }
                  onMouseEnter={() =>
                    setHoveredHoliday(isHoliday ? { date: cellIso, name: holidayName } : null)
                  }
                  onMouseLeave={() => setHoveredHoliday(null)}
                  onClick={() => handleSelectDay(day)}
                  className={`relative h-9 w-full rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center ${
                    isSelected
                      ? isHoliday
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-500/40 scale-105'
                        : 'bg-indigo-600 text-white shadow-md shadow-indigo-500/40 scale-105'
                      : isToday
                      ? 'bg-emerald-50 text-emerald-800 border-2 border-emerald-500 font-black hover:bg-emerald-100'
                      : isHoliday
                      ? 'bg-rose-50 text-rose-600 border border-rose-200 font-black hover:bg-rose-100'
                      : isWeekend
                      ? 'text-rose-600 font-black hover:bg-rose-50'
                      : 'text-slate-800 hover:bg-indigo-50 hover:text-indigo-700'
                  }`}
                >
                  <span>{day}</span>
                  {isHoliday && (
                    <span
                      className={`absolute bottom-1 w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-white' : 'bg-rose-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Dynamic Holiday Info / Legend Strip */}
          {hoveredHoliday ? (
            <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[10.5px] font-extrabold text-rose-800 flex items-center justify-between gap-2">
              <span className="truncate">🎉 {hoveredHoliday.name}</span>
              <span className="font-mono text-[9.5px] text-rose-600 shrink-0">
                {hoveredHoliday.date.slice(8)}/{hoveredHoliday.date.slice(5, 7)}
              </span>
            </div>
          ) : viewMonthHolidays.length > 0 ? (
            <div className="px-3 py-2 rounded-xl bg-rose-50/70 border border-rose-100 space-y-1 max-h-20 overflow-y-auto custom-scrollbar">
              <p className="text-[9.5px] font-black uppercase text-rose-700 tracking-wider">
                Holidays in {MONTHS_SHORT[viewMonth]} ({viewMonthHolidays.length})
              </p>
              {viewMonthHolidays.map(([d, name]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleQuickPick(d)}
                  className="w-full text-left flex items-center justify-between gap-2 text-[10px] font-bold text-rose-900 hover:text-rose-600 cursor-pointer"
                >
                  <span className="truncate">• {name}</span>
                  <span className="font-mono text-[9.5px] text-rose-600 shrink-0">
                    {d.slice(8)} {MONTHS_SHORT[viewMonth]}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[10px] font-bold text-slate-400">
              <span className="text-rose-500">FR &amp; SA = Weekly Holiday</span>
              {allowClear && cleanValue && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setIsOpen(false);
                  }}
                  className="text-rose-600 hover:underline font-extrabold cursor-pointer"
                >
                  Clear Date
                </button>
              )}
            </div>
          )}

          {allowClear && cleanValue && (hoveredHoliday || viewMonthHolidays.length > 0) && (
            <div className="pt-1 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setIsOpen(false);
                }}
                className="text-[10.5px] font-extrabold text-rose-600 hover:underline cursor-pointer"
              >
                Clear Date Filter
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}