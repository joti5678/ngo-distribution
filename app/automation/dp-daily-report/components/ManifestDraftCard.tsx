'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  ManifestThemeSettings,
  resolveManifestCardStyle,
} from '@/lib/manifestThemes';

export type SharedHhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

export interface SharedProductOption {
  id: string;
  name: string;
  code: string | null;
}

export interface SharedDraftProductLine {
  key: string;
  product_id: string;
  qty_per_hh: number;
  report_column_header: string;
  quantity: number;
  item_hh: number;
  hh_manually_edited: boolean;
}

export interface SharedManifestCardBlock {
  manifest_id: string;
  distribution_point_id: string;
  stream_type: 'LPG' | 'NFI';
  title: string;
  manifest_type: string | null;
  hh_calc_mode: SharedHhCalcMode;
  total_hh: string;
  total_hh_manually_edited: boolean;
  restored_from_draft: boolean;
  products: SharedDraftProductLine[];
  // GDT V2 Daily Store source indicator (FINAL / TEST)
  v2_source_status?: 'FINAL' | 'TEST' | null;
  // User report page fields
  prefilled_from_portal?: boolean;
  last_synced_at?: string | null;
  // Automation report page fields
  entry_mode?: 'auto' | 'manual' | 'hybrid';
  fetch_status?: 'not_fetched' | 'matched' | 'no_rows' | 'manual_only';
  last_fetched_at?: string | null;
  source_daily_report_name?: string | null;
  raw_preview?: string;
}

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

function getHhModeBadgeMeta(mode: SharedHhCalcMode): { label: string; cls: string } {
  if (mode === 'max_item_hh') {
    return { label: 'Auto: MAX HH', cls: 'bg-teal-50 text-teal-800 border-teal-200' };
  }
  if (mode === 'manual_required') {
    return { label: 'Manual HH Required', cls: 'bg-orange-50 text-orange-800 border-orange-300' };
  }
  return { label: 'Auto: SUM HH', cls: 'bg-blue-50 text-blue-800 border-blue-200' };
}

interface ManifestDraftCardProps {
  block: SharedManifestCardBlock;
  index: number;
  themeSettings: ManifestThemeSettings;
  products: SharedProductOption[];
  reportDate: string;
  isAutomationView?: boolean;
  formatSyncTime: (iso: string | null) => string;
  getAvailableStockFor: (
    dpId: string,
    stream: 'LPG' | 'NFI',
    productId: string
  ) => { whId: string | null; available: number; isOpenStock: boolean };
  onUpdateTotalHh: (manifestId: string, rawVal: string) => void;
  onResetTotalHh: (manifestId: string) => void;
  onUpdateProductLine: (
    manifestId: string,
    lineKey: string,
    patch: Partial<SharedDraftProductLine>
  ) => void;
  onProductQtyChange: (
    manifestId: string,
    pl: SharedDraftProductLine,
    rawVal: string
  ) => void;
  onProductHhChange: (
    manifestId: string,
    pl: SharedDraftProductLine,
    rawVal: string
  ) => void;
  onAddManualProductLine: (manifestId: string) => void;
}

