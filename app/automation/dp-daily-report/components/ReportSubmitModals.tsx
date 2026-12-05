'use client';

import React, { useEffect, useState } from 'react';
import {
  HistoryDistributionRecord,
  formatDisplayDate,
  formatStoredWallTime,
  getDisplayUserName,
  getStreamBadgeClass,
} from './DistributionHistorySection';

export interface PendingReviewLine {
  manifest_id: string;
  manifest_title: string;
  stream_type: 'LPG' | 'NFI';
  manifest_total_hh: number | null;
  product_id: string;
  product_name: string;
  product_code?: string;
  unit_type: string;
  quantity: number;
  total_hh: number;
}

export interface PendingSaveGroup {
  distribution_id: string | null;
  distribution_point_id: string;
  dp_name: string;
  warehouse_id: string | null;
  distribution_type: 'LPG & NFI' | 'LPG' | 'NFI';
  items: PendingReviewLine[];
}

export interface StockShortageItem {
  key: string;
  dp_name: string;
  stream: 'LPG' | 'NFI';
  product_name: string;
  draft_qty: number;
  effective_available: number;
  remaining_after: number;
}

export interface ActionSuccessInfo {
  kind: 'submitted' | 'updated' | 'deleted' | 'fetched';
  title: string;
  subtitle: string;
  reportDate?: string;
  transactions?: {
    txn_code: string;
    dp_name: string;
    distribution_type?: string | null;
    item_count?: number;
    total_qty?: number;
    mode?: string;
  }[];
  fetchSummary?: {
    matchedManifests: number;
    zeroRowManifests: number;
    totalProductsPopulated: number;
    totalQtyExtracted: number;
    details: { title: string; stream: 'LPG' | 'NFI'; preview: string }[];
  };
}

interface ReportSubmitModalsProps {
  reportDate: string;
  submitterName: string;
  remarks: string;
  saveGroups: PendingSaveGroup[];
  stockShortages: StockShortageItem[];
  duplicateExistingReports: HistoryDistributionRecord[];
  duplicateWarningOpen: boolean;
  reviewModalOpen: boolean;
  isAdditionalConfirmed: boolean;
  isSubmitting: boolean;
  submitStatusText?: string;
  submitErrorText?: string;
  successPopup: ActionSuccessInfo | null;
  onCloseDuplicateWarning: () => void;
  onProceedFromDuplicateWarning: () => void;
  onLoadExistingFromDuplicate?: (dist: HistoryDistributionRecord) => void;
  onCloseReviewModal: () => void;
  onConfirmSubmit: () => Promise<void>;
  onCloseSuccessPopup: () => void;
}

