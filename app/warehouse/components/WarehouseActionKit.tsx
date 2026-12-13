'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  Copy,
  Edit3,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Truck,
  Warehouse,
} from 'lucide-react';

export type WarehouseLaserVariant = 'emerald' | 'teal' | 'indigo' | 'crimson' | 'amber';

export interface WarehouseSuccessItem {
  id: string;
  name: string;
  code?: string | null;
  qty: number;
  unit: string;
  productType?: string | null;
  finalStock?: number | null;
}

export interface WarehouseSuccessPayload {
  mode: 'entry' | 'transfer' | 'damage';
  title: string;
  subtitle?: string;
  dateStr: string;
  txnCode?: string | null;
  referenceNo?: string | null;
  fromLabel: string;
  fromCaption?: string;
  toLabel: string;
  toCaption?: string;
  totalQty: number;
  qtySign?: '+' | '-' | '';
  items: WarehouseSuccessItem[];
}

export interface WarehouseMutationChangeItem {
  itemName: string;
  itemCode?: string | null;
  unit: string;
  oldQty: number;
  newQty: number;
  stockDeltaSign: '+' | '-' | '';
  stockDeltaVal: number;
  finalStock?: number | null;
  secondaryFinalStock?: number | null;
  secondaryLabel?: string;
}

export interface WarehouseMutationPayload {
  action: 'edit' | 'cancel';
  module: 'entry' | 'transfer' | 'damage';
  title: string;
  subtitle: string;
  txnCode: string;
  warehouseName: string;
  secondaryWarehouseName?: string | null;
  dateStr: string;
  changes: WarehouseMutationChangeItem[];
  remarksBefore?: string | null;
  remarksAfter?: string | null;
}

