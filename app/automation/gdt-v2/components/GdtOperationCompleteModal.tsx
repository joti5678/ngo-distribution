'use client';

import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';

export interface OperationStatBadge {
  label: string;
  value: string | number;
  tone?: 'emerald' | 'indigo' | 'amber' | 'rose' | 'cyan' | 'slate';
}

export interface GdtOperationCompletePayload {
  status: 'success' | 'warning' | 'error';
  title: string;
  subtitle: string;
  workerOrSource?: string;
  completedAt?: string;
  stats?: OperationStatBadge[];
  highlights?: string[];
  warnings?: string[];
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
}

interface GdtOperationCompleteModalProps {
  payload: GdtOperationCompletePayload | null;
  onClose: () => void;
  playSound?: boolean;
}

function playSoftCompletionChime(status: 'success' | 'warning' | 'error') {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes =
      status === 'error'
        ? [330, 260]
        : status === 'warning'
        ? [520, 440]
        : [587.33, 880];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.13;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore autoplay restriction silently
  }
}

const TONE_CLASSES: Record<NonNullable<OperationStatBadge['tone']>, string> = {
  emerald: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  indigo: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  amber: 'bg-amber-50 border-amber-200 text-amber-900',
  rose: 'bg-rose-50 border-rose-200 text-rose-900',
  cyan: 'bg-cyan-50 border-cyan-200 text-cyan-900',
  slate: 'bg-slate-50 border-slate-200 text-slate-800',
};

export default function GdtOperationCompleteModal({
  payload,
  onClose,
  playSound = true,
}: GdtOperationCompleteModalProps) {
  useEffect(() => {
    if (payload && playSound) {
      playSoftCompletionChime(payload.status);
    }
  }, [payload, playSound]);

  if (!payload) return null;

  const isError = payload.status === 'error';
  const isWarning = payload.status === 'warning';

  const borderGrad = isError
    ? 'from-rose-500 via-red-500 to-orange-500'
    : isWarning
    ? 'from-amber-400 via-orange-500 to-rose-400'
    : 'from-emerald-400 via-cyan-400 to-indigo-500';

  const headerGrad = isError
    ? 'from-rose-950 via-red-900 to-slate-950'
    : isWarning
    ? 'from-amber-950 via-orange-950 to-slate-950'
    : 'from-slate-950 via-emerald-950 to-indigo-950';

  const ringBg = isError
    ? 'bg-rose-100 ring-rose-50 text-rose-600'
    : isWarning
    ? 'bg-amber-100 ring-amber-50 text-amber-600'
    : 'bg-emerald-100 ring-emerald-50 text-emerald-600';

  const completedLabel =
    payload.completedAt ||
    new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Dhaka',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }) + ' (GMT+6)';

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2.5 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg rounded-2xl sm:rounded-3xl p-[2.5px] bg-gradient-to-br ${borderGrad} shadow-2xl animate-in zoom-in-95`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white rounded-[14px] sm:rounded-[21.5px] overflow-hidden flex flex-col max-h-[90vh]">
          {/* Header Strip */}
          <div
            className={`px-3.5 sm:px-5 py-3 bg-gradient-to-r ${headerGrad} text-white flex items-center justify-between gap-2 shrink-0`}
          >
            <div className="flex items-center gap-2 text-[11px] sm:text-xs font-black uppercase tracking-wider min-w-0">
              <Sparkles size={14} className="text-amber-300 shrink-0" />
              <span className="break-words leading-snug">
                {isError
                  ? 'Operation Finished With Errors'
                  : isWarning
                  ? 'Operation Completed With Warnings'
                  : 'All Tasks Completed'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 custom-scrollbar">
            <div className="flex flex-col items-center text-center">
              <div
                className={`w-14 h-14 sm:w-18 sm:h-18 rounded-full flex items-center justify-center ring-6 sm:ring-8 shadow-inner mb-2.5 sm:mb-3 ${ringBg}`}
              >
                {isError ? (
                  <XCircle size={34} strokeWidth={2.4} />
                ) : isWarning ? (
                  <AlertTriangle size={32} strokeWidth={2.4} />
                ) : (
                  <CheckCircle2 size={36} strokeWidth={2.5} />
                )}
              </div>

              <h3 className="text-base sm:text-lg font-black text-slate-950 tracking-tight break-words [overflow-wrap:anywhere] leading-snug">
                {payload.title}
              </h3>
              <p className="text-xs font-semibold text-slate-600 mt-1 max-w-md leading-relaxed break-words [overflow-wrap:anywhere]">
                {payload.subtitle}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[10px] sm:text-[10.5px] font-bold text-slate-500">
                {payload.workerOrSource && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 break-words [overflow-wrap:anywhere]">
                    {payload.workerOrSource}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600">
                  <Clock size={11} className="shrink-0" />
                  <span>{completedLabel}</span>
                </span>
              </div>
            </div>

            {/* KPI Stats Grid */}
            {payload.stats && payload.stats.length > 0 && (
              <div
                className={`grid gap-2 ${
                  payload.stats.length === 2
                    ? 'grid-cols-2'
                    : payload.stats.length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2 sm:grid-cols-4'
                }`}
              >
                {payload.stats.map((st, idx) => (
                  <div
                    key={idx}
                    className={`p-2 sm:p-2.5 rounded-xl border text-center min-w-0 ${
                      TONE_CLASSES[st.tone || 'slate']
                    }`}
                  >
                    <span className="block text-[9px] sm:text-[9.5px] font-black uppercase tracking-wider opacity-75 break-words">
                      {st.label}
                    </span>
                    <span className="text-sm sm:text-lg font-black tabular-nums mt-0.5 block">
                      {typeof st.value === 'number' ? st.value.toLocaleString() : st.value}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Highlights List */}
            {payload.highlights && payload.highlights.length > 0 && (
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1 text-xs">
                <p className="text-[10px] font-black uppercase text-emerald-900">
                  Completed Summary
                </p>
                <ul className="space-y-1 text-emerald-950 font-semibold">
                  {payload.highlights.slice(0, 8).map((h, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-emerald-600 font-black shrink-0">✓</span>
                      <span className="break-words [overflow-wrap:anywhere]">{h}</span>
                    </li>
                  ))}
                  {payload.highlights.length > 8 && (
                    <li className="text-[11px] text-emerald-700 font-bold">
                      +{payload.highlights.length - 8} more item(s) completed
                    </li>
                  )}
                </ul>
              </div>
            )}

            {/* Warnings List */}
            {payload.warnings && payload.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1 text-xs">
                <p className="text-[10px] font-black uppercase text-amber-900">
                  Attention Needed ({payload.warnings.length})
                </p>
                <ul className="space-y-1 text-amber-950 font-semibold">
                  {payload.warnings.slice(0, 6).map((w, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-amber-600 font-black shrink-0">!</span>
                      <span className="break-words [overflow-wrap:anywhere]">{w}</span>
                    </li>
                  ))}
                  {payload.warnings.length > 6 && (
                    <li className="text-[11px] text-amber-800 font-bold">
                      +{payload.warnings.length - 6} more warning(s)
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Footer Action Buttons */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
            {payload.primaryActionLabel && payload.onPrimaryAction && (
              <button
                type="button"
                onClick={() => {
                  const fn = payload.onPrimaryAction;
                  onClose();
                  fn?.();
                }}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm cursor-pointer"
              >
                {payload.primaryActionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`w-full sm:w-auto px-6 py-2.5 rounded-xl text-white text-xs font-black shadow-sm cursor-pointer ${
                isError
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : isWarning
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              OK, Got It
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}