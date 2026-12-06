'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  History,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { StyledExcelColumn, exportStyledExcelWorkbook } from '@/lib/styledExcel';

interface AuditLogRecord {
  id: string;
  product_id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RECOVER' | 'REVERT' | string;
  old_data: Record<string, any> | null;
  new_data: Record<string, any> | null;
  changed_by_email: string | null;
  created_at: string;
  products: {
    id: string;
    name: string;
    code: string;
    unit_type?: string;
    pieces_per_pack?: number;
    product_type?: string;
    status: string;
    is_open_stock?: boolean;
  } | null;
}

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return '-';
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return String(iso);
    return (
      dt.toLocaleString('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' (GMT+6)'
    );
  } catch {
    return String(iso);
  }
}

function buildDiffPairs(oldData: any, newData: any): { label: string; from: string; to: string }[] {
  if (!oldData || !newData) return [];
  const fields: [string, string][] = [
    ['name', 'Name'],
    ['unit_type', 'Unit'],
    ['pieces_per_pack', 'Qty/Pack'],
    ['product_type', 'Type'],
    ['status', 'Status'],
    ['is_open_stock', 'Open Stock'],
  ];
  const diffs: { label: string; from: string; to: string }[] = [];
  for (const [key, label] of fields) {
    if (oldData[key] === undefined && newData[key] === undefined) continue;
    const f = String(oldData[key] ?? '-');
    const t = String(newData[key] ?? '-');
    if (f !== t) diffs.push({ label, from: f, to: t });
  }
  return diffs;
}

