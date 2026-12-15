'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';

interface AvailableDateItem {
  key: string;
  date: string;
  from_date: string;
  to_date: string;
  month_key: string;
  label: string;
  count: number;
  final_count: number;
  test_count: number;
  total_qty: number;
  is_period: boolean;
}

interface MonthDateGroup {
  month_key: string;
  month_label: string;
  month_start: string;
  month_end: string;
  days_count: number;
  total_records: number;
  items: AvailableDateItem[];
}

interface AvailableDatesResponse {
  total_days: number;
  total_records: number;
  earliest_date: string | null;
  latest_date: string | null;
  months: MonthDateGroup[];
}

interface AvailableDatesDropdownProps {
  store: 'daily' | 'summary' | 'reconcile';
  isActive: boolean;
  onSelectSingleDate: (date: string) => void;
  onSelectDateRange: (fromDate: string, toDate: string) => void;
  onSelectAllTime: (bounds: { earliest: string | null; latest: string | null }) => void;
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('user_session');
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.id) headers['x-user-id'] = String(parsed.id);
    }
  } catch {
    // HttpOnly cookie handles auth
  }
  return headers;
}

export default function AvailableDatesDropdown({
  store,
  isActive,
  onSelectSingleDate,
  onSelectDateRange,
  onSelectAllTime,
}: AvailableDatesDropdownProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string>('');
  const [data, setData] = useState<AvailableDatesResponse | null>(null);
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({});

  const fetchAvailableDates = useCallback(async () => {
    setLoading(true);
    setErrorText('');
    try {
      const res = await fetch(
        `/api/automation/gdt-v2/records?mode=available_dates&store=${encodeURIComponent(store)}`,
        {
          headers: buildAuthHeaders(),
          cache: 'no-store',
        }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load saved dates.');

      const loaded: AvailableDatesResponse = {
        total_days: Number(json.total_days || 0),
        total_records: Number(json.total_records || 0),
        earliest_date: json.earliest_date || null,
        latest_date: json.latest_date || null,
        months: Array.isArray(json.months) ? json.months : [],
      };
      setData(loaded);

      // Expand the latest month automatically for instant compact visibility
      if (loaded.months.length > 0) {
        setExpandedMonths((prev) =>
          Object.keys(prev).length > 0 ? prev : { [loaded.months[0].month_key]: true }
        );
      }
    } catch (err: any) {
      setErrorText(err?.message || 'Failed to fetch available dates.');
    } finally {
      setLoading(false);
    }
  }, [store]);

  useEffect(() => {
    if (!open) return;
    fetchAvailableDates();

    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, fetchAvailableDates]);

  const titleLabel =
    store === 'summary'
      ? 'Saved Summary Periods (By Month)'
      : store === 'reconcile'
      ? 'Available Data Dates (By Month)'
      : 'Saved Daily Dates (By Month)';

  return (
    <div ref={wrapperRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
          isActive || open
            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
            : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
        }`}
      >
        <CalendarDays size={12} className="shrink-0" />
        <span>All Dates</span>
        <ChevronDown
          size={12}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <>
          {/* Mobile subtle backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/35 z-[75] sm:hidden"
            onClick={() => setOpen(false)}
          />

          {/* Compact Dropdown Panel (Centered Modal-like on Mobile, Anchored Popover on Desktop) */}
          <div className="fixed left-2.5 right-2.5 top-20 sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-1.5 sm:w-[340px] z-[80] bg-white rounded-2xl border-2 border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[75vh] sm:max-h-[430px]">
            {/* Header */}
            <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-black tracking-wide truncate">{titleLabel}</p>
                {data && (
                  <p className="text-[10px] text-cyan-300 font-semibold">
                    {data.total_days} {store === 'summary' ? 'period(s)' : 'day(s)'} •{' '}
                    {data.total_records} record(s)
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={fetchAvailableDates}
                  disabled={loading}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  title="Refresh available dates"
                >
                  <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            {/* All-Time Action Button */}
            <div className="p-2.5 bg-slate-50 border-b border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onSelectAllTime({
                    earliest: data?.earliest_date || null,
                    latest: data?.latest_date || null,
                  });
                  setOpen(false);
                }}
                className="w-full px-3 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs font-black flex items-center justify-between gap-2 shadow-2xs cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Layers size={13} />
                  <span>Load All Saved Dates</span>
                </span>
                {data?.earliest_date && data?.latest_date && (
                  <span className="text-[10px] font-mono bg-white/20 px-1.5 py-0.5 rounded">
                    {data.total_days} {store === 'summary' ? 'per' : 'd'}
                  </span>
                )}
              </button>
            </div>

            {/* Body: Compact Collapsible Month-Year List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 custom-scrollbar text-xs">
              {loading && !data ? (
                <div className="py-8 text-center text-slate-500 flex flex-col items-center gap-1.5">
                  <Loader2 size={20} className="animate-spin text-indigo-600" />
                  <span className="text-[11px] font-bold">Loading available dates...</span>
                </div>
              ) : errorText ? (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-bold">
                  ⚠️ {errorText}
                </div>
              ) : !data || data.months.length === 0 ? (
                <div className="py-8 text-center text-slate-500 space-y-1">
                  <p className="text-xl">📅</p>
                  <p className="text-[11px] font-bold text-slate-700">No saved dates found yet.</p>
                </div>
              ) : (
                data.months.map((m) => {
                  const isExp = Boolean(expandedMonths[m.month_key]);
                  return (
                    <div
                      key={m.month_key}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                    >
                      {/* Month-Year Header */}
                      <div className="px-2.5 py-2 bg-slate-100/85 flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMonths((prev) => ({
                              ...prev,
                              [m.month_key]: !prev[m.month_key],
                            }))
                          }
                          className="flex items-center gap-1.5 font-black text-slate-900 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          {isExp ? (
                            <ChevronDown size={14} className="text-indigo-600 shrink-0" />
                          ) : (
                            <ChevronRight size={14} className="text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">{m.month_label}</span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white border border-slate-300 text-slate-700 shrink-0">
                            {m.days_count} {store === 'summary' ? 'per' : 'd'} • {m.total_records}
                          </span>
                        </button>

                        {m.month_start && m.month_end && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectDateRange(m.month_start, m.month_end);
                              setOpen(false);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-800 hover:text-white border border-indigo-200 text-[10px] font-black transition cursor-pointer shrink-0"
                            title={`Load full ${m.month_label}`}
                          >
                            Full Month
                          </button>
                        )}
                      </div>

                      {/* Days / Periods Inside Month */}
                      {isExp && (
                        <div className="divide-y divide-slate-100">
                          {m.items.map((item) => (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => {
                                if (item.is_period || store === 'summary') {
                                  onSelectDateRange(item.from_date, item.to_date);
                                } else {
                                  onSelectSingleDate(item.date);
                                }
                                setOpen(false);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-emerald-50/70 flex items-center justify-between gap-2 transition cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-800 text-[11.5px] leading-snug break-words">
                                  {item.label}
                                </div>
                                {item.total_qty > 0 && (
                                  <div className="text-[10px] text-slate-500 font-semibold">
                                    {item.total_qty.toLocaleString()} qty
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {item.final_count > 0 && (
                                  <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                    {item.final_count}F
                                  </span>
                                )}
                                {item.test_count > 0 && (
                                  <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                                    {item.test_count}T
                                  </span>
                                )}
                                {item.final_count === 0 && item.test_count === 0 && (
                                  <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                    {item.count} rec
                                  </span>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}