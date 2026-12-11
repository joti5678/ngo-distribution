'use client';

import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
} from 'lucide-react';
import { StockTransactionItem } from './TransactionExportModal';

export function formatGmt6DateShort(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso).slice(0, 10);
  return dt.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

export function formatGmt6TimeShort(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getTxSubTypeBadge(tx: StockTransactionItem): string {
  switch (tx.sub_type) {
    case 'entry_partner':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    case 'entry_contingency':
      return 'bg-teal-100 text-teal-900 border-teal-300';
    case 'entry_bulk':
      return 'bg-green-100 text-green-900 border-green-300';
    case 'entry_return':
      return 'bg-lime-100 text-lime-900 border-lime-300';
    case 'entry_direct':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'transfer_in_camp':
      return 'bg-cyan-100 text-cyan-900 border-cyan-300';
    case 'transfer_out_camp':
      return 'bg-indigo-100 text-indigo-900 border-indigo-300';
    case 'transfer_out_partner':
      return 'bg-violet-100 text-violet-900 border-violet-300';
    case 'transfer_out_contingency':
      return 'bg-purple-100 text-purple-900 border-purple-300';
    case 'distribution':
      return 'bg-amber-100 text-amber-950 border-amber-300';
    case 'damage_gap':
      return 'bg-rose-100 text-rose-900 border-rose-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
}

// =========================================================================
// REUSABLE INTERACTIVE PAGINATION BAR
// =========================================================================
export function PaginationBar({
  totalItems,
  perPage,
  currentPage,
  visiblePageLimit,
  onGoToPage,
  onLoadMorePages,
}: {
  totalItems: number;
  perPage: number;
  currentPage: number;
  visiblePageLimit: number;
  onGoToPage: (p: number) => void;
  onLoadMorePages: () => void;
}) {
  if (totalItems <= perPage) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * perPage;
  const shownPageCount = Math.min(totalPages, visiblePageLimit);
  const remainingHiddenPages = Math.max(0, totalPages - shownPageCount);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
      <span className="text-[11px] font-bold text-slate-600">
        Showing <strong>{startIdx + 1}</strong>–
        <strong>{Math.min(startIdx + perPage, totalItems)}</strong> of{' '}
        <strong>{totalItems.toLocaleString()}</strong> transactions (Page {safePage} of {totalPages})
      </span>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onGoToPage(safePage - 1)}
          className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-indigo-50 text-slate-700 font-extrabold disabled:opacity-35 transition cursor-pointer"
        >
          <ChevronLeft size={13} />
          <span>Prev</span>
        </button>

        {Array.from({ length: shownPageCount }, (_, i) => i + 1).map((pageNum) => (
          <button
            key={pageNum}
            type="button"
            onClick={() => onGoToPage(pageNum)}
            className={`min-w-[30px] h-7 px-2 rounded-lg font-black text-[11px] border transition cursor-pointer ${
              safePage === pageNum
                ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white border-indigo-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
            }`}
          >
            {pageNum}
          </button>
        ))}

        {remainingHiddenPages > 0 && (
          <button
            type="button"
            onClick={onLoadMorePages}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white font-black text-[11px] shadow-xs transition cursor-pointer"
          >
            <Plus size={11} />
            <span>
              +{Math.min(5, remainingHiddenPages)} Pages ({remainingHiddenPages} left)
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onGoToPage(safePage + 1)}
          className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-indigo-50 text-slate-700 font-extrabold disabled:opacity-35 transition cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// 1. TAB 1 ZERO-SCROLL 1-SCREEN MULTI-LINE TRANSACTION TABLE + MOBILE CARDS
// =========================================================================
export function TransactionTableView({
  rows,
  startIdx,
  showDpCol = true,
  showProductCol = true,
  showManifestCols = true,
  manifestFirstLayout = false,
}: {
  rows: StockTransactionItem[];
  startIdx: number;
  showDpCol?: boolean;
  showProductCol?: boolean;
  showManifestCols?: boolean;
  manifestFirstLayout?: boolean;
}) {
  // Compute balanced column percentage widths (always 100% — zero horizontal scroll)
  const colW = (() => {
    if (manifestFirstLayout) {
      return {
        slDate: 'w-[9%]',
        mfTypeDp: 'w-[18%]',
        mfName: 'w-[17%]',
        product: 'w-[19%]',
        typeRoute: 'w-[17%]',
        qtyBal: 'w-[10%]',
        remarks: 'w-[10%]',
      };
    }
    if (showDpCol && showProductCol && showManifestCols) {
      // View 1: General History
      return {
        slDate: 'w-[9%]',
        dpWh: 'w-[17%]',
        product: 'w-[20%]',
        typeManifest: 'w-[20%]',
        routeRef: 'w-[14%]',
        qtyBal: 'w-[10%]',
        remarks: 'w-[10%]',
      };
    }
    if (!showDpCol && showProductCol && showManifestCols) {
      // View 2: DP-Wise
      return {
        slDate: 'w-[10%]',
        dpWh: 'w-[14%]',
        product: 'w-[21%]',
        typeManifest: 'w-[21%]',
        routeRef: 'w-[14%]',
        qtyBal: 'w-[10%]',
        remarks: 'w-[10%]',
      };
    }
    if (showDpCol && !showProductCol && showManifestCols) {
      // View 3: Product-Wise
      return {
        slDate: 'w-[10%]',
        dpWh: 'w-[22%]',
        product: 'w-[0%]',
        typeManifest: 'w-[25%]',
        routeRef: 'w-[19%]',
        qtyBal: 'w-[11%]',
        remarks: 'w-[13%]',
      };
    }
    // View 4: DP & Manifest-Wise
    return {
      slDate: 'w-[10%]',
      dpWh: 'w-[16%]',
      product: 'w-[24%]',
      typeManifest: 'w-[15%]',
      routeRef: 'w-[15%]',
      qtyBal: 'w-[10%]',
      remarks: 'w-[10%]',
    };
  })();

  return (
    <>
      {/* DESKTOP 1-SCREEN-FIT TABLE (ZERO HORIZONTAL SCROLL) */}
      <div className="hidden lg:block w-full">
        <table className="w-full table-fixed text-left border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider">
              <th className={`py-2.5 px-2 text-center border-r border-slate-800 ${colW.slDate}`}>
                SL &amp; Date
              </th>

              {manifestFirstLayout ? (
                <>
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 bg-violet-950/90 ${colW.mfTypeDp}`}>
                    Manifest Type &amp; DP
                  </th>
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 bg-indigo-950/90 ${colW.mfName}`}>
                    Manifest Name
                  </th>
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 ${colW.product}`}>
                    Product &amp; Code
                  </th>
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 ${colW.typeRoute}`}>
                    Type &amp; Route / Ref
                  </th>
                </>
              ) : (
                <>
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 ${colW.dpWh}`}>
                    {showDpCol ? 'DP & Warehouse' : 'Warehouse'}
                  </th>
                  {showProductCol && (
                    <th className={`py-2.5 px-2.5 border-r border-slate-800 ${colW.product}`}>
                      Product &amp; Code
                    </th>
                  )}
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 ${colW.typeManifest}`}>
                    {showManifestCols ? 'Type & Manifest' : 'Detailed Type'}
                  </th>
                  <th className={`py-2.5 px-2.5 border-r border-slate-800 ${colW.routeRef}`}>
                    From → To / Ref
                  </th>
                </>
              )}

              <th className={`py-2.5 px-2.5 text-right border-r border-slate-800 ${colW.qtyBal}`}>
                Qty &amp; Bal.
              </th>
              <th className={`py-2.5 px-2.5 ${colW.remarks}`}>Remarks / By</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200/80 bg-white text-[11px]">
            {rows.map((tx, idx) => {
              const isIn = tx.direction === 'IN';
              const absQty = Math.abs(Number(tx.quantity) || 0);
              return (
                <tr
                  key={tx.id}
                  className={`transition-colors ${
                    idx % 2 === 0
                      ? 'bg-white hover:bg-indigo-50/45'
                      : 'bg-slate-50/65 hover:bg-indigo-50/45'
                  }`}
                >
                  {/* SL & Stacked Date / Time */}
                  <td className="py-2.5 px-2 text-center align-top border-r border-slate-100">
                    <span className="inline-block px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-black text-[10px] leading-none">
                      #{startIdx + idx + 1}
                    </span>
                    <p className="font-extrabold text-slate-800 text-[10.5px] mt-1 leading-tight">
                      {formatGmt6DateShort(tx.created_at)}
                    </p>
                    <p className="text-[9.5px] font-semibold text-slate-400 leading-tight mt-0.5">
                      {formatGmt6TimeShort(tx.created_at)}
                    </p>
                  </td>

                  {manifestFirstLayout ? (
                    <>
                      {/* Manifest Type + DP + Warehouse */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100 bg-violet-50/20">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[9.5px] font-black mb-1 ${
                            tx.manifest_type === 'Warehouse Ops'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-violet-100 text-violet-900 border-violet-300'
                          }`}
                        >
                          {tx.manifest_type}
                        </span>
                        <p className="font-black text-indigo-950 text-[11px] leading-snug break-words">
                          {tx.dp_name}
                        </p>
                        <p className="text-[10px] font-semibold text-slate-500 leading-snug mt-0.5 break-words">
                          {tx.warehouse_name}
                          {tx.warehouse_code ? (
                            <span className="ml-1 font-mono font-bold text-slate-400">
                              [{tx.warehouse_code}]
                            </span>
                          ) : null}
                        </p>
                      </td>

                      {/* Full Manifest Name (Multi-line wrap, zero truncation) */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100 bg-indigo-50/15">
                        <p className="font-bold text-slate-800 text-[11px] leading-snug [overflow-wrap:anywhere]">
                          {tx.manifest_title}
                        </p>
                      </td>

                      {/* Product & Code */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100">
                        <div className="flex flex-wrap items-center gap-1 mb-1">
                          <span className="font-mono text-[9.5px] font-black text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded">
                            {tx.product_code || '-'}
                          </span>
                          {tx.product_type && (
                            <span className="text-[8.5px] font-black uppercase px-1.5 py-0.2 rounded bg-slate-800 text-white">
                              {tx.product_type}
                            </span>
                          )}
                        </div>
                        <p className="font-extrabold text-slate-900 text-[11.5px] leading-snug break-words">
                          {tx.product_name}
                        </p>
                      </td>

                      {/* Detailed Type + Route & Ref */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100 space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9.5px] font-black leading-tight ${getTxSubTypeBadge(
                            tx
                          )}`}
                        >
                          {isIn ? <ArrowDownLeft size={10} /> : <ArrowUpRight size={10} />}
                          <span className="break-words">{tx.display_type}</span>
                        </span>
                        <p className="text-[10px] text-slate-600 leading-snug break-words">
                          <span className="font-semibold text-slate-400">From:</span>{' '}
                          <span className="font-bold text-slate-700">{tx.from_location}</span>
                        </p>
                        <p className="text-[10px] text-slate-600 leading-snug break-words">
                          <span className="font-semibold text-slate-400">To:</span>{' '}
                          <span className="font-bold text-slate-800">{tx.to_location}</span>
                        </p>
                        {tx.reference_no && tx.reference_no !== '-' && (
                          <p className="text-[9.5px] font-mono font-bold text-indigo-700 break-all">
                            Ref: {tx.reference_no}
                          </p>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      {/* DP & Warehouse (Stacked cleanly) */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100">
                        {showDpCol && (
                          <p className="font-black text-indigo-900 text-[11px] leading-snug break-words mb-1 flex items-start gap-1">
                            <MapPin size={11} className="text-indigo-500 shrink-0 mt-0.5" />
                            <span>{tx.dp_name}</span>
                          </p>
                        )}
                        <p className="font-bold text-slate-700 text-[10.5px] leading-snug break-words">
                          {tx.warehouse_name}
                        </p>
                        {tx.warehouse_code && (
                          <span className="inline-block mt-0.5 text-[9.5px] font-mono font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded">
                            WH: {tx.warehouse_code}
                          </span>
                        )}
                      </td>

                      {/* Product & Code */}
                      {showProductCol && (
                        <td className="py-2.5 px-2.5 align-top border-r border-slate-100">
                          <div className="flex flex-wrap items-center gap-1 mb-1">
                            <span className="font-mono text-[9.5px] font-black text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded">
                              {tx.product_code || '-'}
                            </span>
                            {tx.product_type && (
                              <span
                                className={`text-[8.5px] font-black uppercase px-1.5 py-0.2 rounded ${
                                  String(tx.product_type).toUpperCase().includes('LPG')
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {tx.product_type}
                              </span>
                            )}
                          </div>
                          <p className="font-extrabold text-slate-900 text-[11.5px] leading-snug break-words">
                            {tx.product_name}
                          </p>
                        </td>
                      )}

                      {/* Detailed Type & Manifest */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100 space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9.5px] font-black leading-tight ${getTxSubTypeBadge(
                            tx
                          )}`}
                        >
                          {isIn ? <ArrowDownLeft size={10} /> : <ArrowUpRight size={10} />}
                          <span className="break-words">{tx.display_type}</span>
                        </span>

                        {showManifestCols && (
                          <div className="pt-0.5">
                            {tx.manifest_id ? (
                              <>
                                <span className="inline-block text-[9px] font-black px-1.5 py-0.2 rounded bg-violet-50 text-violet-800 border border-violet-200 mb-0.5">
                                  {tx.manifest_type}
                                </span>
                                <p className="text-[10.5px] font-bold text-slate-800 leading-snug [overflow-wrap:anywhere]">
                                  {tx.manifest_title}
                                </p>
                              </>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400 block">
                                {tx.manifest_type}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* From -> To / Ref */}
                      <td className="py-2.5 px-2.5 align-top border-r border-slate-100 space-y-0.5">
                        <p className="text-[10px] leading-snug break-words">
                          <span className="font-bold text-slate-400">From:</span>{' '}
                          <span className="font-semibold text-slate-700">{tx.from_location}</span>
                        </p>
                        <p className="text-[10px] leading-snug break-words">
                          <span className="font-bold text-slate-400">To:</span>{' '}
                          <span className="font-bold text-slate-900">{tx.to_location}</span>
                        </p>
                        {tx.reference_no && tx.reference_no !== '-' && (
                          <p className="text-[9.5px] font-mono font-bold text-indigo-700 break-all pt-0.5">
                            Ref: {tx.reference_no}
                          </p>
                        )}
                      </td>
                    </>
                  )}

                  {/* Qty (Unsigned Number Colored Green/Red + IN/OUT Pill) & Running Balance */}
                  <td className="py-2.5 px-2.5 text-right align-top border-r border-slate-100 tabular-nums">
                    <div className="flex items-center justify-end gap-1">
                      <span
                        className={`text-[8.5px] font-black px-1 py-0.2 rounded uppercase ${
                          isIn
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {tx.direction}
                      </span>
                      <span
                        className={`font-black text-sm leading-none ${
                          isIn ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {absQty.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[10px] font-black text-indigo-800 mt-1.5 bg-indigo-50/70 border border-indigo-100 rounded px-1.5 py-0.5 inline-block">
                      Bal: {tx.running_balance.toLocaleString()}
                    </p>
                  </td>

                  {/* Remarks & Operator */}
                  <td className="py-2.5 px-2.5 align-top">
                    <p className="text-[10px] text-slate-600 leading-snug [overflow-wrap:anywhere]">
                      {tx.remarks}
                    </p>
                    <p className="text-[9.5px] font-bold text-slate-400 mt-1">by {tx.operator}</p>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* TABLET & MOBILE RESPONSIVE CARD LIST */}
      <div className="lg:hidden divide-y divide-slate-200 bg-white">
        {rows.map((tx, idx) => {
          const isIn = tx.direction === 'IN';
          const absQty = Math.abs(Number(tx.quantity) || 0);
          return (
            <div key={tx.id} className="p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded">
                      #{startIdx + idx + 1}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border text-[10px] font-black ${getTxSubTypeBadge(
                        tx
                      )}`}
                    >
                      {isIn ? <ArrowDownLeft size={10} /> : <ArrowUpRight size={10} />}
                      {tx.display_type}
                    </span>
                    {tx.product_code && (
                      <span className="text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                        {tx.product_code}
                      </span>
                    )}
                  </div>
                  <p className="font-black text-slate-900 text-sm leading-snug">
                    {tx.product_name}
                  </p>
                  <p className="text-[11px] font-extrabold text-indigo-700 flex items-center gap-1">
                    <MapPin size={11} className="shrink-0" /> <span>{tx.dp_name}</span>
                  </p>
                  {tx.manifest_id && (
                    <p className="text-[11px] font-bold text-violet-800 break-words">
                      <span className="px-1.5 py-0.2 rounded bg-violet-100 text-[9.5px] mr-1">
                        {tx.manifest_type}
                      </span>
                      {tx.manifest_title}
                    </p>
                  )}
                  <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                    <Building2 size={11} className="shrink-0" /> <span>{tx.warehouse_name}</span>
                  </p>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <div className="flex items-center justify-end gap-1">
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase ${
                        isIn ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {tx.direction}
                    </span>
                    <span
                      className={`font-black text-xl leading-none ${
                        isIn ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {absQty.toLocaleString()}
                    </span>
                  </div>
                  <span className="block text-[10px] font-black text-indigo-700 mt-1">
                    Bal: {tx.running_balance.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-500">
                <span className="font-semibold">{formatGmt6DateTime(tx.created_at)}</span>
                <span className="font-mono font-bold text-slate-700">Ref: {tx.reference_no}</span>
              </div>
              <p className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100 break-words">
                <strong>{tx.from_location}</strong> → <strong>{tx.to_location}</strong>
                {tx.remarks !== '-' ? ` — ${tx.remarks}` : ''}{' '}
                <span className="text-slate-400">({tx.operator})</span>
              </p>
            </div>
          );
        })}
      </div>
    </>
  );
}

// =========================================================================
// 2. TAB 2 COMPACT MINI SUMMARY LEDGER (FOR CURRENT STOCK "+" EXPANSION)
//    Small text, compact rows, 100% width — NEVER overflows parent table!
// =========================================================================
export function CompactStockMiniLedger({
  rows,
  startIdx,
}: {
  rows: StockTransactionItem[];
  startIdx: number;
}) {
  return (
    <div className="bg-white rounded-xl border border-indigo-200/80 shadow-2xs overflow-hidden w-full">
      <table className="w-full table-fixed text-left border-collapse text-[11px]">
        <thead className="bg-slate-800 text-white text-[9.5px] font-black uppercase tracking-wider">
          <tr>
            <th className="py-2 px-2 text-center w-[5%]">#</th>
            <th className="py-2 px-2 w-[15%]">Date &amp; Time</th>
            <th className="py-2 px-2 w-[19%]">Type</th>
            <th className="py-2 px-2 w-[23%]">Party / Manifest / Ref</th>
            <th className="py-2 px-2 text-right w-[10%]">Qty</th>
            <th className="py-2 px-2 text-right w-[10%]">Balance</th>
            <th className="py-2 px-2 w-[18%]">Remarks / By</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((tx, idx) => {
            const isIn = tx.direction === 'IN';
            const absQty = Math.abs(Number(tx.quantity) || 0);
            return (
              <tr
                key={tx.id}
                className={
                  idx % 2 === 0
                    ? 'bg-white hover:bg-indigo-50/40'
                    : 'bg-slate-50/60 hover:bg-indigo-50/40'
                }
              >
                <td className="py-1.5 px-2 text-center font-bold text-slate-400 align-middle">
                  {startIdx + idx + 1}
                </td>
                <td className="py-1.5 px-2 align-middle">
                  <span className="font-bold text-slate-800 block leading-tight">
                    {formatGmt6DateShort(tx.created_at)}
                  </span>
                  <span className="text-[9.5px] text-slate-400 font-semibold leading-tight">
                    {formatGmt6TimeShort(tx.created_at)}
                  </span>
                </td>
                <td className="py-1.5 px-2 align-middle">
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-extrabold leading-tight ${getTxSubTypeBadge(
                      tx
                    )}`}
                  >
                    {isIn ? <ArrowDownLeft size={9} /> : <ArrowUpRight size={9} />}
                    <span className="truncate">{tx.display_type}</span>
                  </span>
                </td>
                <td className="py-1.5 px-2 align-middle">
                  <p className="font-bold text-slate-800 truncate leading-tight" title={tx.counterpart}>
                    {tx.manifest_id ? tx.manifest_title : tx.counterpart}
                  </p>
                  <p className="text-[9.5px] font-mono text-slate-500 truncate leading-tight">
                    {tx.reference_no !== '-' ? tx.reference_no : tx.from_location}
                  </p>
                </td>
                <td className="py-1.5 px-2 text-right align-middle tabular-nums whitespace-nowrap">
                  <span
                    className={`text-[8.5px] font-black mr-1 px-1 py-0.2 rounded uppercase ${
                      isIn ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {tx.direction}
                  </span>
                  <span
                    className={`font-black text-xs ${
                      isIn ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {absQty.toLocaleString()}
                  </span>
                </td>
                <td className="py-1.5 px-2 text-right font-black text-indigo-800 align-middle tabular-nums whitespace-nowrap">
                  {tx.running_balance.toLocaleString()}
                </td>
                <td className="py-1.5 px-2 align-middle">
                  <p className="text-[10px] text-slate-600 truncate leading-tight" title={tx.remarks}>
                    {tx.remarks}
                  </p>
                  <p className="text-[9px] font-bold text-slate-400 leading-tight">
                    by {tx.operator}
                  </p>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}