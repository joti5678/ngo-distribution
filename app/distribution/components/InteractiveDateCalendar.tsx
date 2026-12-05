'use client';

import React, { useEffect, useRef, useState } from 'react';

const MONTH_NAMES = [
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

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

// Always calculates current date in Bangladesh Time (GMT+6)
export function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getOffsetDateGmt6(daysOffset: number): string {
  const dt = new Date(Date.now() + 6 * 60 * 60 * 1000 + daysOffset * 86400000);
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatPrettyGmt6Date(dateStr?: string | null): string {
  if (!dateStr) return 'Select Date';
  const clean = String(dateStr).split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return clean;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (isNaN(dt.getTime())) return clean;
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortPrettyDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return clean;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (isNaN(dt.getTime())) return clean;
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const formatShortGmt6Date = formatShortPrettyDate;

interface InteractiveDateCalendarProps {
  value: string;
  onChange: (dateStr: string) => void;
  label?: string;
  placeholder?: string;
  highlighted?: boolean;
  compact?: boolean;
  align?: 'left' | 'right';
}

export default function InteractiveDateCalendar({
  value,
  onChange,
  label,
  placeholder = 'Select Date',
  highlighted = true,
  compact = false,
  align = 'left',
}: InteractiveDateCalendarProps) {
  const [open, setOpen] = useState(false);
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [viewYear, setViewYear] = useState<number>(2026);
  const [viewMonth, setViewMonth] = useState<number>(0);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const today = getTodayGmt6();
    setTodayGmt6(today);
    const seed = (value || today).split('T')[0];
    const [y, m] = seed.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }, []);

  useEffect(() => {
    if (!value) return;
    const [y, m] = String(value).split('T')[0].split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const cleanValue = value ? String(value).split('T')[0] : '';
  const yesterdayGmt6 = todayGmt6 ? getOffsetDateGmt6(-1) : '';

  const statusTag =
    !cleanValue || !todayGmt6
      ? null
      : cleanValue === todayGmt6
      ? { text: 'TODAY', cls: 'bg-emerald-600 text-white' }
      : cleanValue === yesterdayGmt6
      ? { text: 'YESTERDAY', cls: 'bg-sky-600 text-white' }
      : cleanValue < todayGmt6
      ? { text: 'PAST', cls: 'bg-amber-600 text-white' }
      : { text: 'FUTURE', cls: 'bg-purple-600 text-white' };

  const firstDayOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfMonth; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const pickDate = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      {label && (
        <label className="block text-[11px] font-extrabold uppercase tracking-wide text-amber-950 mb-1">
          {label}
        </label>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl text-left transition-all cursor-pointer ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'
        } ${
          highlighted
            ? 'bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-100/80 border-2 border-amber-400 hover:border-amber-500 shadow-xs ring-2 ring-amber-200/50'
            : 'bg-white border-2 border-indigo-200 hover:border-indigo-400 shadow-2xs'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`flex items-center justify-center rounded-lg shrink-0 ${
              compact ? 'w-6 h-6' : 'w-7 h-7'
            } ${
              highlighted ? 'bg-amber-500 text-white shadow-2xs' : 'bg-indigo-100 text-indigo-700'
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.2}
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
          </span>
          <span className="font-black text-slate-900 truncate">
            {cleanValue ? formatPrettyGmt6Date(cleanValue) : placeholder}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {statusTag && (
            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${statusTag.cls}`}>
              {statusTag.text}
            </span>
          )}
          <svg
            className={`w-4 h-4 text-slate-600 transition-transform ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.5}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </div>
      </button>

      {open && (
        <div
          className={`absolute z-[95] mt-2 w-[300px] sm:w-[315px] bg-white border-2 border-amber-300 rounded-2xl shadow-2xl p-3.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {todayGmt6 && (
            <div className="flex items-center gap-1.5 mb-3 pb-2.5 border-b border-slate-100">
              <button
                type="button"
                onClick={() => pickDate(todayGmt6)}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-extrabold border transition ${
                  cleanValue === todayGmt6
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => pickDate(yesterdayGmt6)}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-extrabold border transition ${
                  cleanValue === yesterdayGmt6
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
                }`}
              >
                Yesterday
              </button>
            </div>
          )}

          <div className="flex items-center justify-between mb-2.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-800 font-black flex items-center justify-center transition"
              title="Previous Month"
            >
              ‹
            </button>
            <div className="flex items-center gap-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="text-xs font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 outline-none cursor-pointer"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="text-xs font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 outline-none cursor-pointer"
              >
                {Array.from({ length: 7 }, (_, i) => viewYear - 3 + i).map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-800 font-black flex items-center justify-center transition"
              title="Next Month"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1 text-center">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className={`text-[10px] font-black uppercase py-1 ${
                  wd === 'Fr' ? 'text-rose-500' : 'text-slate-400'
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((dayNum, idx) => {
              if (dayNum === null) {
                return <div key={`empty_${idx}`} className="h-8" />;
              }
              const mm = String(viewMonth + 1).padStart(2, '0');
              const dd = String(dayNum).padStart(2, '0');
              const cellIso = `${viewYear}-${mm}-${dd}`;
              const isSelected = cellIso === cleanValue;
              const isToday = cellIso === todayGmt6;

              return (
                <button
                  key={cellIso}
                  type="button"
                  onClick={() => pickDate(cellIso)}
                  className={`h-8 rounded-lg text-xs font-bold transition flex items-center justify-center relative ${
                    isSelected
                      ? 'bg-indigo-600 text-white font-black shadow-md ring-2 ring-indigo-300'
                      : isToday
                      ? 'bg-emerald-100 text-emerald-900 font-black border border-emerald-400 hover:bg-emerald-200'
                      : 'text-slate-800 hover:bg-amber-100 hover:text-amber-950'
                  }`}
                >
                  {dayNum}
                  {isToday && !isSelected && (
                    <span className="w-1 h-1 rounded-full bg-emerald-600 absolute bottom-1" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}