'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface BuilderAvailableItem {
  id: string;
  product_id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
  /** Optional stock available (used in Transfer & Gap/Damage) */
  available_qty?: number;
}

export interface BuilderBagItem {
  product_id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
  qty: number | '';
  /** Optional max qty (used in Transfer & Gap/Damage) */
  max_qty?: number;
}

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

function preventArrowStep(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault();
}

// 7 Crisp Soft Gradient Themes for LEFT Available Items
const LEFT_7_GRADIENTS = [
  {
    border: 'from-emerald-400 via-teal-400 to-cyan-400',
    bg: 'from-emerald-50/90 via-white to-teal-50/80',
    btnBorder: 'from-emerald-500 via-teal-400 to-cyan-500',
  },
  {
    border: 'from-sky-400 via-blue-500 to-indigo-400',
    bg: 'from-sky-50/90 via-white to-indigo-50/80',
    btnBorder: 'from-sky-500 via-blue-500 to-indigo-500',
  },
  {
    border: 'from-amber-400 via-orange-400 to-rose-400',
    bg: 'from-amber-50/90 via-white to-orange-50/80',
    btnBorder: 'from-amber-500 via-orange-500 to-rose-500',
  },
  {
    border: 'from-violet-400 via-purple-500 to-fuchsia-400',
    bg: 'from-violet-50/90 via-white to-fuchsia-50/80',
    btnBorder: 'from-violet-500 via-purple-500 to-fuchsia-500',
  },
  {
    border: 'from-cyan-400 via-emerald-400 to-lime-400',
    bg: 'from-cyan-50/90 via-white to-lime-50/75',
    btnBorder: 'from-cyan-500 via-emerald-500 to-lime-500',
  },
  {
    border: 'from-rose-400 via-pink-500 to-amber-400',
    bg: 'from-rose-50/90 via-white to-pink-50/80',
    btnBorder: 'from-rose-500 via-pink-500 to-amber-500',
  },
  {
    border: 'from-indigo-400 via-cyan-400 to-violet-400',
    bg: 'from-indigo-50/90 via-white to-cyan-50/80',
    btnBorder: 'from-indigo-500 via-cyan-500 to-violet-500',
  },
];

// 7 Professional Rich-Pastel Gradient Cards with High-Contrast BLACK Text for RIGHT Added Bag
const RIGHT_SLATE_7_GRADIENTS = [
  {
    border: 'from-emerald-500 via-teal-500 to-cyan-500',
    bg: 'from-emerald-100/90 via-white to-teal-100/85',
    badgeBg: 'bg-emerald-700 text-white',
    codeText: 'text-emerald-900',
  },
  {
    border: 'from-sky-500 via-indigo-500 to-violet-500',
    bg: 'from-sky-100/90 via-white to-indigo-100/85',
    badgeBg: 'bg-indigo-700 text-white',
    codeText: 'text-indigo-900',
  },
  {
    border: 'from-amber-500 via-orange-500 to-rose-500',
    bg: 'from-amber-100/90 via-white to-orange-100/85',
    badgeBg: 'bg-amber-700 text-white',
    codeText: 'text-amber-900',
  },
  {
    border: 'from-fuchsia-500 via-purple-500 to-indigo-500',
    bg: 'from-fuchsia-100/85 via-white to-purple-100/85',
    badgeBg: 'bg-purple-700 text-white',
    codeText: 'text-purple-900',
  },
  {
    border: 'from-cyan-500 via-emerald-500 to-lime-500',
    bg: 'from-cyan-100/90 via-white to-emerald-100/80',
    badgeBg: 'bg-cyan-800 text-white',
    codeText: 'text-cyan-900',
  },
  {
    border: 'from-rose-500 via-pink-500 to-amber-500',
    bg: 'from-rose-100/90 via-white to-pink-100/85',
    badgeBg: 'bg-rose-700 text-white',
    codeText: 'text-rose-900',
  },
  {
    border: 'from-blue-500 via-cyan-500 to-emerald-500',
    bg: 'from-blue-100/90 via-white to-cyan-100/85',
    badgeBg: 'bg-blue-700 text-white',
    codeText: 'text-blue-900',
  },
];