export default function ReportSubmitModals({
  reportDate,
  submitterName,
  remarks,
  saveGroups,
  stockShortages,
  duplicateExistingReports,
  duplicateWarningOpen,
  reviewModalOpen,
  isAdditionalConfirmed,
  isSubmitting,
  submitStatusText,
  submitErrorText,
  successPopup,
  onCloseDuplicateWarning,
  onProceedFromDuplicateWarning,
  onLoadExistingFromDuplicate,
  onCloseReviewModal,
  onConfirmSubmit,
  onCloseSuccessPopup,
}: ReportSubmitModalsProps) {
  const [emergencyAckChecked, setEmergencyAckChecked] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (duplicateWarningOpen) {
      setEmergencyAckChecked(false);
    }
  }, [duplicateWarningOpen]);

  useEffect(() => {
    if (!successPopup) {
      setCopiedCode(null);
    }
  }, [successPopup]);

  const handleCopyTxnCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const totalLineCount = saveGroups.reduce((sum, g) => sum + g.items.length, 0);
  const anyUpdatingLoaded = saveGroups.some((g) => Boolean(g.distribution_id));

  return (
    <>
      {/* 1. SAME-DAY DUPLICATE REPORT WARNING POPUP (WITH DOUBLE CONFIRMATION) */}
      {duplicateWarningOpen && duplicateExistingReports.length > 0 && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={onCloseDuplicateWarning}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden border border-amber-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Warning Header */}
            <div className="p-5 border-b border-amber-200 bg-amber-50 flex justify-between items-start gap-3 shrink-0">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center text-xl shrink-0">
                  ⚠️
                </div>
                <div>
                  <h3 className="font-black text-amber-950 text-base md:text-lg leading-tight">
                    Report Already Submitted for {formatDisplayDate(reportDate)}!
                  </h3>
                  <p className="text-xs text-amber-800 font-semibold mt-1">
                    Recommended: 1 combined distribution report per DP per day. Found{' '}
                    <strong>{duplicateExistingReports.length}</strong> existing report(s) for this
                    date.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseDuplicateWarning}
                className="px-2.5 py-1 bg-white border border-amber-200 text-amber-700 rounded-lg hover:bg-amber-100 font-bold text-xs"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Body: Existing Reports List */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {duplicateExistingReports.map((rep, idx) => {
                const subName = getDisplayUserName(rep.created_by_name, rep.created_by_email);
                const subTime = rep.submitted_at_gmt6 || formatStoredWallTime(rep.created_at);
                const editCnt = Number(rep.edit_count) || 0;
                const dpName = rep.distribution_points?.name || 'Distribution Point';
                const streamLabel = (rep.distribution_type || '').trim().toUpperCase();

                return (
                  <div
                    key={rep.id}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50"
                  >
                    <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-indigo-700 font-mono">
                          #{idx + 1} DIST-{rep.id.split('-')[0].toUpperCase()}
                        </span>
                        {streamLabel && (
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${getStreamBadgeClass(
                              streamLabel
                            )}`}
                          >
                            {streamLabel}
                          </span>
                        )}
                        <span className="font-bold text-slate-900">{dpName}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-600 font-semibold">
                        <span>
                          By <strong className="text-slate-900">{subName}</strong> • {subTime}
                          {editCnt > 0 && (
                            <span className="ml-1 text-amber-700">(Edited {editCnt}x)</span>
                          )}
                        </span>
                        {onLoadExistingFromDuplicate && (
                          <button
                            type="button"
                            onClick={() => onLoadExistingFromDuplicate(rep)}
                            className="px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 font-bold text-[10px]"
                          >
                            Load to Edit / Add Items
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 bg-white">
                      {(rep.distribution_items || []).map((item) => (
                        <div
                          key={item.id}
                          className="px-4 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {item.products?.name || 'Unknown Product'}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {item.manifests?.title || '-'}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 font-bold">
                            <span className="text-indigo-700">
                              {item.quantity} {item.products?.unit_type || 'pcs'}
                            </span>
                            <span className="text-emerald-700">{item.total_hh} HH</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {rep.remarks && (
                      <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-600">
                        <strong>Remarks:</strong> {rep.remarks}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 space-y-2.5 text-xs text-amber-950">
                <p className="leading-relaxed">
                  If you want to add new products or update quantities inside the existing report,
                  click <strong>Load to Edit / Add Items</strong> above instead of creating a second
                  transaction.
                </p>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white border border-amber-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={emergencyAckChecked}
                    onChange={(e) => setEmergencyAckChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                  />
                  <span className="font-bold text-amber-950 leading-snug">
                    Double Confirmation: I confirm this is an urgent additional report for{' '}
                    {formatDisplayDate(reportDate)} and should be submitted as a separate new
                    transaction (inventory &amp; ledger will be deducted accordingly).
                  </span>
                </label>
              </div>
            </div>

            {/* Fixed Warning Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col-reverse sm:flex-row justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onCloseDuplicateWarning}
                className="px-5 py-2.5 bg-white border border-slate-300 text-slate-700 font-bold rounded-xl hover:bg-slate-100 text-xs md:text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!emergencyAckChecked}
                onClick={onProceedFromDuplicateWarning}
                className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs md:text-sm shadow-md disabled:opacity-40 transition-colors"
              >
                Yes, Proceed to Review Additional Report →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. AT-A-GLANCE REVIEW & FINAL SUBMIT POPUP (COMBINED LPG + NFI SINGLE TRANSACTION PER DP) */}
      {reviewModalOpen && saveGroups.length > 0 && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !isSubmitting && onCloseReviewModal()}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Modal Header */}
            <div
              className={`px-5 py-4 border-b flex items-start justify-between gap-3 shrink-0 ${
                stockShortages.length > 0
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-indigo-50/80 border-indigo-100'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-black text-slate-900 text-base md:text-lg">
                    {anyUpdatingLoaded
                      ? 'Review & Update Combined Distribution Report'
                      : 'Review All Inputs Before Submitting'}
                  </h3>
                  {isAdditionalConfirmed && (
                    <span className="text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full uppercase">
                      Additional Emergency Report
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 font-semibold mt-0.5">
                  LPG &amp; NFI items are combined into 1 single transaction per DP. Warehouse
                  stocks, ledger &amp; manifest totals update automatically in one atomic
                  transaction.
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onCloseReviewModal}
                className="px-2.5 py-1 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-100 font-bold text-xs shrink-0 disabled:opacity-40"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
              {/* Top Meta Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">
                    Report Date (GMT+6)
                  </span>
                  <span className="font-black text-slate-900 text-sm">
                    {formatDisplayDate(reportDate)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">
                    Logged-In User (Auto Audit)
                  </span>
                  <span className="font-bold text-slate-800 text-sm truncate block">
                    {submitterName || 'Logged-in User'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">
                    Submission Scope
                  </span>
                  <span className="font-bold text-indigo-700 text-sm">
                    {saveGroups.length} Transaction{saveGroups.length > 1 ? 's' : ''} •{' '}
                    {totalLineCount} Product Line{totalLineCount > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              {/* Stock Shortage Warning */}
              {stockShortages.length > 0 && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 space-y-1.5">
                  <p className="font-extrabold text-sm">
                    ⚠ Stock Shortage Warning ({stockShortages.length} product(s))
                  </p>
                  <p>
                    The following product(s) exceed available warehouse stock. Double-check before
                    confirming:
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5 font-semibold">
                    {stockShortages.map((s) => (
                      <li key={s.key}>
                        [{s.stream}] {s.product_name} ({s.dp_name}): Entered {s.draft_qty} vs
                        Available {s.effective_available} (Short by {Math.abs(s.remaining_after)})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* At-a-Glance Table Grouped by DP (Combined LPG + NFI) */}
              {saveGroups.map((grp) => (
                <div
                  key={grp.distribution_point_id}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-100/80">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded ${getStreamBadgeClass(
                          grp.distribution_type
                        )}`}
                      >
                        {grp.distribution_type}
                      </span>
                      <span className="font-extrabold text-slate-900 text-sm">{grp.dp_name}</span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-600">
                      {grp.items.length} item{grp.items.length > 1 ? 's' : ''} •{' '}
                      {grp.distribution_id
                        ? `Updating DIST-${grp.distribution_id.split('-')[0].toUpperCase()}`
                        : '1 Combined Transaction'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2">Manifest</th>
                          <th className="px-3 py-2">Product</th>
                          <th className="px-3 py-2 text-right w-28">Qty</th>
                          <th className="px-3 py-2 text-right w-24">HH</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {grp.items.map((line, idx) => (
                          <tr
                            key={`${line.manifest_id}_${line.product_id}_${idx}`}
                            className="hover:bg-slate-50"
                          >
                            <td className="px-3 py-2 text-xs font-semibold text-slate-700 align-top">
                              <div className="flex items-start gap-1.5">
                                <span
                                  className={`mt-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded shrink-0 ${getStreamBadgeClass(
                                    line.stream_type
                                  )}`}
                                >
                                  {line.stream_type}
                                </span>
                                <span>{line.manifest_title}</span>
                              </div>
                              {line.manifest_total_hh !== null && (
                                <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  Manifest Total HH: {line.manifest_total_hh}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-xs font-bold text-slate-900 align-top">
                              {line.product_name}
                              {line.product_code && (
                                <span className="block text-[10px] font-mono font-normal text-slate-400">
                                  {line.product_code}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-sm font-black text-indigo-700 text-right whitespace-nowrap align-top">
                              {line.quantity.toLocaleString()}{' '}
                              <span className="text-[10px] font-bold text-slate-500 uppercase">
                                {line.unit_type}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-sm font-black text-emerald-700 text-right whitespace-nowrap align-top">
                              {line.total_hh.toLocaleString()}{' '}
                              <span className="text-[10px] font-bold text-slate-500 uppercase">
                                HH
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              {remarks.trim() && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Remarks / Audit Notes
                  </p>
                  <p className="text-xs font-semibold text-slate-800">{remarks}</p>
                </div>
              )}
            </div>

            {/* Live Auto-Retry Status / Safe Rollback Error Banner */}
            {(submitStatusText || submitErrorText) && (
              <div className="px-5 py-2.5 border-t border-slate-200 bg-white shrink-0 space-y-2">
                {submitStatusText && (
                  <div className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-bold flex items-center gap-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-indigo-600 animate-ping shrink-0" />
                    <span>{submitStatusText}</span>
                  </div>
                )}
                {submitErrorText && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs space-y-0.5">
                    <p className="font-extrabold">⚠ Submission Failed: {submitErrorText}</p>
                    <p className="text-[11px] text-rose-800">
                      No broken or partial report was saved to the database. Your inputs are still
                      safe — check your connection and click Retry.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Fixed Footer Buttons */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-center justify-between gap-2.5 shrink-0">
              <span className="text-[11px] font-semibold text-slate-500">
                Atomic transaction: either 100% saves cleanly or rolls back safely with auto-retry.
              </span>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={onCloseReviewModal}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100 disabled:opacity-50"
                >
                  ← Back &amp; Edit
                </button>
                <button
                  type="button"
                  onClick={onConfirmSubmit}
                  disabled={isSubmitting}
                  className={`px-6 py-2.5 rounded-xl text-white text-xs font-extrabold shadow-md disabled:opacity-50 transition-colors ${
                    stockShortages.length > 0
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isSubmitting
                    ? 'Submitting...'
                    : submitErrorText
                    ? '↻ Retry Submit Safely'
                    : stockShortages.length > 0
                    ? 'Confirm & Submit Anyway (Shortage)'
                    : anyUpdatingLoaded
                    ? '✓ Confirm & Update Report'
                    : '✓ Confirm & Submit Report'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. BIG GREEN TICK CONFIRMATION POPUP (FOR SUBMIT, EDIT, DELETE & AUTO-FETCH) */}
      {successPopup && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4"
          onClick={onCloseSuccessPopup}
        >
          <div
            className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-emerald-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Green Tick Hero */}
            <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center shrink-0">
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

              <h3 className="text-xl font-black text-slate-900 leading-tight">
                {successPopup.title}
              </h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5 max-w-md">
                {successPopup.subtitle}
              </p>

              {successPopup.reportDate && (
                <span className="mt-2.5 inline-block text-[11px] font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  Report Date: {formatDisplayDate(successPopup.reportDate)}
                </span>
              )}
            </div>

            {/* Middle Details Body (TXN IDs or Fetch Extraction Summary) */}
            <div className="px-6 pb-5 overflow-y-auto space-y-3 text-xs">
              {/* Saved / Edited / Deleted Transaction IDs */}
              {Array.isArray(successPopup.transactions) && successPopup.transactions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 text-center">
                    {successPopup.kind === 'deleted'
                      ? 'Deleted Transaction Reference'
                      : 'Transaction Reference ID'}
                  </p>
                  {successPopup.transactions.map((tx, idx) => (
                    <div
                      key={`${tx.txn_code}_${idx}`}
                      className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-base font-black font-mono text-emerald-900 tracking-wide">
                            {tx.txn_code}
                          </span>
                          {tx.distribution_type && (
                            <span
                              className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${getStreamBadgeClass(
                                tx.distribution_type
                              )}`}
                            >
                              {tx.distribution_type}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-800 truncate mt-0.5">
                          {tx.dp_name}
                        </p>
                        {(typeof tx.item_count === 'number' || typeof tx.total_qty === 'number') && (
                          <p className="text-[11px] text-slate-600 font-semibold mt-0.5">
                            {tx.item_count ?? 0} product line(s) • Total Qty:{' '}
                            <strong className="text-emerald-800">
                              {(tx.total_qty ?? 0).toLocaleString()}
                            </strong>
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyTxnCode(tx.txn_code)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-bold text-[11px] shrink-0 transition-colors"
                      >
                        {copiedCode === tx.txn_code ? '✓ Copied' : 'Copy ID'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Portal Auto-Fetch Extraction Summary */}
              {successPopup.fetchSummary && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="block text-[10px] font-bold text-emerald-700 uppercase">
                        Matched
                      </span>
                      <span className="text-lg font-black text-emerald-900">
                        {successPopup.fetchSummary.matchedManifests}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                      <span className="block text-[10px] font-bold text-indigo-700 uppercase">
                        Total Qty
                      </span>
                      <span className="text-lg font-black text-indigo-900">
                        {successPopup.fetchSummary.totalQtyExtracted.toLocaleString()}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase">
                        0-Row
                      </span>
                      <span className="text-lg font-black text-slate-700">
                        {successPopup.fetchSummary.zeroRowManifests}
                      </span>
                    </div>
                  </div>

                  {successPopup.fetchSummary.details.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold text-slate-600 uppercase">
                        Extracted Manifest Summary
                      </div>
                      <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto bg-white">
                        {successPopup.fetchSummary.details.map((d, i) => (
                          <div
                            key={i}
                            className="px-3 py-2 flex items-start justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 flex items-start gap-1.5">
                              <span
                                className={`mt-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded shrink-0 ${getStreamBadgeClass(
                                  d.stream
                                )}`}
                              >
                                {d.stream}
                              </span>
                              <span className="font-bold text-slate-800 truncate">{d.title}</span>
                            </div>
                            <span className="font-mono font-bold text-emerald-700 shrink-0 text-right">
                              {d.preview}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Done Button */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 shrink-0">
              <button
                type="button"
                onClick={onCloseSuccessPopup}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md transition-colors"
              >
                OK, Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}