/** Shared CSS Animations for Entry, Transfer & Gap/Damage Pages */
export function WarehouseAnimationsStyle() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
          @keyframes whSpinCentered {
            0% { transform: translate(-50%, -50%) rotate(0deg); }
            100% { transform: translate(-50%, -50%) rotate(360deg); }
          }
          @keyframes whHueFlow {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
          }
          @keyframes whGlossSweep {
            0% { transform: translateX(-160%) skewX(-24deg); }
            45%, 100% { transform: translateX(320%) skewX(-24deg); }
          }
          @keyframes whAddMorphPop {
            0% { transform: scale(0.7) rotate(-25deg); }
            55% { transform: scale(1.22) rotate(10deg); }
            100% { transform: scale(1) rotate(0deg); }
          }
          @keyframes whAddedRingBurst {
            0% { transform: scale(0.8); opacity: 0.95; }
            100% { transform: scale(1.9); opacity: 0; }
          }
          @keyframes whBagCardIn {
            0% { opacity: 0; transform: translateX(-14px) scale(0.97); }
            100% { opacity: 1; transform: translateX(0) scale(1); }
          }
          @keyframes whTrashSwipeOut {
            0% { opacity: 1; transform: translateX(0) scale(1); max-height: 140px; }
            35% { opacity: 0.85; transform: translateX(18px) scale(0.98); }
            100% { opacity: 0; transform: translateX(115%) scale(0.86); max-height: 0px; margin-top: 0px; margin-bottom: 0px; padding-top: 0px; padding-bottom: 0px; }
          }
          @keyframes whBoxDropIn {
            0% { opacity: 0; transform: translateY(-34px) scale(0.65) rotate(-14deg); }
            55% { opacity: 1; transform: translateY(4px) scale(1.06) rotate(4deg); }
            100% { opacity: 0; transform: translateY(22px) scale(0.75) rotate(0deg); }
          }
          @keyframes whTruckGlide {
            0% { transform: translateX(-56px); opacity: 0.2; }
            25% { opacity: 1; }
            75% { opacity: 1; }
            100% { transform: translateX(56px); opacity: 0.2; }
          }
          @keyframes whDamagePulse {
            0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.55); }
            50% { transform: scale(1.08); box-shadow: 0 0 0 14px rgba(244, 63, 94, 0); }
          }
          @keyframes whRollbackSpin {
            0% { transform: rotate(0deg) scale(0.92); }
            50% { transform: rotate(-180deg) scale(1.08); }
            100% { transform: rotate(-360deg) scale(0.92); }
          }
          @keyframes whCheckPop {
            0% { transform: scale(0.35) rotate(-15deg); opacity: 0; }
            65% { transform: scale(1.12) rotate(4deg); opacity: 1; }
            100% { transform: scale(1) rotate(0deg); opacity: 1; }
          }
          @keyframes whProgressFill {
            0% { width: 8%; }
            100% { width: 100%; }
          }

          .wh-flow-border {
            background-size: 280% 280%;
            animation: whHueFlow 3.4s ease infinite;
          }
          .wh-flow-fast {
            background-size: 300% 300%;
            animation: whHueFlow 2.2s linear infinite;
          }
          .wh-laser-ring {
            position: absolute;
            top: 50%;
            left: 50%;
            width: 148%;
            aspect-ratio: 1 / 1;
            animation: whSpinCentered 2.35s linear infinite;
          }
          .wh-laser-emerald {
            background: conic-gradient(
              from 0deg,
              rgba(16, 185, 129, 0.15) 0deg 35deg,
              #fde047 75deg,
              #34d399 115deg,
              #22d3ee 150deg,
              rgba(6, 182, 212, 0.15) 180deg 215deg,
              #a3e635 255deg,
              #2dd4bf 295deg,
              #38bdf8 330deg,
              rgba(16, 185, 129, 0.15) 360deg
            );
          }
          .wh-laser-teal {
            background: conic-gradient(
              from 0deg,
              rgba(20, 184, 166, 0.15) 0deg 35deg,
              #22d3ee 75deg,
              #34d399 115deg,
              #f472b6 150deg,
              rgba(99, 102, 241, 0.15) 180deg 215deg,
              #fbbf24 255deg,
              #38bdf8 295deg,
              #a78bfa 330deg,
              rgba(20, 184, 166, 0.15) 360deg
            );
          }
          .wh-laser-indigo {
            background: conic-gradient(
              from 0deg,
              rgba(99, 102, 241, 0.18) 0deg 35deg,
              #38bdf8 75deg,
              #a78bfa 115deg,
              #f472b6 150deg,
              rgba(56, 189, 248, 0.18) 180deg 215deg,
              #fde047 255deg,
              #34d399 295deg,
              #818cf8 330deg,
              rgba(99, 102, 241, 0.18) 360deg
            );
          }
          .wh-laser-crimson {
            background: conic-gradient(
              from 0deg,
              rgba(244, 63, 94, 0.18) 0deg 35deg,
              #fbbf24 75deg,
              #fb7185 115deg,
              #f97316 150deg,
              rgba(249, 115, 22, 0.18) 180deg 215deg,
              #fde047 255deg,
              #f43f5e 295deg,
              #ec4899 330deg,
              rgba(244, 63, 94, 0.18) 360deg
            );
          }
          .wh-laser-amber {
            background: conic-gradient(
              from 0deg,
              rgba(245, 158, 11, 0.18) 0deg 35deg,
              #fde047 75deg,
              #fb923c 115deg,
              #34d399 150deg,
              rgba(251, 146, 60, 0.18) 180deg 215deg,
              #f472b6 255deg,
              #fbbf24 295deg,
              #38bdf8 330deg,
              rgba(245, 158, 11, 0.18) 360deg
            );
          }
          .wh-gloss-bar { animation: whGlossSweep 3.2s ease-in-out infinite; }
          .wh-dot-pill {
            background: linear-gradient(90deg, #fde047, #34d399, #38bdf8, #a78bfa, #f472b6, #fde047);
            background-size: 300% 300%;
            animation: whHueFlow 3.2s ease infinite;
          }
          .wh-add-pop { animation: whAddMorphPop 0.42s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
          .wh-add-burst { animation: whAddedRingBurst 0.55s ease-out forwards; }
          .wh-bag-in { animation: whBagCardIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
          .wh-trash-swipe {
            overflow: hidden;
            animation: whTrashSwipeOut 0.24s cubic-bezier(0.4, 0, 0.2, 1) forwards;
          }
          .wh-box-drop-1 { animation: whBoxDropIn 0.95s ease-in-out infinite; }
          .wh-box-drop-2 { animation: whBoxDropIn 0.95s ease-in-out 0.26s infinite; }
          .wh-box-drop-3 { animation: whBoxDropIn 0.95s ease-in-out 0.52s infinite; }
          .wh-truck-glide { animation: whTruckGlide 1.15s ease-in-out infinite; }
          .wh-damage-pulse { animation: whDamagePulse 1s ease-in-out infinite; }
          .wh-rollback-spin { animation: whRollbackSpin 1.1s ease-in-out infinite; }
          .wh-check-pop { animation: whCheckPop 0.45s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
          .wh-progress-bar { animation: whProgressFill 1.05s ease-out forwards; }
        `,
      }}
    />
  );
}

/** Interactive Laser-Sweep Animated Pill Button */
export function WarehouseLaserButton({
  type = 'button',
  form,
  variant = 'emerald',
  disabled = false,
  loading = false,
  loadingText = 'Saving Atomically...',
  label,
  icon,
  onClick,
  className = '',
}: {
  type?: 'button' | 'submit';
  form?: string;
  variant?: WarehouseLaserVariant;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  label: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const styles: Record<
    WarehouseLaserVariant,
    {
      ring: string;
      bg: string;
      shadow: string;
      ping: string;
      arrow: string;
      outerFallback: string;
    }
  > = {
    emerald: {
      ring: 'wh-laser-emerald',
      bg: 'from-[#042f2e] via-[#064e3b] to-[#0f172a] group-hover:from-[#065f46] group-hover:via-[#047857] group-hover:to-[#134e4a]',
      shadow:
        'shadow-[0_10px_26px_-6px_rgba(16,185,129,0.55)] hover:shadow-[0_14px_30px_-6px_rgba(20,184,166,0.75)]',
      ping: 'bg-emerald-300',
      arrow: 'text-amber-300',
      outerFallback: 'bg-emerald-950',
    },
    teal: {
      ring: 'wh-laser-teal',
      bg: 'from-[#082f49] via-[#115e59] to-[#1e1b4b] group-hover:from-[#0c4a6e] group-hover:via-[#0f766e] group-hover:to-[#312e81]',
      shadow:
        'shadow-[0_10px_26px_-6px_rgba(6,182,212,0.55)] hover:shadow-[0_14px_30px_-6px_rgba(16,185,129,0.75)]',
      ping: 'bg-cyan-300',
      arrow: 'text-yellow-300',
      outerFallback: 'bg-cyan-950',
    },
    indigo: {
      ring: 'wh-laser-indigo',
      bg: 'from-[#172554] via-[#1e1b4b] to-[#0f172a] group-hover:from-[#1e3a8a] group-hover:via-[#312e81] group-hover:to-[#1e293b]',
      shadow:
        'shadow-[0_10px_26px_-6px_rgba(79,70,229,0.55)] hover:shadow-[0_14px_30px_-6px_rgba(56,189,248,0.7)]',
      ping: 'bg-sky-300',
      arrow: 'text-amber-300',
      outerFallback: 'bg-indigo-950',
    },
    crimson: {
      ring: 'wh-laser-crimson',
      bg: 'from-[#4c0519] via-[#7f1d1d] to-[#1f1224] group-hover:from-[#881337] group-hover:via-[#991b1b] group-hover:to-[#3b0764]',
      shadow:
        'shadow-[0_10px_26px_-6px_rgba(225,29,72,0.55)] hover:shadow-[0_14px_30px_-6px_rgba(249,115,22,0.7)]',
      ping: 'bg-amber-300',
      arrow: 'text-yellow-300',
      outerFallback: 'bg-rose-950',
    },
    amber: {
      ring: 'wh-laser-amber',
      bg: 'from-[#451a03] via-[#78350f] to-[#1e1b4b] group-hover:from-[#78350f] group-hover:via-[#92400e] group-hover:to-[#312e81]',
      shadow:
        'shadow-[0_10px_26px_-6px_rgba(245,158,11,0.5)] hover:shadow-[0_14px_30px_-6px_rgba(245,158,11,0.7)]',
      ping: 'bg-yellow-300',
      arrow: 'text-cyan-300',
      outerFallback: 'bg-amber-950',
    },
  };

  const st = styles[variant];
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      form={form}
      onClick={onClick}
      disabled={isDisabled}
      className={`relative w-full inline-flex items-center justify-center p-[3px] rounded-full overflow-hidden group transition-all hover:scale-[1.015] active:scale-[0.985] disabled:opacity-45 disabled:shadow-none disabled:hover:scale-100 cursor-pointer ${st.outerFallback} ${st.shadow} ${className}`}
    >
      {!isDisabled && <span aria-hidden className={`wh-laser-ring ${st.ring}`} />}

      <span
        className={`relative overflow-hidden w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-full bg-gradient-to-r ${st.bg} text-white font-black text-xs sm:text-sm tracking-wide transition-colors`}
      >
        {!isDisabled && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent wh-gloss-bar"
          />
        )}

        <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
          {!isDisabled && (
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${st.ping}`}
            />
          )}
          <span className="wh-dot-pill relative inline-flex rounded-full h-3.5 w-3.5 border border-white/80" />
        </span>

        {loading ? (
          <Loader2 size={15} className="animate-spin text-cyan-300 shrink-0" />
        ) : icon ? (
          <span className="shrink-0">{icon}</span>
        ) : null}

        <span className="whitespace-nowrap">{loading ? loadingText : label}</span>

        {!loading && (
          <span
            className={`transition-transform duration-200 group-hover:translate-x-1 font-black ${st.arrow}`}
          >
            →
          </span>
        )}
      </span>
    </button>
  );
}