export default function ProductHistoryPage() {
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAction, setFilterAction] = useState<string>('ALL');

  // Master Password Modal for Revert / Recover
  const [pendingAction, setPendingAction] = useState<{
    mode: 'revert_edit' | 'recover_deleted';
    log: AuditLogRecord;
  } | null>(null);
  const [masterPwd, setMasterPwd] = useState('');
  const [modalErr, setModalErr] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const fetchAuditLogs = useCallback(async () => {
    setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/product-history', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load audit logs.');
      setAuditLogs(data.logs || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load product history.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAuditLogs();
  }, [fetchAuditLogs]);

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAction) return;
    setModalErr('');

    if (!masterPwd.trim()) {
      setModalErr('Common Master Password is required.');
      return;
    }

    setIsExecuting(true);
    try {
      const res = await fetch('/api/admin/product-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: pendingAction.mode,
          payload: { log_id: pendingAction.log.id },
          masterPassword: masterPwd,
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed.');

      setPendingAction(null);
      showNotice('ok', data.message || 'Completed successfully!');
      await fetchAuditLogs();
    } catch (err: any) {
      setModalErr(err?.message || 'Verification or action failed.');
    } finally {
      setIsExecuting(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((log) => {
      const matchAction = filterAction === 'ALL' || log.action === filterAction;
      const matchSearch =
        !q ||
        (log.products?.name || '').toLowerCase().includes(q) ||
        (log.products?.code || '').toLowerCase().includes(q) ||
        (log.changed_by_email || '').toLowerCase().includes(q);
      return matchAction && matchSearch;
    });
  }, [auditLogs, filterAction, searchQuery]);

  const handleExportExcel = async () => {
    if (filteredLogs.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'time', header: 'Date & Time (GMT+6)', width: 24, align: 'center' },
        { key: 'action', header: 'Action', width: 12, align: 'center' },
        { key: 'name', header: 'Product Name', width: 30, align: 'left' },
        { key: 'code', header: 'Current Code', width: 18, align: 'center' },
        { key: 'status', header: 'Status', width: 12, align: 'center' },
        { key: 'user', header: 'Changed By', width: 26, align: 'left' },
        { key: 'details', header: 'Changes / Snapshot', width: 42, align: 'left' },
      ];
      const rows = filteredLogs.map((log, idx) => {
        const diffs = buildDiffPairs(log.old_data, log.new_data);
        const detailText =
          diffs.length > 0
            ? diffs.map((d) => `${d.label}: ${d.from} -> ${d.to}`).join(' | ')
            : JSON.stringify(log.new_data || {});
        return {
          sl: idx + 1,
          time: formatGmt6DateTime(log.created_at),
          action: log.action,
          name: log.products?.name || 'Unknown',
          code: log.products?.code || '-',
          status: log.products?.status || '-',
          user: log.changed_by_email || 'System',
          details: detailText,
        };
      });
      await exportStyledExcelWorkbook(`Product_Audit_History_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Product Audit Logs',
          title: 'Product Catalog Audit Trail & Recovery Log',
          subtitle: `Records: ${rows.length}  |  Filter: ${filterAction}  |  Exported (GMT+6): ${getTodayGmt6()}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'DELETE':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'UPDATE':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      case 'CREATE':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      default:
        return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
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
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <History size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Product History &amp; Recovery
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Full catalog audit trail, diff viewer &amp; Master Password recovery
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={filteredLogs.length === 0 || exportingExcel}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xs disabled:opacity-40 cursor-pointer"
            >
              <Download size={14} />
              <span>{exportingExcel ? '...' : 'Export Excel'}</span>
            </button>
            <button
              type="button"
              onClick={fetchAuditLogs}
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
              Only Super Admin / Admin accounts can view audit logs or recover deleted products.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Filter Bar */}
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(['ALL', 'CREATE', 'UPDATE', 'DELETE', 'REVERT', 'RECOVER'] as const).map(
                  (act) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setFilterAction(act)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                        filterAction === act
                          ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {act}
                    </button>
                  )
                )}
              </div>

              <div className="relative sm:w-64">
                <Search
                  size={14}
                  className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product, SKU, user..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Responsive Audit List */}
            {isLoading ? (
              <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                <Loader2 size={18} className="animate-spin text-indigo-600" />
                <span>Loading audit trail...</span>
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="p-12 text-center text-sm font-bold text-slate-400">
                No product audit logs found.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredLogs.map((log) => {
                  const isDelete = log.action === 'DELETE';
                  const isUpdate = log.action === 'UPDATE';
                  const isCurrentlyDeleted = log.products?.status === 'Deleted';
                  const diffs = isUpdate ? buildDiffPairs(log.old_data, log.new_data) : [];

                  return (
                    <div
                      key={log.id}
                      className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col lg:flex-row lg:items-start justify-between gap-3.5"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${getActionBadge(
                              log.action
                            )}`}
                          >
                            {log.action}
                          </span>
                          <p
                            className={`font-black text-sm truncate ${
                              isCurrentlyDeleted ? 'text-rose-600 line-through' : 'text-slate-900'
                            }`}
                          >
                            {log.products?.name || 'Unknown Product'}
                          </p>
                          <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {log.products?.code || 'N/A'}
                          </span>
                        </div>

                        <p className="text-[11px] font-semibold text-slate-500">
                          {formatGmt6DateTime(log.created_at)} • By{' '}
                          <span className="font-bold text-slate-700">
                            {log.changed_by_email || 'System'}
                          </span>
                        </p>

                        {/* Diff Pills */}
                        {diffs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {diffs.map((d, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-950 border border-amber-200"
                              >
                                <span className="text-amber-700">{d.label}:</span>
                                <span className="line-through opacity-60">{d.from}</span>
                                <span>→</span>
                                <span className="font-black text-slate-900">{d.to}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        {isUpdate && log.old_data && (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingAction({ mode: 'revert_edit', log });
                              setMasterPwd('');
                              setModalErr('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-200 text-xs font-extrabold transition cursor-pointer"
                          >
                            <Undo2 size={13} />
                            <span>Revert Edit</span>
                          </button>
                        )}
                        {isDelete && isCurrentlyDeleted && (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingAction({ mode: 'recover_deleted', log });
                              setMasterPwd('');
                              setModalErr('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 text-xs font-extrabold transition cursor-pointer"
                          >
                            <RotateCcw size={13} />
                            <span>Recover Product</span>
                          </button>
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

      {/* COMMON MASTER PASSWORD REVERT / RECOVER MODAL */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isExecuting && setPendingAction(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`p-5 text-white flex items-center justify-between ${
                pendingAction.mode === 'recover_deleted'
                  ? 'bg-gradient-to-r from-emerald-700 to-teal-700'
                  : 'bg-gradient-to-r from-amber-600 to-orange-600'
              }`}
            >
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest opacity-85">
                  Common Master Password
                </p>
                <h3 className="text-base font-black mt-0.5">
                  {pendingAction.mode === 'recover_deleted'
                    ? 'Recover Deleted Product'
                    : 'Revert Product Edit'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => setPendingAction(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmAction} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-black text-slate-900 text-sm">
                  {pendingAction.log.products?.name || 'Product'}
                </p>
                <p className="text-[11px] text-slate-600 font-semibold">
                  {pendingAction.mode === 'recover_deleted'
                    ? 'This will restore the original SKU code and reactivate this product in the catalog.'
                    : 'This will restore the product fields to the previous snapshot recorded before this edit.'}
                </p>
              </div>

              {modalErr && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold">
                  ⚠️ {modalErr}
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  <KeyRound size={12} /> Common Master Password *
                </label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={masterPwd}
                  onChange={(e) => {
                    setMasterPwd(e.target.value);
                    setModalErr('');
                  }}
                  placeholder="Enter Common Master Password"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-500 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isExecuting}
                  onClick={() => setPendingAction(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isExecuting || !masterPwd.trim()}
                  className={`flex-1 py-2.5 rounded-xl text-white font-black shadow-md disabled:opacity-45 cursor-pointer ${
                    pendingAction.mode === 'recover_deleted'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {isExecuting ? 'Applying...' : 'Verify & Apply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}