export default function ManifestDraftCard({
  block,
  index,
  themeSettings,
  products,
  reportDate,
  isAutomationView = false,
  formatSyncTime,
  getAvailableStockFor,
  onUpdateTotalHh,
  onResetTotalHh,
  onUpdateProductLine,
  onProductQtyChange,
  onProductHhChange,
  onAddManualProductLine,
}: ManifestDraftCardProps) {
  const isLpg = block.stream_type === 'LPG';
  const hhBadge = getHhModeBadgeMeta(block.hh_calc_mode);
  const hasActiveLine = block.products.some(
    (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
  );
  const parsedHh = parseInt(block.total_hh.trim(), 10);
  const isMissingRequiredHh = hasActiveLine && (!Number.isFinite(parsedHh) || parsedHh <= 0);

  const isPortalSynced = isAutomationView
    ? block.fetch_status === 'matched'
    : Boolean(block.prefilled_from_portal);

  const cardStyle = resolveManifestCardStyle(themeSettings, index, {
    isLpg,
    isMissingRequiredHh,
    restoredFromDraft: block.restored_from_draft,
    isPortalSynced,
  });

  return (
    <div id={`manifest-block-${block.manifest_id}`} className={cardStyle.outerClass}>
      <div className={cardStyle.innerClass}>
        {/* Responsive Manifest Header */}
        <div
          className={`p-3 sm:p-3.5 border-b flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 ${cardStyle.headerClass}`}
        >
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-900 text-white">
                #{index + 1}
              </span>
              <span
                className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full text-white ${
                  isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
                }`}
              >
                {block.stream_type}
              </span>

              {isAutomationView && block.entry_mode && (
                <span
                  className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                    block.entry_mode === 'auto'
                      ? 'bg-slate-800 text-white'
                      : block.entry_mode === 'hybrid'
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-600 text-white'
                  }`}
                >
                  {block.entry_mode}
                </span>
              )}

              {block.manifest_type && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/85 text-sky-900 border border-sky-200">
                  {block.manifest_type}
                </span>
              )}
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${hhBadge.cls}`}>
                {hhBadge.label}
              </span>
              {block.restored_from_draft && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-800">
                  💾 From Draft
                </span>
              )}

              {!block.restored_from_draft && block.v2_source_status && (
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                    block.v2_source_status === 'FINAL'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-amber-400 text-slate-950 border-amber-500'
                  }`}
                >
                  ⚡ GDT V2 {block.v2_source_status}
                </span>
              )}

              {isAutomationView ? (
                <>
                  {block.fetch_status === 'matched' && !block.restored_from_draft && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                      ✓ Auto-Matched ({formatSyncTime(block.last_fetched_at || null)})
                    </span>
                  )}
                  {block.fetch_status === 'no_rows' && !block.restored_from_draft && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                      0 rows on portal for {reportDate}
                    </span>
                  )}
                </>
              ) : (
                block.prefilled_from_portal &&
                !block.restored_from_draft && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    ✓ Synced ({formatSyncTime(block.last_synced_at || null)})
                  </span>
                )
              )}
            </div>

            <h3 className="text-sm font-black text-slate-900 leading-snug break-words">
              {block.title}
            </h3>

            {isAutomationView && block.source_daily_report_name && (
              <p className="text-[11px] text-slate-600 break-words">
                Source Report: <strong>{block.source_daily_report_name}</strong>
                {block.raw_preview && (
                  <span className="ml-1.5 text-indigo-800 font-mono">[{block.raw_preview}]</span>
                )}
              </p>
            )}
          </div>

          {/* Dynamic & Mandatory Manifest Total HH Input */}
          <div className="flex flex-col sm:items-end gap-1 shrink-0 w-full sm:w-auto">
            <div
              className={`w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2 rounded-xl px-3 py-1.5 border-2 transition ${
                isMissingRequiredHh
                  ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-200'
                  : block.hh_calc_mode === 'manual_required' && !block.total_hh
                  ? 'bg-amber-50 border-amber-400'
                  : block.total_hh_manually_edited
                  ? 'bg-indigo-50 border-indigo-400'
                  : 'bg-white/95 border-slate-300'
              }`}
              title="Manifest-level Total HH (required whenever distributed quantity > 0)"
            >
              <label
                className={`text-xs font-black whitespace-nowrap ${
                  isMissingRequiredHh ? 'text-rose-700' : 'text-slate-700'
                }`}
              >
                Total HH{hasActiveLine ? ' *' : ''}:
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={block.total_hh}
                  placeholder={
                    hasActiveLine
                      ? 'Required'
                      : block.hh_calc_mode === 'manual_required'
                      ? 'Manual'
                      : 'Auto'
                  }
                  onWheel={(e) => e.currentTarget.blur()}
                  onKeyDown={preventArrowKeyStep}
                  onChange={(e) => onUpdateTotalHh(block.manifest_id, e.target.value)}
                  className={`w-20 text-right font-black text-sm focus:outline-none bg-transparent ${NO_SPINNER_CLS} ${
                    isMissingRequiredHh
                      ? 'text-rose-700 placeholder:text-rose-400'
                      : 'text-indigo-700 placeholder:text-slate-400 placeholder:font-semibold'
                  }`}
                />
                {block.hh_calc_mode !== 'manual_required' && block.total_hh_manually_edited && (
                  <button
                    type="button"
                    onClick={() => onResetTotalHh(block.manifest_id)}
                    className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-0.5 cursor-pointer"
                    title="Restore automatic HH calculation"
                  >
                    <RotateCcw size={10} />
                    <span>Auto</span>
                  </button>
                )}
              </div>
            </div>

            {isMissingRequiredHh && (
              <span className="text-[10px] font-black text-rose-600">
                ⚠ Enter Manifest Total HH before submit
              </span>
            )}
            {!isMissingRequiredHh && block.total_hh_manually_edited && (
              <span className="text-[10px] font-bold text-indigo-700">Manual override active</span>
            )}
          </div>
        </div>

        {/* Body: 1-Screen Zero-Scroll Mobile Cards + Desktop Compact Table */}
        <div className="p-3 sm:p-3.5 space-y-2.5">
          {block.products.length === 0 ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                No warehouse products assigned to this manifest yet. Add a product row below.
              </span>
              <button
                type="button"
                onClick={() => onAddManualProductLine(block.manifest_id)}
                className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white cursor-pointer"
              >
                + Add Product Row
              </button>
            </div>
          ) : (
            <>
              {/* MOBILE 1-SCREEN CARDS (ZERO HORIZONTAL SCROLL) */}
              <div className="md:hidden space-y-2.5">
                {block.products.map((pl) => {
                  const { whId, available, isOpenStock } = getAvailableStockFor(
                    block.distribution_point_id,
                    block.stream_type,
                    pl.product_id
                  );
                  const isOver = !isOpenStock && Boolean(whId) && pl.quantity > available;

                  return (
                    <div
                      key={pl.key}
                      className={`rounded-xl border p-2.5 space-y-2 shadow-2xs ${
                        isOver
                          ? 'bg-rose-50/90 border-rose-300'
                          : 'bg-white/95 border-slate-200/90'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                          Warehouse Product
                        </span>
                        <span
                          className={`text-[10.5px] font-mono font-black px-2 py-0.5 rounded-full border ${
                            isOpenStock
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : isOver
                              ? 'bg-rose-100 text-rose-700 border-rose-300'
                              : whId && pl.product_id
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          Stock:{' '}
                          {isOpenStock ? '∞' : whId && pl.product_id ? available : '-'}
                        </span>
                      </div>

                      <select
                        value={pl.product_id}
                        onChange={(e) =>
                          onUpdateProductLine(block.manifest_id, pl.key, {
                            product_id: e.target.value,
                          })
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="">-- Select Product --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} {p.code ? `[${p.code}]` : ''}
                          </option>
                        ))}
                      </select>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[9.5px] font-black uppercase text-slate-500 mb-1">
                            Distributed Qty
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={pl.quantity === 0 ? '' : pl.quantity}
                            placeholder="0"
                            onWheel={(e) => e.currentTarget.blur()}
                            onKeyDown={preventArrowKeyStep}
                            onChange={(e) => onProductQtyChange(block.manifest_id, pl, e.target.value)}
                            className={`w-full px-3 py-2 text-right font-black text-sm rounded-xl border outline-none focus:border-indigo-500 ${NO_SPINNER_CLS} ${
                              isOver
                                ? 'border-rose-400 bg-rose-50 text-rose-800'
                                : 'border-slate-300 bg-slate-50/70 focus:bg-white text-slate-900'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="block text-[9.5px] font-black uppercase text-indigo-600 mb-1">
                            Item HH
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={pl.item_hh === 0 ? '' : pl.item_hh}
                            placeholder="0"
                            onWheel={(e) => e.currentTarget.blur()}
                            onKeyDown={preventArrowKeyStep}
                            onChange={(e) => onProductHhChange(block.manifest_id, pl, e.target.value)}
                            className={`w-full px-3 py-2 text-right font-black text-sm rounded-xl border outline-none focus:border-indigo-500 ${NO_SPINNER_CLS} ${
                              pl.hh_manually_edited
                                ? 'border-indigo-400 bg-indigo-50 text-indigo-900'
                                : 'border-slate-300 bg-slate-50/70 focus:bg-white text-indigo-700'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* DESKTOP COMPACT TABLE */}
              <div className="hidden md:block bg-white/95 rounded-xl border border-slate-200/80 px-3 py-2">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10.5px] font-black text-slate-500 uppercase">
                      <th className="py-1.5 pr-2">Warehouse Product</th>
                      <th className="py-1.5 px-2 text-right w-24">Avail. Stock</th>
                      <th className="py-1.5 px-2 text-right w-32">Distributed Qty</th>
                      <th className="py-1.5 pl-2 text-right w-32">Item HH</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {block.products.map((pl) => {
                      const { whId, available, isOpenStock } = getAvailableStockFor(
                        block.distribution_point_id,
                        block.stream_type,
                        pl.product_id
                      );
                      const isOver = !isOpenStock && Boolean(whId) && pl.quantity > available;

                      return (
                        <tr key={pl.key} className="hover:bg-slate-50/80">
                          <td className="py-2 pr-2">
                            <select
                              value={pl.product_id}
                              onChange={(e) =>
                                onUpdateProductLine(block.manifest_id, pl.key, {
                                  product_id: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold cursor-pointer"
                            >
                              <option value="">-- Select Product --</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} {p.code ? `[${p.code}]` : ''}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            {isOpenStock ? (
                              <span className="font-bold text-amber-600">∞</span>
                            ) : whId && pl.product_id ? (
                              <span
                                className={`font-bold ${
                                  isOver ? 'text-rose-600' : 'text-slate-700'
                                }`}
                              >
                                {available}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={pl.quantity === 0 ? '' : pl.quantity}
                              placeholder="0"
                              onWheel={(e) => e.currentTarget.blur()}
                              onKeyDown={preventArrowKeyStep}
                              onChange={(e) => onProductQtyChange(block.manifest_id, pl, e.target.value)}
                              className={`w-28 px-2.5 py-1.5 text-right font-bold rounded-lg border ${NO_SPINNER_CLS} ${
                                isOver
                                  ? 'border-rose-400 bg-rose-50 text-rose-800'
                                  : 'border-slate-300 bg-white text-slate-900'
                              }`}
                            />
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={pl.item_hh === 0 ? '' : pl.item_hh}
                              placeholder="0"
                              onWheel={(e) => e.currentTarget.blur()}
                              onKeyDown={preventArrowKeyStep}
                              onChange={(e) => onProductHhChange(block.manifest_id, pl, e.target.value)}
                              className={`w-28 px-2.5 py-1.5 text-right font-bold rounded-lg border ${NO_SPINNER_CLS} ${
                                pl.hh_manually_edited
                                  ? 'border-indigo-400 bg-indigo-50/70 text-indigo-900'
                                  : 'border-slate-300 bg-white text-indigo-700'
                              }`}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pt-0.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => onAddManualProductLine(block.manifest_id)}
                  className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg bg-white/90 hover:bg-indigo-50 text-indigo-700 border border-indigo-200/80 transition cursor-pointer"
                >
                  + Add Manual Product Row
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}