const SUCCESS_ROW_TINTS = [
  'bg-emerald-50/85 border-l-emerald-500',
  'bg-sky-50/85 border-l-sky-500',
  'bg-violet-50/85 border-l-violet-500',
  'bg-amber-50/85 border-l-amber-500',
  'bg-cyan-50/85 border-l-cyan-500',
  'bg-pink-50/85 border-l-pink-500',
];

/** Interactive Graphical Success Modal for Create (Entry / Transfer / Damage) */
export function WarehouseSuccessModal({
  payload,
  onClose,
}: {
  payload: WarehouseSuccessPayload | null;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<'animating' | 'done'>('animating');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!payload) return;
    setStage('animating');
    setCopiedCode(false);
    const timer = setTimeout(() => {
      setStage('done');
    }, 1100);
    return () => clearTimeout(timer);
  }, [payload]);

  if (!payload) return null;

  const isDamage = payload.mode === 'damage';
  const isTransfer = payload.mode === 'transfer';

  const heroGradient = isDamage
    ? 'from-rose-950 via-red-950 to-slate-950'
    : isTransfer
    ? 'from-indigo-950 via-blue-950 to-slate-950'
    : 'from-emerald-950 via-teal-950 to-slate-950';

  const qtyBadgeCls = isDamage
    ? 'bg-rose-100 text-rose-800 border-rose-300'
    : isTransfer
    ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
    : 'bg-emerald-100 text-emerald-800 border-emerald-300';

  const handleCopyTxn = async () => {
    if (!payload.txnCode) return;
    try {
      await navigator.clipboard.writeText(payload.txnCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => stage === 'done' && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-3xl p-[2px] bg-gradient-to-br from-emerald-400 via-cyan-400 to-indigo-500 wh-flow-border shadow-2xl animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white rounded-[22px] overflow-hidden flex flex-col max-h-[90vh]">
          {stage === 'animating' ? (
            <div
              className={`px-6 py-10 bg-gradient-to-br ${heroGradient} text-white flex flex-col items-center text-center space-y-5`}
            >
              <div className="relative w-48 h-32 flex items-center justify-center">
                {payload.mode === 'entry' && (
                  <>
                    <span className="absolute top-0 left-10 text-amber-300 wh-box-drop-1">
                      <Package size={24} />
                    </span>
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 text-cyan-300 wh-box-drop-2">
                      <Boxes size={26} />
                    </span>
                    <span className="absolute top-0 right-10 text-emerald-300 wh-box-drop-3">
                      <Package size={22} />
                    </span>
                    <div className="mt-10 relative">
                      <span className="absolute -inset-3 rounded-2xl bg-emerald-400/25 blur-md animate-pulse" />
                      <div className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 border-2 border-emerald-300/70 flex items-center justify-center shadow-xl">
                        <Warehouse size={38} className="text-white" />
                      </div>
                    </div>
                  </>
                )}

                {payload.mode === 'transfer' && (
                  <div className="w-full flex items-center justify-between px-2 relative">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-500/30 border border-indigo-300/50 flex items-center justify-center shrink-0">
                      <Warehouse size={24} className="text-indigo-200" />
                    </div>
                    <div className="flex-1 mx-2 border-b-2 border-dashed border-cyan-400/60 relative h-10 flex items-center justify-center overflow-hidden">
                      <span className="text-amber-300 wh-truck-glide">
                        <Truck size={28} />
                      </span>
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/30 border border-emerald-300/50 flex items-center justify-center shrink-0">
                      <Warehouse size={24} className="text-emerald-200" />
                    </div>
                  </div>
                )}

                {payload.mode === 'damage' && (
                  <div className="relative flex items-center justify-center">
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-rose-600 to-orange-600 border-2 border-rose-300/80 flex items-center justify-center wh-damage-pulse shadow-xl">
                      <ShieldAlert size={38} className="text-white" />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-base font-black tracking-wide">
                  {payload.mode === 'entry'
                    ? 'Adding Stock to Warehouse...'
                    : payload.mode === 'transfer'
                    ? 'Transferring Stock Across Warehouses...'
                    : 'Recording Loss & Updating Warehouse Stock...'}
                </p>
                <p className="text-xs text-slate-300 font-semibold">
                  {payload.fromLabel} → {payload.toLabel}
                </p>
              </div>

              <div className="w-56 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full rounded-full wh-progress-bar ${
                    isDamage
                      ? 'bg-gradient-to-r from-rose-400 via-amber-300 to-orange-400'
                      : isTransfer
                      ? 'bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-400'
                      : 'bg-gradient-to-r from-emerald-400 via-cyan-300 to-amber-300'
                  }`}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <div
                  className={`pt-6 pb-5 px-5 bg-gradient-to-br ${heroGradient} text-white flex flex-col items-center text-center relative overflow-hidden`}
                >
                  <div className="relative mb-3 wh-check-pop">
                    <span className="absolute -inset-2 rounded-full bg-emerald-400/25 blur-md animate-pulse" />
                    <div className="relative w-16 h-16 rounded-full p-[3px] bg-gradient-to-r from-emerald-300 via-cyan-300 to-amber-300 wh-flow-fast shadow-xl">
                      <div className="w-full h-full rounded-full bg-emerald-600 text-white flex items-center justify-center">
                        <Check size={34} strokeWidth={3.5} />
                      </div>
                    </div>
                  </div>

                  <h3 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-1.5">
                    <Sparkles size={16} className="text-amber-300" />
                    <span>{payload.title}</span>
                  </h3>
                  {payload.subtitle && (
                    <p className="text-xs text-slate-200 font-semibold mt-1 max-w-md">
                      {payload.subtitle}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                    <span className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-amber-200">
                      📅 {payload.dateStr}
                    </span>
                    {payload.txnCode && (
                      <button
                        type="button"
                        onClick={handleCopyTxn}
                        className="inline-flex items-center gap-1 text-[10.5px] font-mono font-black px-2.5 py-0.5 rounded-full bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-300/40 text-cyan-200 cursor-pointer"
                      >
                        <span>{payload.txnCode}</span>
                        <Copy size={10} />
                        {copiedCode && <span className="text-emerald-300 ml-0.5">Copied!</span>}
                      </button>
                    )}
                    {payload.referenceNo && (
                      <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-slate-200">
                        Ref: {payload.referenceNo}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4 text-xs">
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-slate-50 via-indigo-50/50 to-emerald-50/60 border border-slate-200 grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                    <div className="sm:col-span-5 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                      <span className="block text-[9.5px] font-black uppercase text-slate-400">
                        {payload.fromCaption || 'From / Source'}
                      </span>
                      <p className="font-black text-slate-900 text-xs mt-0.5 break-words">
                        {payload.fromLabel}
                      </p>
                    </div>

                    <div className="sm:col-span-1 flex items-center justify-center">
                      <span className="w-7 h-7 rounded-full bg-gradient-to-r from-indigo-600 to-emerald-600 text-white flex items-center justify-center shadow-xs rotate-90 sm:rotate-0">
                        <ArrowRight size={14} strokeWidth={3} />
                      </span>
                    </div>

                    <div className="sm:col-span-5 bg-white p-2.5 rounded-xl border border-emerald-200 shadow-2xs">
                      <span className="block text-[9.5px] font-black uppercase text-emerald-600">
                        {payload.toCaption || 'To Warehouse'}
                      </span>
                      <p className="font-black text-emerald-950 text-xs mt-0.5 break-words">
                        {payload.toLabel}
                      </p>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                    <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-black uppercase tracking-wider flex items-center gap-1.5">
                        {isDamage ? (
                          <AlertTriangle size={13} className="text-rose-400" />
                        ) : (
                          <Boxes size={13} className="text-emerald-400" />
                        )}
                        <span>
                          {isDamage
                            ? `Deducted Items (${payload.items.length})`
                            : isTransfer
                            ? `Transferred Items (${payload.items.length})`
                            : `Added Stock Items (${payload.items.length})`}
                        </span>
                      </span>
                      <span
                        className={`text-[10.5px] font-black px-2.5 py-0.5 rounded-full border tabular-nums ${qtyBadgeCls}`}
                      >
                        Total: {payload.qtySign ?? ''}
                        {payload.totalQty.toLocaleString()} Units
                      </span>
                    </div>

                    <div className="divide-y divide-white">
                      {payload.items.map((item, idx) => (
                        <div
                          key={`${item.id}_${idx}`}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-l-4 ${
                            SUCCESS_ROW_TINTS[idx % SUCCESS_ROW_TINTS.length]
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9.5px] font-black text-slate-400">
                                #{idx + 1}
                              </span>
                              <p className="font-extrabold text-slate-900 text-xs truncate">
                                {item.name}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              {item.code && (
                                <span className="text-[10px] font-mono text-slate-500">
                                  Code: {item.code}
                                </span>
                              )}
                              {typeof item.finalStock === 'number' && (
                                <span className="text-[9.5px] font-black px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200 font-mono">
                                  Final Stock: {item.finalStock.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`font-black text-xs px-2.5 py-1 rounded-lg border shrink-0 tabular-nums ${qtyBadgeCls}`}
                          >
                            {payload.qtySign ?? ''}
                            {item.qty.toLocaleString()} {item.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 shrink-0">
                <WarehouseLaserButton
                  variant={isDamage ? 'crimson' : isTransfer ? 'indigo' : 'emerald'}
                  label="OK, Done"
                  onClick={onClose}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive Graphical Popup for EDIT & CANCEL / REVERT Operations
 * Shows a brief graphical animation followed by Before -> After diff cards & Final Stock Balance.
 */
export function WarehouseMutationSuccessModal({
  payload,
  onClose,
}: {
  payload: WarehouseMutationPayload | null;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<'animating' | 'done'>('animating');

  useEffect(() => {
    if (!payload) return;
    setStage('animating');
    const timer = setTimeout(() => setStage('done'), 920);
    return () => clearTimeout(timer);
  }, [payload]);

  if (!payload) return null;

  const isCancel = payload.action === 'cancel';
  const heroBg = isCancel
    ? 'from-rose-950 via-red-950 to-slate-950'
    : 'from-indigo-950 via-blue-950 to-slate-950';
  const outerBorder = isCancel
    ? 'from-rose-400 via-orange-400 to-amber-400'
    : 'from-indigo-400 via-cyan-400 to-emerald-400';

  return (
    <div
      className="fixed inset-0 z-[135] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => stage === 'done' && onClose()}
    >
      <div
        className={`w-full max-w-lg rounded-3xl p-[2px] bg-gradient-to-br ${outerBorder} wh-flow-border shadow-2xl animate-in zoom-in-95`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white rounded-[22px] overflow-hidden flex flex-col max-h-[90vh]">
          {stage === 'animating' ? (
            <div
              className={`px-6 py-10 bg-gradient-to-br ${heroBg} text-white flex flex-col items-center text-center space-y-5`}
            >
              <div className="relative flex items-center justify-center w-24 h-24">
                <span
                  className={`absolute inset-0 rounded-full blur-xl opacity-45 animate-pulse ${
                    isCancel ? 'bg-rose-500' : 'bg-cyan-400'
                  }`}
                />
                <div
                  className={`relative w-20 h-20 rounded-2xl border-2 flex items-center justify-center shadow-xl ${
                    isCancel
                      ? 'bg-gradient-to-br from-rose-600 to-orange-600 border-rose-300/70'
                      : 'bg-gradient-to-br from-indigo-600 to-cyan-600 border-cyan-300/70'
                  }`}
                >
                  {isCancel ? (
                    <RotateCcw size={36} className="text-white wh-rollback-spin" />
                  ) : (
                    <RefreshCw size={36} className="text-white animate-spin" />
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-base font-black tracking-wide">
                  {isCancel
                    ? 'Cancelling Record & Reversing Stock...'
                    : 'Updating Record & Recalculating Stock...'}
                </p>
                <p className="text-xs text-slate-300 font-mono font-bold">
                  {payload.txnCode} • {payload.warehouseName}
                </p>
              </div>

              <div className="w-52 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full rounded-full wh-progress-bar ${
                    isCancel
                      ? 'bg-gradient-to-r from-rose-400 via-orange-300 to-amber-300'
                      : 'bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-400'
                  }`}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <div
                  className={`pt-6 pb-5 px-5 bg-gradient-to-br ${heroBg} text-white flex flex-col items-center text-center`}
                >
                  <div className="relative mb-3 wh-check-pop">
                    <div
                      className={`relative w-16 h-16 rounded-full p-[3px] bg-gradient-to-r ${outerBorder} wh-flow-fast shadow-xl`}
                    >
                      <div
                        className={`w-full h-full rounded-full flex items-center justify-center text-white ${
                          isCancel ? 'bg-rose-600' : 'bg-indigo-600'
                        }`}
                      >
                        {isCancel ? (
                          <RotateCcw size={30} strokeWidth={2.75} />
                        ) : (
                          <Edit3 size={28} strokeWidth={2.75} />
                        )}
                      </div>
                    </div>
                  </div>

                  <h3 className="text-lg font-black tracking-tight flex items-center gap-1.5">
                    <Sparkles size={15} className="text-amber-300" />
                    <span>{payload.title}</span>
                  </h3>
                  <p className="text-xs text-slate-200 font-semibold mt-1 max-w-md">
                    {payload.subtitle}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                    <span className="text-[10.5px] font-mono font-black px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-cyan-200">
                      {payload.txnCode}
                    </span>
                    <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-amber-200">
                      📅 {payload.dateStr}
                    </span>
                  </div>
                </div>

                {/* Before -> After Change Summary Cards */}
                <div className="p-4 sm:p-5 space-y-3.5 text-xs">
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Warehouse size={15} className="text-indigo-600 shrink-0" />
                      <span className="font-black text-slate-900">{payload.warehouseName}</span>
                    </div>
                    {payload.secondaryWarehouseName && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700">
                        <ArrowRight size={12} />
                        <span>{payload.secondaryWarehouseName}</span>
                      </span>
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                    <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                      <span>Before → After Stock Adjustment</span>
                      <span className={isCancel ? 'text-rose-300' : 'text-cyan-300'}>
                        {isCancel ? 'CANCELLED & REVERTED' : 'UPDATED ATOMICALLY'}
                      </span>
                    </div>

                    <div className="divide-y divide-white">
                      {payload.changes.map((ch, idx) => (
                        <div
                          key={`${ch.itemName}_${idx}`}
                          className={`p-3.5 space-y-2 border-l-4 ${
                            SUCCESS_ROW_TINTS[idx % SUCCESS_ROW_TINTS.length]
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-black text-slate-900 text-xs truncate">
                                {ch.itemName}
                              </p>
                              {ch.itemCode && (
                                <p className="text-[10px] font-mono text-slate-500">
                                  Code: {ch.itemCode}
                                </p>
                              )}
                            </div>

                            {ch.stockDeltaVal > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 text-[10.5px] font-black px-2 py-0.5 rounded-full border shrink-0 tabular-nums ${
                                  ch.stockDeltaSign === '+'
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : 'bg-rose-100 text-rose-800 border-rose-300'
                                }`}
                              >
                                {ch.stockDeltaSign === '+' ? (
                                  <TrendingUp size={11} />
                                ) : (
                                  <TrendingDown size={11} />
                                )}
                                <span>
                                  Stock {ch.stockDeltaSign}
                                  {ch.stockDeltaVal.toLocaleString()}
                                </span>
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <div className="bg-white/90 p-2 rounded-xl border border-slate-200 text-center">
                              <span className="block text-[9px] font-black uppercase text-slate-400">
                                Previous Qty
                              </span>
                              <span className="font-mono font-black text-slate-700 text-xs">
                                {ch.oldQty.toLocaleString()} {ch.unit}
                              </span>
                            </div>

                            <div className="bg-white/90 p-2 rounded-xl border border-indigo-200 text-center">
                              <span className="block text-[9px] font-black uppercase text-indigo-500">
                                {isCancel ? 'New Status' : 'Updated Qty'}
                              </span>
                              <span
                                className={`font-mono font-black text-xs ${
                                  isCancel ? 'text-rose-600' : 'text-indigo-700'
                                }`}
                              >
                                {isCancel ? 'Cancelled' : `${ch.newQty.toLocaleString()} ${ch.unit}`}
                              </span>
                            </div>

                            <div className="bg-blue-50 p-2 rounded-xl border border-blue-200 text-center">
                              <span className="block text-[9px] font-black uppercase text-blue-600">
                                Final Stock
                              </span>
                              <span className="font-mono font-black text-blue-900 text-xs">
                                {typeof ch.finalStock === 'number'
                                  ? `${ch.finalStock.toLocaleString()} ${ch.unit}`
                                  : 'Synced'}
                              </span>
                            </div>
                          </div>

                          {typeof ch.secondaryFinalStock === 'number' && (
                            <div className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-[10.5px] font-bold text-indigo-900 flex items-center justify-between">
                              <span>{ch.secondaryLabel || 'Destination Final Stock'}:</span>
                              <span className="font-mono font-black">
                                {ch.secondaryFinalStock.toLocaleString()} {ch.unit}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {payload.remarksAfter && payload.remarksAfter !== payload.remarksBefore && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] space-y-1">
                      <span className="font-black text-amber-900 uppercase text-[9.5px] block">
                        Updated Remarks
                      </span>
                      <p className="font-semibold text-slate-800">{payload.remarksAfter}</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 shrink-0">
                <WarehouseLaserButton
                  variant={isCancel ? 'crimson' : 'indigo'}
                  label="OK, Done"
                  onClick={onClose}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}