interface WarehouseProductBuilderProps {
  mode: 'entry' | 'transfer' | 'damage';
  isLoading: boolean;
  leftTitle: string;
  leftSubtitle?: string;
  searchPlaceholder?: string;
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchDisabled?: boolean;
  availableItems: BuilderAvailableItem[];
  emptyAvailableMessage: string;
  enableDragDrop?: boolean;
  bagTitle: string;
  bagEmptyTitle: string;
  bagEmptyHint: string;
  qtyLabel: string;
  qtySign?: '+' | '-' | '';
  bagItems: BuilderBagItem[];
  onAddItem: (item: BuilderAvailableItem) => void;
  onUpdateQty: (productId: string, val: string) => void;
  onRemoveItem: (productId: string) => void;
  footerContent: React.ReactNode;
}

export default function WarehouseProductBuilder({
  mode,
  isLoading,
  leftTitle,
  leftSubtitle = 'Drag or click + to add',
  searchPlaceholder = 'Search by name, code or type...',
  searchValue,
  onSearchChange,
  searchDisabled = false,
  availableItems,
  emptyAvailableMessage,
  enableDragDrop = false,
  bagTitle,
  bagEmptyTitle,
  bagEmptyHint,
  qtyLabel,
  qtySign = '',
  bagItems,
  onAddItem,
  onUpdateQty,
  onRemoveItem,
  footerContent,
}: WarehouseProductBuilderProps) {
  const [justAddedIds, setJustAddedIds] = useState<Record<string, boolean>>({});
  const [highlightedBagId, setHighlightedBagId] = useState<string | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<BuilderBagItem | null>(null);
  const [swipingOutIds, setSwipingOutIds] = useState<Record<string, boolean>>({});
  const [isDragOverBag, setIsDragOverBag] = useState<boolean>(false);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => clearTimeout(t));
    };
  }, []);

  const triggerAddWithAnimation = (item: BuilderAvailableItem) => {
    const alreadyInBag = bagItems.some((b) => b.product_id === item.product_id);
    if (alreadyInBag) {
      setHighlightedBagId(item.product_id);
      const el = document.getElementById(`wh-bag-item-${item.product_id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const t = setTimeout(() => setHighlightedBagId(null), 900);
      timersRef.current.push(t);
      return;
    }

    onAddItem(item);
    setJustAddedIds((prev) => ({ ...prev, [item.product_id]: true }));
    const t = setTimeout(() => {
      setJustAddedIds((prev) => {
        const next = { ...prev };
        delete next[item.product_id];
        return next;
      });
    }, 680);
    timersRef.current.push(t);
  };

  const handleConfirmDeleteBagItem = () => {
    if (!pendingDeleteItem) return;
    const pid = pendingDeleteItem.product_id;
    setPendingDeleteItem(null);

    setSwipingOutIds((prev) => ({ ...prev, [pid]: true }));
    const t = setTimeout(() => {
      onRemoveItem(pid);
      setSwipingOutIds((prev) => {
        const next = { ...prev };
        delete next[pid];
        return next;
      });
    }, 235);
    timersRef.current.push(t);
  };

  const handleDragStart = (e: React.DragEvent, item: BuilderAvailableItem) => {
    if (!enableDragDrop) return;
    e.dataTransfer.setData('text/plain', JSON.stringify(item));
  };

  const handleDropOnBag = (e: React.DragEvent) => {
    if (!enableDragDrop) return;
    e.preventDefault();
    setIsDragOverBag(false);
    try {
      const parsed = JSON.parse(e.dataTransfer.getData('text/plain'));
      if (parsed?.product_id) {
        triggerAddWithAnimation(parsed as BuilderAvailableItem);
      }
    } catch {
      // ignore invalid drag data
    }
  };

  const bagTotalQty = bagItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const overMaxCount = bagItems.filter(
    (item) => typeof item.max_qty === 'number' && Number(item.qty || 0) > item.max_qty
  ).length;

  const bagHeaderGrad =
    mode === 'damage'
      ? 'from-slate-800 via-rose-900 to-slate-900 border-rose-300/60'
      : mode === 'transfer'
      ? 'from-slate-800 via-indigo-900 to-slate-900 border-indigo-300/60'
      : 'from-slate-800 via-emerald-900 to-slate-900 border-emerald-300/60';

  const bagSurfaceTone =
    mode === 'damage'
      ? 'from-slate-200/90 via-rose-50/75 to-slate-200/85'
      : mode === 'transfer'
      ? 'from-slate-200/90 via-indigo-50/80 to-slate-200/85'
      : 'from-slate-200/90 via-emerald-50/70 to-slate-200/85';

  const bagPillColor =
    mode === 'damage'
      ? 'bg-rose-500 text-white'
      : mode === 'transfer'
      ? 'bg-indigo-500 text-white'
      : 'bg-emerald-400 text-slate-950';

  const totalPillColor =
    mode === 'damage'
      ? 'bg-rose-500/20 text-rose-100 border-rose-300/40'
      : mode === 'transfer'
      ? 'bg-cyan-500/20 text-cyan-100 border-cyan-300/40'
      : 'bg-emerald-500/20 text-emerald-100 border-emerald-300/40';

  const qtyInputFocusBorder =
    mode === 'damage'
      ? 'focus:border-rose-600 focus:ring-rose-200'
      : mode === 'transfer'
      ? 'focus:border-indigo-600 focus:ring-indigo-200'
      : 'focus:border-emerald-600 focus:ring-emerald-200';

  return (
    <>
      <div className="rounded-3xl border border-slate-300/80 shadow-lg flex flex-col md:flex-row items-stretch overflow-hidden bg-white">
        {/* LEFT COLUMN: COMPACT 7-COLOR GRADIENT AVAILABLE PRODUCTS */}
        <div className="w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-300/80 bg-gradient-to-b from-white via-slate-50/70 to-slate-100/70">
          <div className="px-4 py-3 border-b border-slate-200 bg-white shrink-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-black text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles size={13} className="text-indigo-600" />
                <span>
                  {leftTitle} ({availableItems.length})
                </span>
              </h4>
              <span className="text-[10px] font-bold text-slate-400">{leftSubtitle}</span>
            </div>

            <div className="relative">
              <Search
                size={14}
                className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchValue}
                disabled={searchDisabled}
                onChange={(e) => onSearchChange(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-slate-50 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white disabled:opacity-50 transition-colors"
              />
              {searchValue && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 max-h-[460px] md:max-h-[600px] custom-scrollbar">
            {isLoading ? (
              <div className="p-12 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 size={24} className="animate-spin text-emerald-600" />
                <span className="text-xs font-bold">Loading product catalog...</span>
              </div>
            ) : availableItems.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl m-2">
                {emptyAvailableMessage}
              </div>
            ) : (
              availableItems.map((item, idx) => {
                const alreadyInBag = bagItems.some((b) => b.product_id === item.product_id);
                const isJustAdded = Boolean(justAddedIds[item.product_id]);
                const isLpg = String(item.product_type || '')
                  .toUpperCase()
                  .includes('LPG');
                const theme = LEFT_7_GRADIENTS[idx % LEFT_7_GRADIENTS.length];

                return (
                  <div
                    key={item.id}
                    draggable={enableDragDrop && !alreadyInBag}
                    onDragStart={(e) => handleDragStart(e, item)}
                    className={`rounded-xl p-[1.5px] bg-gradient-to-r ${theme.border} ${
                      alreadyInBag ? 'wh-flow-border shadow-sm' : 'shadow-2xs hover:shadow-sm'
                    } transition-all ${
                      enableDragDrop && !alreadyInBag
                        ? 'cursor-grab active:cursor-grabbing'
                        : ''
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[10.5px] bg-gradient-to-r ${theme.bg} transition-all`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 shadow-2xs ${
                            isLpg
                              ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white'
                              : 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white'
                          }`}
                        >
                          {item.product_type}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900 text-xs sm:text-[13px] truncate leading-tight">
                            {item.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-slate-600 font-mono leading-tight mt-0.5">
                            <span>
                              Code: <strong className="text-slate-800">{item.code || '-'}</strong>
                            </span>
                            <span>• {item.unit_type}</span>
                            {typeof item.available_qty === 'number' && (
                              <span className="font-black text-indigo-700 bg-white/85 px-1.5 rounded border border-indigo-200/80">
                                Stock: {item.available_qty.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => triggerAddWithAnimation(item)}
                        className="relative inline-flex items-center justify-center shrink-0 focus:outline-none cursor-pointer group"
                        title={
                          alreadyInBag
                            ? 'Added! Click to highlight in bag'
                            : 'Add product to bag'
                        }
                      >
                        {isJustAdded && (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-0 rounded-xl bg-emerald-400/70 wh-add-burst"
                          />
                        )}

                        {alreadyInBag ? (
                          <span
                            className={`inline-flex p-[2px] rounded-lg bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300 wh-flow-fast shadow-sm transition-transform hover:scale-105 active:scale-95 ${
                              isJustAdded ? 'wh-add-pop' : ''
                            }`}
                          >
                            <span className="h-7 px-2 rounded-[6px] bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-[10.5px] inline-flex items-center gap-1">
                              <Check size={13} strokeWidth={3.5} />
                              <span className="hidden sm:inline">
                                {isJustAdded ? 'Added!' : 'Added'}
                              </span>
                            </span>
                          </span>
                        ) : (
                          <span
                            className={`inline-flex p-[2px] rounded-lg bg-gradient-to-r ${theme.btnBorder} wh-flow-border shadow-xs group-hover:scale-105 group-active:scale-95 transition-transform`}
                          >
                            <span className="w-7 h-7 rounded-[6px] bg-slate-900 group-hover:bg-slate-800 text-white flex items-center justify-center transition-colors">
                              <Plus
                                size={15}
                                strokeWidth={3}
                                className="text-cyan-300 group-hover:rotate-90 transition-transform duration-200"
                              />
                            </span>
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: SLIGHTLY-DARK SLATE THEME, CRISP PROFESSIONAL FONT, BLACK TEXT, NO SCROLLBAR */}
        <div
          className={`w-full md:w-1/2 flex flex-col bg-gradient-to-b ${bagSurfaceTone} text-slate-950 antialiased transition-all ${
            isDragOverBag ? 'ring-2 ring-inset ring-emerald-500' : ''
          }`}
          onDragOver={(e) => {
            if (!enableDragDrop) return;
            e.preventDefault();
            if (!isDragOverBag) setIsDragOverBag(true);
          }}
          onDragLeave={() => setIsDragOverBag(false)}
          onDrop={handleDropOnBag}
        >
          {/* Contrast Dark-Slate Header */}
          <div
            className={`px-4 py-3 border-b bg-gradient-to-r ${bagHeaderGrad} text-white shrink-0 flex flex-wrap justify-between items-center gap-2`}
          >
            <h4 className="font-extrabold text-white text-xs uppercase tracking-widest flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center">
                <Package size={14} className="text-amber-300" />
              </span>
              <span>{bagTitle}</span>
            </h4>

            <div className="flex flex-wrap items-center gap-1.5">
              {overMaxCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full bg-rose-600 text-white border border-rose-300 shadow-sm animate-pulse">
                  <AlertTriangle size={11} />
                  <span>{overMaxCount} Over Max</span>
                </span>
              )}
              {bagTotalQty > 0 && (
                <span
                  className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border font-mono tabular-nums ${totalPillColor}`}
                >
                  Total: {qtySign}
                  {bagTotalQty.toLocaleString()}
                </span>
              )}
              <span
                className={`text-[10.5px] font-black px-2.5 py-0.5 rounded-full shadow-2xs ${bagPillColor}`}
              >
                {bagItems.length} Added
              </span>
            </div>
          </div>

          {/* Auto-Expanding Added Items Area (ZERO INTERNAL SCROLLBAR) */}
          <div className="flex-1 p-2.5 sm:p-3 space-y-2">
            {bagItems.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-slate-500 text-center p-6 border-2 border-dashed border-slate-400/60 rounded-2xl bg-white/60">
                <span className="w-14 h-14 rounded-2xl bg-slate-900/5 border border-slate-300 flex items-center justify-center text-3xl mb-3">
                  📦
                </span>
                <p className="text-xs font-extrabold text-slate-800">{bagEmptyTitle}</p>
                <p className="text-[11px] font-medium text-slate-500 mt-1">{bagEmptyHint}</p>
              </div>
            ) : (
              bagItems.map((item, idx) => {
                const cardTheme = RIGHT_SLATE_7_GRADIENTS[idx % RIGHT_SLATE_7_GRADIENTS.length];
                const isSwiping = Boolean(swipingOutIds[item.product_id]);
                const isHighlighted = highlightedBagId === item.product_id;
                const numericQty = Number(item.qty || 0);
                const isOverMax =
                  typeof item.max_qty === 'number' &&
                  item.qty !== '' &&
                  numericQty > item.max_qty;

                return (
                  <div
                    id={`wh-bag-item-${item.product_id}`}
                    key={item.product_id}
                    className={`rounded-xl p-[2px] bg-gradient-to-r transition-all ${
                      isOverMax
                        ? 'from-rose-600 via-red-500 to-orange-500 wh-flow-fast shadow-md shadow-rose-500/25'
                        : `${cardTheme.border} wh-flow-border shadow-sm`
                    } ${
                      isSwiping
                        ? 'wh-trash-swipe pointer-events-none'
                        : 'wh-bag-in'
                    } ${isHighlighted ? 'ring-2 ring-amber-500 scale-[1.01]' : ''}`}
                  >
                    <div
                      className={`px-3 py-2 rounded-[10px] bg-gradient-to-r transition-colors ${
                        isSwiping
                          ? '!from-rose-200 !via-red-100 !to-rose-200'
                          : isOverMax
                          ? 'from-rose-50 via-white to-red-50/90'
                          : cardTheme.bg
                      }`}
                    >
                      {/* Compact Row 1: #Index + Crisp Title + Code Pill + Delete */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 font-mono ${
                              isOverMax ? 'bg-rose-600 text-white' : cardTheme.badgeBg
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <p className="font-extrabold tracking-tight text-slate-950 text-[13px] truncate leading-snug">
                            {item.name}
                          </p>
                          <span
                            className={`hidden sm:inline-block text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded bg-white/85 border border-slate-300/80 shrink-0 ${
                              isOverMax ? 'text-rose-700 border-rose-300' : cardTheme.codeText
                            }`}
                          >
                            {item.code || '-'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setPendingDeleteItem(item)}
                          className="p-1.5 rounded-lg bg-rose-100/90 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300/80 transition-all hover:scale-105 active:scale-95 shrink-0 cursor-pointer"
                          title="Remove from bag"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      {/* Compact Row 2: Qty Label + High-Contrast White Input (NO AUTO-CLAMP) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-slate-900/10">
                        <div className="flex items-center gap-2">
                          <span className="text-[10.5px] font-bold text-slate-700 uppercase tracking-wider">
                            {qtyLabel}
                          </span>
                          <span
                            className={`sm:hidden text-[10px] font-mono font-semibold ${cardTheme.codeText}`}
                          >
                            ({item.code || '-'})
                          </span>
                          {typeof item.max_qty === 'number' && (
                            <span
                              className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                isOverMax
                                  ? 'bg-rose-600 text-white ring-2 ring-rose-300'
                                  : 'bg-slate-900 text-amber-300'
                              }`}
                            >
                              MAX: {item.max_qty.toLocaleString()}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={item.qty}
                            onChange={(e) => onUpdateQty(item.product_id, e.target.value)}
                            onWheel={(e) => e.currentTarget.blur()}
                            onKeyDown={preventArrowStep}
                            placeholder="0"
                            className={`w-24 text-right px-2.5 py-1 rounded-lg text-sm font-extrabold font-mono tabular-nums outline-none transition-all shadow-2xs ${NO_SPINNER_CLS} ${
                              isOverMax
                                ? 'bg-rose-50 border-2 border-rose-600 text-rose-700 ring-2 ring-rose-300 focus:border-rose-700'
                                : `bg-white border-2 border-slate-300 text-slate-950 placeholder:text-slate-400 focus:ring-2 ${qtyInputFocusBorder}`
                            }`}
                          />
                          <span className="text-[10.5px] font-bold text-slate-700 uppercase tracking-wide min-w-[38px]">
                            {item.unit_type}
                          </span>
                        </div>
                      </div>

                      {/* Interactive Red Inline Error Alert when Entered Qty Exceeds Max Stock */}
                      {isOverMax && typeof item.max_qty === 'number' && (
                        <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[10.5px] font-extrabold flex items-center justify-between gap-2 shadow-sm animate-in fade-in">
                          <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle size={13} className="text-amber-300 shrink-0" />
                            <span>
                              Cannot exceed max stock! Available:{' '}
                              <strong className="underline">
                                {item.max_qty.toLocaleString()} {item.unit_type}
                              </strong>
                            </span>
                          </span>
                          <span className="font-mono text-[10px] bg-white/20 px-1.5 py-0.5 rounded shrink-0">
                            Entered: {numericQty.toLocaleString()}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Slightly-Dark Slate Footer Slot */}
          <div className="p-3.5 sm:p-4 border-t border-slate-300/90 bg-slate-200/85 shrink-0 mt-auto">
            {footerContent}
          </div>
        </div>
      </div>

      {/* 1-STEP INTERACTIVE SPORTY DELETE CONFIRMATION POPUP */}
      {pendingDeleteItem && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => setPendingDeleteItem(null)}
        >
          <div
            className="w-full max-w-xs rounded-3xl p-[2px] bg-gradient-to-r from-rose-500 via-orange-400 to-pink-500 wh-flow-fast shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-950 text-white rounded-[22px] p-5 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle size={24} />
              </div>

              <div className="space-y-1">
                <h4 className="text-sm font-black tracking-wide">Are you sure?</h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Remove{' '}
                  <strong className="text-amber-300">{pendingDeleteItem.name}</strong> from the
                  bag?
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingDeleteItem(null)}
                  className="py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteBagItem}
                  className="py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white font-black text-xs shadow-lg inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Yes, Remove</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}