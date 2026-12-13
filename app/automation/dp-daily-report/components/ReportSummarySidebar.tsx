'use client';

import React from 'react';
import {
  Copy,
  History,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import {
  WhatsAppTemplateConfig,
  getWhatsAppButtonClasses,
} from '@/lib/whatsappBuilder';
import {
  HistoryDistributionRecord,
  formatDisplayDate,
  formatStoredWallTime,
  getDisplayUserName,
  getStreamBadgeClass,
} from './DistributionHistorySection';
import { AnimatedSubmitReportButton } from './ManifestThemeAndAlertKit';

export interface SummaryProductRow {
  key: string;
  dp_id: string;
  dp_name: string;
  stream: 'LPG' | 'NFI';
  product_id: string;
  product_name: string;
  unit_type: string;
  is_open_stock: boolean;
  draft_qty: number;
  draft_hh: number;
  warehouse_id: string | null;
  effective_available: number;
  remaining_after: number;
  is_shortage: boolean;
}

const SOFT_ROW_PALETTE = [
  'bg-sky-50/85 hover:bg-sky-100/75 border-l-sky-400',
  'bg-emerald-50/85 hover:bg-emerald-100/75 border-l-emerald-400',
  'bg-amber-50/85 hover:bg-amber-100/75 border-l-amber-400',
  'bg-violet-50/85 hover:bg-violet-100/75 border-l-violet-400',
  'bg-cyan-50/85 hover:bg-cyan-100/75 border-l-cyan-400',
  'bg-pink-50/80 hover:bg-pink-100/70 border-l-pink-400',
];

interface ReportSummarySidebarProps {
  dpLabel: string;
  streamFilter?: 'ALL' | 'LPG' | 'NFI';
  reportDate: string;
  isAllDpsMode?: boolean;
  totalLinesToSave?: number;
  missingHhTitles: string[];
  stockShortagesCount: number;
  productSummaryList: SummaryProductRow[];
  canSubmit: boolean;
  checkingDuplicate: boolean;
  savingReport: boolean;
  loadedDist: HistoryDistributionRecord | null;
  onInitiateSubmit: () => void;
  draftSaveState: 'idle' | 'saving' | 'saved' | 'error';
  canSaveDraft: boolean;
  onSaveDraft: () => void;
  whatsappTemplates: WhatsAppTemplateConfig[];
  onCopyWhatsAppTemplate: (tpl: WhatsAppTemplateConfig) => void;
  /** Passed ONLY on /automation/dp-daily-report to open the WhatsApp Cube Builder */
  onOpenWhatsAppBuilder?: () => void;
  previousReports: HistoryDistributionRecord[];
  dpNameById: (id: string | null) => string;
  onRefreshPrevious: () => void;
  onLoadPreviousReport: (dist: HistoryDistributionRecord) => void;
}

export default function ReportSummarySidebar({
  dpLabel,
  reportDate,
  isAllDpsMode = false,
  missingHhTitles,
  stockShortagesCount,
  productSummaryList,
  canSubmit,
  checkingDuplicate,
  savingReport,
  loadedDist,
  onInitiateSubmit,
  draftSaveState,
  canSaveDraft,
  onSaveDraft,
  whatsappTemplates,
  onCopyWhatsAppTemplate,
  onOpenWhatsAppBuilder,
  previousReports,
  dpNameById,
  onRefreshPrevious,
  onLoadPreviousReport,
}: ReportSummarySidebarProps) {
  const enabledWaTemplates = whatsappTemplates.filter((t) => t.enabled);

  return (
    <div className="xl:col-span-4 space-y-4">
      {/* MAIN FINAL REPORT SUMMARY CARD */}
      <div className="rounded-2xl p-[1.5px] bg-gradient-to-br from-indigo-400 via-cyan-400 to-emerald-400 shadow-lg">
        <div className="rounded-[15px] overflow-hidden bg-gradient-to-b from-white via-slate-50/90 to-indigo-50/55">
          {/* Sporty Gradient Header */}
          <div className="p-4 bg-gradient-to-r from-[#0f172a] via-[#1e1b4b] to-[#134e4a] text-white space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black tracking-tight">Final Report Summary</h2>
              {productSummaryList.length > 0 && (
                <span className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-cyan-400/20 text-cyan-200 border border-cyan-300/40 shrink-0 whitespace-nowrap">
                  {productSummaryList.length} Item{productSummaryList.length === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-indigo-100/90 font-semibold">
              {dpLabel} •{' '}
              <span className="text-amber-300 font-black">{formatDisplayDate(reportDate)}</span>
            </p>
          </div>

          <div className="p-3.5 sm:p-4 space-y-3.5">
            {missingHhTitles.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
                <p className="font-extrabold">
                  ⚠ Manifest Total HH Missing ({missingHhTitles.length})
                </p>
                <p className="text-[11px]">
                  Enter <strong>Total HH</strong> for: {missingHhTitles.join(', ')}
                </p>
              </div>
            )}

            {stockShortagesCount > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
                <p className="font-extrabold">
                  ⚠ Stock Mismatch Warning ({stockShortagesCount} product(s))
                </p>
                <p className="text-[11px]">
                  Distributed quantity exceeds available warehouse inventory for highlighted items
                  below. Review before submitting!
                </p>
              </div>
            )}

            {/* Soft Multi-Color Differentiated Product Summary Table */}
            {productSummaryList.length === 0 ? (
              <div className="p-4 rounded-xl bg-white/80 border border-dashed border-slate-300 text-center text-xs text-slate-400 font-semibold italic">
                No non-zero product quantities entered yet.
              </div>
            ) : (
              <div className="border border-indigo-200/80 rounded-xl overflow-hidden shadow-2xs bg-white">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-gradient-to-r from-slate-800 via-indigo-900 to-slate-800 text-white text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="px-2.5 py-2">Product</th>
                      <th className="px-1.5 py-2 text-right">Qty</th>
                      <th className="px-1.5 py-2 text-right">HH</th>
                      <th className="px-1.5 py-2 text-right">Stock</th>
                      <th className="px-2.5 py-2 text-right">Rem.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white tabular-nums">
                    {productSummaryList.map((ps, idx) => {
                      const rowTint = ps.is_shortage
                        ? 'bg-rose-100/90 text-rose-950 border-l-rose-600'
                        : SOFT_ROW_PALETTE[idx % SOFT_ROW_PALETTE.length];

                      return (
                        <tr
                          key={ps.key}
                          className={`border-l-[3px] transition-colors ${rowTint}`}
                        >
                          <td className="px-2 py-2 font-bold text-slate-900 break-words">
                            <span
                              className={`inline-block text-[8.5px] font-black px-1.5 py-0.2 rounded mr-1 text-white shadow-2xs ${
                                ps.stream === 'LPG' ? 'bg-indigo-600' : 'bg-emerald-600'
                              }`}
                            >
                              {ps.stream}
                            </span>
                            {ps.product_name}
                            {isAllDpsMode && (
                              <span className="block text-[9px] text-slate-500 font-semibold mt-0.5">
                                {ps.dp_name}
                              </span>
                            )}
                          </td>
                          <td className="px-1.5 py-2 text-right font-black text-slate-950">
                            {ps.draft_qty}
                          </td>
                          <td className="px-1.5 py-2 text-right font-extrabold text-indigo-700">
                            {ps.draft_hh}
                          </td>
                          <td className="px-1.5 py-2 text-right font-mono text-slate-700">
                            {ps.is_open_stock
                              ? '∞'
                              : ps.warehouse_id
                              ? ps.effective_available
                              : '-'}
                          </td>
                          <td
                            className={`px-2 py-2 text-right font-mono font-black ${
                              ps.is_shortage ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {ps.is_open_stock
                              ? '∞'
                              : ps.warehouse_id
                              ? ps.remaining_after
                              : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-2 border-t border-indigo-200/70">
              <AnimatedSubmitReportButton
                disabled={!canSubmit || checkingDuplicate || savingReport}
                checkingDuplicate={checkingDuplicate}
                isEditingLoaded={Boolean(loadedDist)}
                onClick={onInitiateSubmit}
              />

              {!loadedDist && (
                <button
                  type="button"
                  onClick={onSaveDraft}
                  disabled={draftSaveState === 'saving' || !canSaveDraft}
                  className="w-full py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-950 text-xs font-extrabold disabled:opacity-40 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  {draftSaveState === 'saving' ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Save size={13} />
                  )}
                  <span>{draftSaveState === 'saving' ? 'Saving...' : 'Save Draft'}</span>
                </button>
              )}

              {/* Dynamic WhatsApp Copy Buttons (Driven by Global DB Cube Builder) */}
              {enabledWaTemplates.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 inline-flex items-center gap-1">
                      <MessageSquareText size={11} className="text-emerald-600" />
                      <span>WhatsApp Copy</span>
                    </span>
                    {onOpenWhatsAppBuilder && (
                      <button
                        type="button"
                        onClick={onOpenWhatsAppBuilder}
                        className="inline-flex items-center gap-1 text-[10px] font-black text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
                        title="Open Dynamic WhatsApp Cube Builder"
                      >
                        <SlidersHorizontal size={10} />
                        <span>Customize Cubes</span>
                      </button>
                    )}
                  </div>

                  <div
                    className={`grid gap-2 ${
                      enabledWaTemplates.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                    }`}
                  >
                    {enabledWaTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onCopyWhatsAppTemplate(tpl)}
                        disabled={!canSubmit}
                        className={`py-2 px-2.5 rounded-xl border text-[11.5px] font-extrabold disabled:opacity-40 inline-flex items-center justify-center gap-1.5 transition shadow-2xs cursor-pointer ${getWhatsAppButtonClasses(
                          tpl.buttonColor
                        )}`}
                        title={`Copy "${tpl.buttonLabel}" to clipboard`}
                      >
                        <Copy size={12} className="shrink-0" />
                        <span className="truncate">{tpl.buttonLabel}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* INTERACTIVE LOAD PREVIOUS REPORT CARD (DISTINCT WARM-VIOLET GRADIENT THEME) */}
      <div className="rounded-2xl p-[1.5px] bg-gradient-to-br from-amber-400 via-fuchsia-500 to-indigo-500 shadow-md">
        <div className="rounded-[15px] overflow-hidden bg-gradient-to-b from-amber-50/55 via-white to-violet-50/65">
          <div className="px-4 py-3 bg-gradient-to-r from-[#2e1065] via-[#312e81] to-[#7c2d12] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
                <History size={14} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black tracking-tight truncate">
                    Load Previous Report
                  </span>
                  <span className="text-[10px] font-black px-2 py-0.2 rounded-full bg-amber-400 text-slate-950 shrink-0">
                    {previousReports.length}
                  </span>
                </div>
                <p className="text-[10.5px] text-amber-200/90 font-bold">
                  {formatDisplayDate(reportDate)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefreshPrevious}
              className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-white transition shrink-0 cursor-pointer"
            >
              <RefreshCw size={11} />
              <span>Refresh</span>
            </button>
          </div>

          {previousReports.length === 0 ? (
            <div className="p-5 text-center text-xs font-semibold text-slate-500">
              No reports submitted yet for {formatDisplayDate(reportDate)}.
            </div>
          ) : (
            <div className="divide-y divide-amber-200/50">
              {previousReports.map((dist) => {
                const dItems = dist.distribution_items || [];
                const sumQty = dItems.reduce((a, b) => a + (Number(b.quantity) || 0), 0);
                const streamLbl = (dist.distribution_type || '').trim().toUpperCase();
                const isLoaded = loadedDist?.id === dist.id;
                const distDpLabel =
                  dist.distribution_points?.name || dpNameById(dist.distribution_point_id);

                return (
                  <div
                    key={dist.id}
                    className={`p-3 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                      isLoaded
                        ? 'bg-amber-100/80 border-l-4 border-l-amber-500'
                        : 'hover:bg-violet-50/75'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {streamLbl && (
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${getStreamBadgeClass(
                              streamLbl
                            )}`}
                          >
                            {streamLbl}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 truncate">{distDpLabel}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        <span className="font-mono font-black text-violet-700">
                          DIST-{dist.id.split('-')[0].toUpperCase()}
                        </span>{' '}
                        • {dItems.length} line(s) • Qty: <strong>{sumQty}</strong>
                      </p>
                      <p className="text-[10px] text-slate-500">
                        By {getDisplayUserName(dist.created_by_name, dist.created_by_email)} •{' '}
                        {dist.submitted_at_gmt6 || formatStoredWallTime(dist.created_at)}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {isLoaded ? (
                        <span className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-amber-500 text-white shadow-2xs">
                          Loaded
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onLoadPreviousReport(dist)}
                          className="text-[11px] font-black px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white shadow-xs transition active:scale-95 cursor-pointer"
                        >
                          Load
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}