'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Flame,
  Link2,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  Search,
  Warehouse,
  XCircle,
} from 'lucide-react';
import { StyledExcelColumn, exportStyledExcelWorkbook } from '@/lib/styledExcel';

interface DpConnectionRow {
  id: string;
  name: string;
  code: string | null;
  location_name: string | null;
  nfi_warehouse_id: string | null;
  lpg_warehouse_id: string | null;
}

interface WhLite {
  id: string;
  name: string;
  code: string | null;
}

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function ConnectionPage() {
  const [points, setPoints] = useState<DpConnectionRow[]>([]);
  const [warehouses, setWarehouses] = useState<WhLite[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'MAPPED' | 'MISSING'>('ALL');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  };

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/master-setup?section=connections', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load connections.');
      setPoints(data.distribution_points || []);
      setWarehouses(data.warehouses || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load DP-Warehouse mappings.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleUpdateConnection = async (
    dpId: string,
    warehouseId: string,
    type: 'NFI' | 'LPG'
  ) => {
    const key = `${dpId}-${type}`;
    setSavingKey(key);
    setSavedKey(null);

    try {
      const res = await fetch('/api/admin/master-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'update_dp_connection',
          payload: {
            dp_id: dpId,
            type,
            warehouse_id: warehouseId || null,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update connection.');

      setPoints((prev) =>
        prev.map((p) =>
          p.id === dpId
            ? {
                ...p,
                ...(type === 'NFI'
                  ? { nfi_warehouse_id: warehouseId || null }
                  : { lpg_warehouse_id: warehouseId || null }),
              }
            : p
        )
      );
      setSavedKey(key);
      setTimeout(() => setSavedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update warehouse link.');
    } finally {
      setSavingKey(null);
    }
  };

  const whNameById = useMemo(() => {
    const map = new Map<string, string>();
    warehouses.forEach((w) => map.set(w.id, `${w.code ? `[${w.code}] ` : ''}${w.name}`));
    return map;
  }, [warehouses]);

  const stats = useMemo(() => {
    const total = points.length;
    const nfiLinked = points.filter((p) => Boolean(p.nfi_warehouse_id)).length;
    const lpgLinked = points.filter((p) => Boolean(p.lpg_warehouse_id)).length;
    const missing = points.filter((p) => !p.nfi_warehouse_id || !p.lpg_warehouse_id).length;
    return { total, nfiLinked, lpgLinked, missing };
  }, [points]);

  const filteredPoints = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return points.filter((p) => {
      const isComplete = Boolean(p.nfi_warehouse_id && p.lpg_warehouse_id);
      if (filterMode === 'MAPPED' && !isComplete) return false;
      if (filterMode === 'MISSING' && isComplete) return false;
      if (!q) return true;
      const nfiWh = p.nfi_warehouse_id ? whNameById.get(p.nfi_warehouse_id) || '' : '';
      const lpgWh = p.lpg_warehouse_id ? whNameById.get(p.lpg_warehouse_id) || '' : '';
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        nfiWh.toLowerCase().includes(q) ||
        lpgWh.toLowerCase().includes(q)
      );
    });
  }, [points, filterMode, searchTerm, whNameById]);

  const handleExportExcel = async () => {
    if (filteredPoints.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'dp_code', header: 'DP Code', width: 14, align: 'center' },
        { key: 'dp_name', header: 'Distribution Point', width: 32, align: 'left' },
        { key: 'nfi_wh', header: 'NFI Source Warehouse', width: 34, align: 'left' },
        { key: 'lpg_wh', header: 'LPG Source Warehouse', width: 34, align: 'left' },
      ];
      const rows = filteredPoints.map((p, idx) => ({
        sl: idx + 1,
        dp_code: p.code || '-',
        dp_name: p.name,
        nfi_wh: p.nfi_warehouse_id ? whNameById.get(p.nfi_warehouse_id) || 'Unknown' : 'Not Linked',
        lpg_wh: p.lpg_warehouse_id ? whNameById.get(p.lpg_warehouse_id) || 'Unknown' : 'Not Linked',
      }));
      await exportStyledExcelWorkbook(`DP_Warehouse_Mapping_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'DP WH Mapping',
          title: 'Distribution Point to Source Warehouse Mapping',
          subtitle: `Total DPs: ${rows.length}  |  NFI Linked: ${stats.nfiLinked}  |  LPG Linked: ${stats.lpgLinked}  |  Exported (GMT+6): ${getTodayGmt6()}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1580px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <Link2 size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                DP &amp; Warehouse Mapping
              </h1>
              <p className="text-[11px] font-semibold text-emerald-200/85 truncate">
                Connect dedicated NFI &amp; LPG source warehouses for automatic stock deduction
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/dp-setup"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition"
            >
              <Building2 size={14} />
              <span>DPs</span>
            </Link>
            <Link
              href="/admin/wh-setup"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition"
            >
              <Warehouse size={14} />
              <span>Warehouses</span>
            </Link>
            <button
              type="button"
              disabled={filteredPoints.length === 0 || exportingExcel}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xs disabled:opacity-40 cursor-pointer"
            >
              <Download size={14} />
              <span>{exportingExcel ? '...' : 'Excel'}</span>
            </button>
            <button
              type="button"
              onClick={fetchData}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white"
              title="Refresh"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1580px] mx-auto p-3.5 sm:p-5 space-y-5">
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
              <span>{notice.text}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)} className="font-black">
              ✕
            </button>
          </div>
        )}

        {accessDenied ? (
          <div className="bg-white border-2 border-dashed border-rose-300 rounded-3xl p-12 text-center space-y-3 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
              <Lock size={30} />
            </div>
            <h2 className="text-lg font-black text-slate-900">Super Admin Access Required</h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Only Super Admin / Admin accounts can modify DP-to-Warehouse links.
            </p>
          </div>
        ) : (
          <>
            {/* 4 Compact KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Total DPs
                  </span>
                  <p className="text-2xl font-black text-slate-900 tabular-nums">{stats.total}</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Building2 size={19} />
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-emerald-600">
                    NFI WH Linked
                  </span>
                  <p className="text-2xl font-black text-emerald-700 tabular-nums">
                    {stats.nfiLinked}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Package size={19} />
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-orange-600">
                    LPG WH Linked
                  </span>
                  <p className="text-2xl font-black text-orange-700 tabular-nums">
                    {stats.lpgLinked}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                  <Flame size={19} />
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-rose-600">
                    Missing Links
                  </span>
                  <p className="text-2xl font-black text-rose-700 tabular-nums">{stats.missing}</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertCircle size={19} />
                </div>
              </div>
            </div>

            {/* Filter & Mapping Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex rounded-xl bg-slate-200/70 p-1 text-xs font-extrabold w-fit">
                  {(
                    [
                      { id: 'ALL', label: `All (${points.length})` },
                      { id: 'MAPPED', label: `Fully Linked (${points.length - stats.missing})` },
                      { id: 'MISSING', label: `Missing (${stats.missing})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterMode(tab.id)}
                      className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                        filterMode === tab.id
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-64">
                  <Search
                    size={14}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search DP or Warehouse..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {isLoading ? (
                <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 size={18} className="animate-spin text-indigo-600" />
                  <span>Loading DP-Warehouse mappings...</span>
                </div>
              ) : filteredPoints.length === 0 ? (
                <div className="p-12 text-center text-sm font-bold text-slate-400">
                  No Distribution Points match this filter.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredPoints.map((dp, idx) => {
                    const nfiKey = `${dp.id}-NFI`;
                    const lpgKey = `${dp.id}-LPG`;
                    return (
                      <div
                        key={dp.id}
                        className="p-4 hover:bg-slate-50/70 transition-colors grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center"
                      >
                        {/* DP Identity */}
                        <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-800 border border-indigo-200 font-black text-xs flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 text-sm truncate">{dp.name}</p>
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              Code: {dp.code || 'N/A'}
                              {dp.location_name ? ` • ${dp.location_name}` : ''}
                            </p>
                          </div>
                        </div>

                        {/* NFI Source Warehouse */}
                        <div className="lg:col-span-4 p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/70 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-800">
                            <span className="inline-flex items-center gap-1">
                              <Package size={12} /> NFI Source Warehouse
                            </span>
                            {savingKey === nfiKey && (
                              <span className="text-emerald-600 animate-pulse">Saving...</span>
                            )}
                            {savedKey === nfiKey && (
                              <span className="text-emerald-700">✓ Saved</span>
                            )}
                          </div>
                          <select
                            value={dp.nfi_warehouse_id || ''}
                            disabled={savingKey === nfiKey}
                            onChange={(e) => handleUpdateConnection(dp.id, e.target.value, 'NFI')}
                            className={`w-full px-3 py-2 bg-white border-2 rounded-lg text-xs font-extrabold outline-none cursor-pointer transition ${
                              dp.nfi_warehouse_id
                                ? 'border-emerald-300 text-emerald-950'
                                : 'border-slate-200 text-slate-500'
                            }`}
                          >
                            <option value="">-- No NFI Source --</option>
                            {warehouses.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.code ? `[${w.code}] ` : ''}
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* LPG Source Warehouse */}
                        <div className="lg:col-span-4 p-3 rounded-xl bg-orange-50/50 border border-orange-200/70 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-black uppercase text-orange-800">
                            <span className="inline-flex items-center gap-1">
                              <Flame size={12} /> LPG Source Warehouse
                            </span>
                            {savingKey === lpgKey && (
                              <span className="text-orange-600 animate-pulse">Saving...</span>
                            )}
                            {savedKey === lpgKey && (
                              <span className="text-emerald-700">✓ Saved</span>
                            )}
                          </div>
                          <select
                            value={dp.lpg_warehouse_id || ''}
                            disabled={savingKey === lpgKey}
                            onChange={(e) => handleUpdateConnection(dp.id, e.target.value, 'LPG')}
                            className={`w-full px-3 py-2 bg-white border-2 rounded-lg text-xs font-extrabold outline-none cursor-pointer transition ${
                              dp.lpg_warehouse_id
                                ? 'border-orange-300 text-orange-950'
                                : 'border-slate-200 text-slate-500'
                            }`}
                          >
                            <option value="">-- No LPG Source --</option>
                            {warehouses.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.code ? `[${w.code}] ` : ''}
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}