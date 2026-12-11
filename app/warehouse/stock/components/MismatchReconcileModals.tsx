'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckSquare,
  KeyRound,
  Loader2,
  Lock,
  Package,
  Scale,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';

export interface MismatchPreviewItem {
  key: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string | null;
  product_id: string;
  product_name: string;
  product_code: string | null;
  product_type: string | null;
  unit_type: string | null;
  inventory_qty: number;
  ledger_qty: number;
  difference: number;
  in_total: number;
  out_total: number;
  tx_count: number;
  action_type: 'update' | 'insert' | 'zero_out' | 'dedupe';
  duplicate_row_count: number;
}

export interface MismatchModalData {
  checkedAt: string;
  checkedPairs: number;
  txScanned: number;
  totalAbsDiff: number;
  mismatches: MismatchPreviewItem[];
}

// =========================================================================
// 1. MASTER PASSWORD GATE MODAL FOR "CHECK MISMATCH & ADJUST"
// =========================================================================
export function MismatchPasswordGateModal({
  open,
  password,
  error,
  loading,
  onPasswordChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  password: string;
  error: string;
  loading: boolean;
  onPasswordChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={() => !loading && onClose()}
    >
      <div
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-amber-200 animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-amber-950 to-rose-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
              <Lock size={18} />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-black">
                Protected: Check Mismatch &amp; Adjust
              </h3>
              <p className="text-[11px] text-amber-200/85 font-semibold">
                Common Master Password required for ledger reconciliation
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-950 leading-relaxed">
            🔒 This action audits live warehouse inventory against the complete transaction ledger
            and allows stock adjustments. Enter the <strong>Common Master Password</strong> to
            proceed.
          </div>

          <div>
            <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1.5">
              Common Master Password *
            </label>
            <div className="relative">
              <KeyRound
                size={15}
                className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              />
              <input
                type="password"
                autoFocus
                required
                value={password}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder="Enter Common Master Password..."
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border-2 border-slate-300 focus:border-amber-500 text-sm font-black text-slate-900 outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-extrabold">
              ⚠️ {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !password.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-45 cursor-pointer"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Scale size={14} />}
              <span>{loading ? 'Verifying & Scanning...' : 'Unlock & Check Mismatch'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =========================================================================
// 2. INVENTORY VS LEDGER MISMATCH PREVIEW & CONFIRM ADJUST MODAL
// =========================================================================
export function MismatchPreviewAdjustModal({
  data,
  scopeLabel,
  selectedKeys,
  adjustError,
  isAdjusting,
  onToggleKey,
  onToggleAll,
  onClose,
  onConfirmAdjust,
}: {
  data: MismatchModalData | null;
  scopeLabel: string;
  selectedKeys: Set<string>;
  adjustError: string;
  isAdjusting: boolean;
  onToggleKey: (key: string) => void;
  onToggleAll: () => void;
  onClose: () => void;
  onConfirmAdjust: (e: React.FormEvent) => void;
}) {
  if (!data) return null;

  const allSelected = data.mismatches.length > 0 && selectedKeys.size === data.mismatches.length;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => !isAdjusting && onClose()}
    >
      <div
        className="bg-white w-full max-w-5xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-orange-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
              <Scale size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black">
                Inventory vs Transaction Ledger Reconciliation
              </h3>
              <p className="text-[11px] text-indigo-200 font-semibold">
                Scope: {scopeLabel} • Checked at {data.checkedAt}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isAdjusting}
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs shrink-0">
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <span className="block text-[10px] font-black uppercase text-slate-500">
              WH × Product Checked
            </span>
            <span className="text-base font-black text-slate-900 tabular-nums">
              {data.checkedPairs.toLocaleString()}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <span className="block text-[10px] font-black uppercase text-slate-500">
              Transactions Scanned
            </span>
            <span className="text-base font-black text-indigo-700 tabular-nums">
              {data.txScanned.toLocaleString()}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <span className="block text-[10px] font-black uppercase text-slate-500">
              Mismatches Found
            </span>
            <span
              className={`text-base font-black tabular-nums ${
                data.mismatches.length > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {data.mismatches.length.toLocaleString()}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <span className="block text-[10px] font-black uppercase text-slate-500">
              Total Abs. Variance
            </span>
            <span className="text-base font-black text-amber-700 tabular-nums">
              {data.totalAbsDiff.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {data.mismatches.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center ring-8 ring-emerald-50">
                <ShieldCheck size={34} />
              </div>
              <h4 className="text-lg font-black text-slate-900">
                100% Matched — Zero Inventory Mismatch!
              </h4>
              <p className="text-xs font-semibold text-slate-500 max-w-md mx-auto">
                Every item in inventory matches the exact transaction ledger balance.
              </p>
            </div>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 flex items-start gap-2">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Review mismatched rows below. Adjusting sets inventory quantity equal to the exact{' '}
                  <strong>Ledger Calculated Stock</strong>.
                </span>
              </div>

              <button
                type="button"
                onClick={onToggleAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-100 text-slate-800 text-xs font-extrabold cursor-pointer"
              >
                {allSelected ? (
                  <CheckSquare size={14} className="text-indigo-600" />
                ) : (
                  <Square size={14} className="text-slate-400" />
                )}
                <span>
                  Selected: {selectedKeys.size} / {data.mismatches.length}
                </span>
              </button>

              <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                  <thead className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10">✓</th>
                      <th className="py-2.5 px-3">Warehouse</th>
                      <th className="py-2.5 px-3">Product &amp; Code</th>
                      <th className="py-2.5 px-3 text-center">Fix Action</th>
                      <th className="py-2.5 px-3 text-right">Current Inv</th>
                      <th className="py-2.5 px-3 text-right">Ledger True</th>
                      <th className="py-2.5 px-3 text-right">Diff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.mismatches.map((m) => {
                      const checked = selectedKeys.has(m.key);
                      return (
                        <tr
                          key={m.key}
                          onClick={() => onToggleKey(m.key)}
                          className={`cursor-pointer ${
                            checked ? 'bg-indigo-50/40 hover:bg-indigo-50/70' : 'opacity-50'
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              readOnly
                              className="w-4 h-4 accent-indigo-600 pointer-events-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-extrabold text-slate-900">
                            {m.warehouse_name}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-extrabold text-slate-900 block">
                              {m.product_name}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              Code: {m.product_code || '-'} • {m.tx_count} txns
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase border bg-amber-50 text-amber-900 border-amber-300">
                              {m.action_type}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-600 tabular-nums">
                            {m.inventory_qty.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-emerald-700 tabular-nums">
                            {m.ledger_qty.toLocaleString()}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-black tabular-nums ${
                              m.difference > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {m.difference > 0
                              ? `+${m.difference.toLocaleString()}`
                              : m.difference.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 shrink-0">
          {data.mismatches.length === 0 ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
              >
                Great, Close
              </button>
            </div>
          ) : (
            <form onSubmit={onConfirmAdjust} className="space-y-3">
              {adjustError && (
                <div className="px-3.5 py-2 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs font-extrabold">
                  ⚠️ {adjustError}
                </div>
              )}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <span className="text-xs font-bold text-emerald-800 inline-flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-emerald-600" />
                  Master Password verified — ready to synchronize selected items
                </span>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    disabled={isAdjusting}
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAdjusting || selectedKeys.size === 0}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-45 cursor-pointer"
                  >
                    {isAdjusting ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Package size={14} />
                    )}
                    <span>
                      {isAdjusting
                        ? 'Adjusting Database...'
                        : `Final Confirm & Adjust (${selectedKeys.size})`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. BIG GREEN-TICK SUCCESS SCREEN POPUP
// =========================================================================
export function GreenTickSuccessModal({
  popup,
  onClose,
}: {
  popup: { title: string; subtitle: string } | null;
  onClose: () => void;
}) {
  if (!popup) return null;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-emerald-200 animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50 shadow-inner mb-4">
            <div className="w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg">
              <svg
                className="w-9 h-9"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
          </div>
          <h3 className="text-xl font-black text-slate-900">{popup.title}</h3>
          <p className="text-xs font-semibold text-slate-600 mt-1.5 leading-relaxed">
            {popup.subtitle}
          </p>
        </div>
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md cursor-pointer"
          >
            OK, Done
          </button>
        </div>
      </div>
    </div>
  );
}