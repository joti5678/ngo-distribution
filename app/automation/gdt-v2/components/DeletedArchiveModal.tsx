'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GdtOperationCompletePayload } from './GdtOperationCompleteModal';
import {
  AlertTriangle,
  Archive,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface ArchivedRow {
  id: string;
  store_type: 'daily' | 'summary';
  original_id: string;
  manifest_name: string;
  report_date: string | null;
  period_from: string | null;
  period_to: string | null;
  record_status: 'TEST' | 'FINAL';
  total_hh: number;
  total_qty: number;
  deleted_by: string | null;
  deleted_at: string;
}

interface DeletedArchiveModalProps {
  open: boolean;
  onClose: () => void;
  onRestored: () => Promise<void>;
  onOperationComplete: (payload: GdtOperationCompletePayload) => void;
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

function formatGmt6(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return (
      new Date(iso).toLocaleString('en-GB', {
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
    return iso;
  }
}

export default function DeletedArchiveModal({
  open,
  onClose,
  onRestored,
  onOperationComplete,
}: DeletedArchiveModalProps) {
  const [storeFilter, setStoreFilter] = useState<'ALL' | 'daily' | 'summary'>('ALL');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [mutating, setMutating] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string>('');
  const [records, setRecords] = useState<ArchivedRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState<boolean>(false);

  const loadArchive = useCallback(async () => {
    setLoading(true);
    setErrorText('');
    try {
      const params = new URLSearchParams({ mode: 'archive', storeType: storeFilter });
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(`/api/automation/gdt-v2/records?${params.toString()}`, {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load deleted archive.');

      setRecords(data.records || []);
      setSelectedIds({});
    } catch (err: any) {
      setErrorText(err?.message || 'Unable to load archive.');
    } finally {
      setLoading(false);
    }
  }, [storeFilter, search]);

  useEffect(() => {
    if (open) {
      loadArchive();
      setConfirmPurgeOpen(false);
    }
  }, [open, loadArchive]);

  const checkedIds = useMemo(
    () => records.filter((r) => selectedIds[r.id]).map((r) => r.id),
    [records, selectedIds]
  );
  const allChecked = records.length > 0 && checkedIds.length === records.length;

  const handleRestore = async (idsToRestore: string[]) => {
    if (idsToRestore.length === 0) return;
    setMutating(true);
    setErrorText('');
    try {
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'restore_archived',
          payload: { ids: idsToRestore },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Restore failed.');

      await Promise.all([loadArchive(), onRestored()]);
      onOperationComplete({
        status: 'success',
        title: 'Archived Records Restored!',
        subtitle: data.message || 'Restored back into GDT V2 Store.',
        workerOrSource: 'GDT V2 Deleted Archive',
        stats: [
          { label: 'Daily Restored', value: Number(data.restored_daily || 0), tone: 'emerald' },
          { label: 'Summary Restored', value: Number(data.restored_summary || 0), tone: 'indigo' },
        ],
      });
    } catch (err: any) {
      setErrorText(err?.message || 'Could not restore selected items.');
    } finally {
      setMutating(false);
    }
  };

  const handlePurge = async () => {
    if (checkedIds.length === 0) return;
    setMutating(true);
    setErrorText('');
    try {
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'purge_archived',
          payload: { ids: checkedIds, confirmed: true },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Permanent purge failed.');

      setConfirmPurgeOpen(false);
      await Promise.all([loadArchive(), onRestored()]);
    } catch (err: any) {
      setErrorText(err?.message || 'Permanent purge failed.');
      setConfirmPurgeOpen(false);
    } finally {
      setMutating(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => !mutating && onClose()}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-slate-900 to-rose-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Archive size={19} className="text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-black truncate">
                GDT V2 Deleted Archive (Non-Destructive Safety Vault)
              </h3>
              <p className="text-[11px] text-slate-300 font-semibold truncate">
                Every deleted Daily or Summary record is backed up here — restore anytime in 1 click
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={mutating}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Filter & Bulk Action Strip */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value as any)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
            >
              <option value="ALL">All Stores</option>
              <option value="daily">Daily Store Only</option>
              <option value="summary">Summary Store Only</option>
            </select>

            <div className="relative">
              <Search
                size={12}
                className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') loadArchive();
                }}
                placeholder="Search manifest, date, user..."
                className="pl-7 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold w-52"
              />
            </div>

            <button
              type="button"
              onClick={loadArchive}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>Reload</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkedIds.length === 0 || mutating}
              onClick={() => handleRestore(checkedIds)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Restore Selected ({checkedIds.length})</span>
            </button>

            <button
              type="button"
              disabled={checkedIds.length === 0 || mutating}
              onClick={() => setConfirmPurgeOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-40 cursor-pointer"
            >
              <Trash2 size={12} />
              <span>Purge ({checkedIds.length})</span>
            </button>
          </div>
        </div>

        {errorText && (
          <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold">
            ⚠️ {errorText}
          </div>
        )}

        {/* Body Table */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar text-xs">
          {loading ? (
            <div className="py-14 text-center text-slate-500 flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-indigo-600" />
              <span className="font-bold">Loading archived records...</span>
            </div>
          ) : records.length === 0 ? (
            <div className="py-14 text-center text-slate-500 space-y-1">
              <p className="text-2xl">🛡️</p>
              <p className="font-bold text-slate-700">Deleted Archive is currently empty.</p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={() => {
                          if (allChecked) setSelectedIds({});
                          else {
                            const next: Record<string, boolean> = {};
                            records.forEach((r) => (next[r.id] = true));
                            setSelectedIds(next);
                          }
                        }}
                        className="accent-indigo-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3">Store &amp; Manifest</th>
                    <th className="py-2.5 px-3">Date / Period</th>
                    <th className="py-2.5 px-3 text-right">Qty / HH</th>
                    <th className="py-2.5 px-3">Deleted By &amp; Time</th>
                    <th className="py-2.5 px-3 text-right">Restore</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIds[r.id])}
                          onChange={() =>
                            setSelectedIds((prev) => ({ ...prev, [r.id]: !prev[r.id] }))
                          }
                          className="accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span
                            className={`text-[9.5px] font-black px-2 py-0.5 rounded-full uppercase ${
                              r.store_type === 'summary'
                                ? 'bg-violet-100 text-violet-900'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {r.store_type}
                          </span>
                          <span
                            className={`text-[9.5px] font-black px-1.5 py-0.5 rounded uppercase ${
                              r.record_status === 'FINAL'
                                ? 'bg-slate-900 text-white'
                                : 'bg-amber-200 text-amber-950'
                            }`}
                          >
                            {r.record_status}
                          </span>
                        </div>
                        <p className="font-bold text-slate-900">{r.manifest_name}</p>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                        {r.store_type === 'daily'
                          ? r.report_date || '-'
                          : `${r.period_from || '-'} → ${r.period_to || '-'}`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900 whitespace-nowrap">
                        {r.total_qty.toLocaleString()} qty
                        <span className="block text-[10px] font-bold text-violet-700">
                          {r.total_hh} HH
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600">
                        <span className="font-bold text-slate-800 block">
                          {r.deleted_by || 'System'}
                        </span>
                        <span>{formatGmt6(r.deleted_at)}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => handleRestore([r.id])}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 font-black transition cursor-pointer"
                        >
                          <RotateCcw size={11} />
                          <span>Restore</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Inline Permanent Purge Confirmation */}
        {confirmPurgeOpen && (
          <div className="px-5 py-3.5 bg-rose-50 border-t-2 border-rose-300 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2 font-bold text-rose-950">
              <AlertTriangle size={16} className="text-rose-600 shrink-0" />
              <span>
                Permanently erase {checkedIds.length} archived item(s)? This cannot be undone.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={mutating}
                onClick={() => setConfirmPurgeOpen(false)}
                className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutating}
                onClick={handlePurge}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black cursor-pointer"
              >
                {mutating ? 'Purging...' : 'Yes, Purge Forever'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}