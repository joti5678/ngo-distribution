'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Palette,
  Send,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  MANIFEST_COLOR_PATTERNS,
  ManifestPatternKey,
  ManifestThemeSettings,
  resolveManifestCardStyle,
} from '@/lib/manifestThemes';

/** Shared CSS keyframes for both /distribution/report and /automation/dp-daily-report */
export function ReportAnimationsStyle() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
          @keyframes spinConicRing {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
          @keyframes spinConicCentered {
            0% { transform: translate(-50%, -50%) rotate(0deg); }
            100% { transform: translate(-50%, -50%) rotate(360deg); }
          }
          @keyframes hueShiftGlow {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
          }
          @keyframes mfBgDrift {
            0% { background-position: 0% 0%; }
            50% { background-position: 100% 100%; }
            100% { background-position: 0% 0%; }
          }
          @keyframes submitGlossSweep {
            0% { transform: translateX(-160%) skewX(-24deg); }
            45%, 100% { transform: translateX(320%) skewX(-24deg); }
          }
          .animate-conic-ring {
            background: conic-gradient(from 0deg, #fde047, #34d399, #38bdf8, #a78bfa, #f472b6, #fde047);
            animation: spinConicRing 2.6s linear infinite;
          }
          .animate-submit-laser {
            position: absolute;
            top: 50%;
            left: 50%;
            width: 145%;
            aspect-ratio: 1 / 1;
            background: conic-gradient(
              from 0deg,
              rgba(56, 189, 248, 0.18) 0deg 35deg,
              #fde047 75deg,
              #34d399 110deg,
              #38bdf8 145deg,
              rgba(139, 92, 246, 0.18) 180deg 215deg,
              #a78bfa 255deg,
              #f472b6 290deg,
              #22d3ee 325deg,
              rgba(56, 189, 248, 0.18) 360deg
            );
            animation: spinConicCentered 2.5s linear infinite;
          }
          .animate-submit-gloss {
            animation: submitGlossSweep 3.4s ease-in-out infinite;
          }
          .animate-gradient-pill {
            background: linear-gradient(90deg, #f59e0b, #10b981, #0ea5e9, #8b5cf6, #ec4899, #f59e0b);
            background-size: 300% 300%;
            animation: hueShiftGlow 3.6s ease infinite;
          }
          .mf-flow-fast {
            background-size: 280% 280%;
            animation: hueShiftGlow 2.8s linear infinite;
          }
          .mf-flow-smooth {
            background-size: 260% 260%;
            animation: hueShiftGlow 4.2s ease infinite;
          }
          .mf-bg-drift {
            background-size: 220% 220%;
            animation: mfBgDrift 6.5s ease-in-out infinite;
          }
        `,
      }}
    />
  );
}

/** High-Visibility Red Gradient Alert Banner (Used identically on BOTH pages) */
export function DuplicateReportAlertBanner({
  existingCount,
  formattedDate,
  dpLabel,
  onLoadExisting,
}: {
  existingCount: number;
  formattedDate: string;
  dpLabel?: string;
  onLoadExisting: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-red-700 via-rose-600 to-red-700 text-white p-4 sm:p-5 shadow-xl border-2 border-red-400">
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="relative flex items-center justify-center w-11 h-11 rounded-full bg-white/15 border border-white/30 shrink-0 mt-0.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-300 opacity-30" />
            <span className="text-xl relative">⚠️</span>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-yellow-300 text-red-950 shadow-xs">
                Report Already Submitted
              </span>
              <span className="text-xs font-extrabold text-rose-100">
                {existingCount} existing report{existingCount > 1 ? 's' : ''} found
              </span>
            </div>
            <p className="text-xs sm:text-sm font-bold leading-relaxed text-white">
              A report is already submitted for{' '}
              <span className="px-1.5 py-0.5 rounded bg-white text-red-800 font-black">
                {formattedDate}
              </span>
              {dpLabel ? (
                <>
                  {' '}
                  at{' '}
                  <span className="underline decoration-yellow-300 decoration-2 underline-offset-2 font-black text-yellow-100">
                    {dpLabel}
                  </span>
                </>
              ) : null}
              . Click <strong className="text-yellow-200">Load to Edit / Add Items</strong> to
              update the existing transaction, or proceed with double confirmation for an urgent
              separate report.
            </p>
          </div>
        </div>

        <div className="shrink-0 flex justify-start lg:justify-end">
          <button
            type="button"
            onClick={onLoadExisting}
            className="relative inline-flex items-center justify-center p-[3px] rounded-full overflow-hidden group shadow-2xl hover:scale-[1.03] active:scale-[0.98] transition-all cursor-pointer"
          >
            <span className="animate-conic-ring absolute inset-[-120%] opacity-95 group-hover:opacity-100" />
            <span className="relative inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-slate-950 group-hover:bg-slate-900 text-white font-black text-xs sm:text-sm tracking-wide transition-colors">
              <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-300 opacity-75" />
                <span className="animate-gradient-pill relative inline-flex rounded-full h-3.5 w-3.5 border border-white/70" />
              </span>
              <span className="whitespace-nowrap">Load to Edit / Add Items</span>
              <span className="transition-transform duration-200 group-hover:translate-x-1 text-yellow-300 font-black">
                →
              </span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** High-Visibility Edit Mode Banner (Used identically on BOTH pages) */
export function LoadedEditModeBanner({
  txnShortId,
  dpLabel,
  formattedDate,
  onCancel,
}: {
  txnShortId: string;
  dpLabel: string;
  formattedDate: string;
  onCancel: () => void;
}) {
  return (
    <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white rounded-2xl px-4 sm:px-5 py-3.5 shadow-lg border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-xl shrink-0">
          ✏️
        </div>
        <div className="text-xs sm:text-sm leading-snug">
          <p className="font-black tracking-wide uppercase text-[10.5px] text-amber-100">
            Full Manifest Edit Mode Active
          </p>
          <p className="font-bold mt-0.5">
            Updating{' '}
            <span className="px-2 py-0.5 rounded bg-white text-amber-950 font-mono font-black mx-0.5">
              DIST-{txnShortId}
            </span>{' '}
            ({dpLabel} • {formattedDate}). Any new items added will save into this same transaction.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2 rounded-xl bg-white text-amber-950 font-extrabold text-xs hover:bg-amber-50 shadow-md shrink-0 transition-transform active:scale-95 cursor-pointer"
      >
        ✕ Cancel Edit Mode
      </button>
    </div>
  );
}

/**
 * Eye-Catching Laser-Sweep Pill "Review & Submit Report" Button
 * Same interactive rotating border energy as "Load to Edit / Add Items",
 * styled with a distinct deep midnight-indigo / royal-cyan dark interior.
 */
export function AnimatedSubmitReportButton({
  disabled,
  checkingDuplicate,
  isEditingLoaded,
  onClick,
}: {
  disabled: boolean;
  checkingDuplicate: boolean;
  isEditingLoaded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="relative w-full inline-flex items-center justify-center p-[3px] rounded-full overflow-hidden group shadow-[0_8px_24px_-6px_rgba(79,70,229,0.55)] hover:shadow-[0_12px_28px_-6px_rgba(14,165,233,0.7)] hover:scale-[1.02] active:scale-[0.985] transition-all disabled:opacity-45 disabled:shadow-none disabled:hover:scale-100 cursor-pointer bg-indigo-950"
    >
      {/* Rotating dual-beam laser conic ring */}
      {!disabled && <span aria-hidden className="animate-submit-laser opacity-100" />}

      {/* Distinct Deep Royal-Indigo -> Midnight-Teal Dark Surface */}
      <span className="relative overflow-hidden w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-full bg-gradient-to-r from-[#172554] via-[#1e1b4b] to-[#134e4a] group-hover:from-[#1e3a8a] group-hover:via-[#312e81] group-hover:to-[#115e59] text-white font-black text-xs sm:text-[13.5px] tracking-wide transition-colors">
        {!disabled && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent animate-submit-gloss"
          />
        )}

        <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
          {!disabled && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-75" />
          )}
          <span className="animate-gradient-pill relative inline-flex rounded-full h-3.5 w-3.5 border border-white/80" />
        </span>

        <Send size={14} className="text-cyan-300 shrink-0" />

        <span className="whitespace-nowrap">
          {checkingDuplicate
            ? 'Checking Reports...'
            : isEditingLoaded
            ? 'Review & Update Report'
            : 'Review & Submit Report'}
        </span>

        <span className="transition-transform duration-200 group-hover:translate-x-1 text-amber-300 font-black">
          →
        </span>
      </span>
    </button>
  );
}

/** Global Manifest Card Theme Settings Modal (Rendered ONLY on /automation/dp-daily-report, affects BOTH pages) */
export function ManifestThemeSettingsModal({
  open,
  settings,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  settings: ManifestThemeSettings;
  saving: boolean;
  onClose: () => void;
  onSave: (next: ManifestThemeSettings) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ManifestThemeSettings>(settings);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  if (!open) return null;

  const previewCard0 = resolveManifestCardStyle(draft, 0, {
    isLpg: true,
    isMissingRequiredHh: false,
    restoredFromDraft: false,
    isPortalSynced: false,
  });
  const previewCard1 = resolveManifestCardStyle(draft, 1, {
    isLpg: false,
    isMissingRequiredHh: false,
    restoredFromDraft: false,
    isPortalSynced: false,
  });

  const activeModeLabel = !draft.colorfulEnabled
    ? 'Classic White (Clean)'
    : draft.animationEnabled
    ? 'Animated Gradient'
    : 'Static Gradient (No Animation)';

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-fuchsia-500/25 border border-fuchsia-400/50 text-amber-300 flex items-center justify-center shrink-0">
              <Palette size={20} />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-black truncate">Manifest Card Appearance Settings</h3>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                Saved globally in DB — applies to both Automation &amp; Daily Distribution Report
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 custom-scrollbar text-xs">
          {/* 3 Quick Display Modes */}
          <div className="space-y-2">
            <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-500">
              1. Display Style Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    colorfulEnabled: true,
                    animationEnabled: true,
                  }))
                }
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  draft.colorfulEnabled && draft.animationEnabled
                    ? 'bg-indigo-50 border-indigo-600 shadow-sm'
                    : 'bg-slate-50 border-slate-200 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900">Animated Gradient</span>
                  <Sparkles size={14} className="text-indigo-600" />
                </div>
                <p className="text-[10.5px] text-slate-500 font-semibold mt-1">
                  Colorful flowing gradient border &amp; soft moving glow
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    colorfulEnabled: true,
                    animationEnabled: false,
                  }))
                }
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  draft.colorfulEnabled && !draft.animationEnabled
                    ? 'bg-emerald-50 border-emerald-600 shadow-sm'
                    : 'bg-slate-50 border-slate-200 hover:border-emerald-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900">Static Gradient</span>
                  <Wand2 size={14} className="text-emerald-600" />
                </div>
                <p className="text-[10.5px] text-slate-500 font-semibold mt-1">
                  Colorful gradient cards with animation turned OFF
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    colorfulEnabled: false,
                    animationEnabled: false,
                  }))
                }
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  !draft.colorfulEnabled
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-black ${
                      !draft.colorfulEnabled ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    Classic White
                  </span>
                  <span className="w-3.5 h-3.5 rounded-full bg-white border-2 border-slate-400" />
                </div>
                <p
                  className={`text-[10.5px] font-semibold mt-1 ${
                    !draft.colorfulEnabled ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  Original clean white cards (color &amp; animation OFF)
                </p>
              </button>
            </div>
          </div>

          {/* 7 Color Patterns Selector */}
          <div
            className={`space-y-2.5 ${
              !draft.colorfulEnabled ? 'opacity-45 pointer-events-none' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10.5px] font-black uppercase tracking-wider text-slate-500">
                2. Color Pattern (7 Types or Auto-Rotate)
              </label>
              <span className="text-[10.5px] font-bold text-indigo-700">
                {draft.patternMode === 'auto_cycle'
                  ? 'Auto-assigns different pattern per manifest'
                  : 'Single pattern for all manifests'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, patternMode: 'auto_cycle' }))}
                className={`p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 transition cursor-pointer ${
                  draft.patternMode === 'auto_cycle'
                    ? 'bg-indigo-50 border-indigo-600 shadow-2xs'
                    : 'bg-white border-slate-200 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 via-fuchsia-500 to-cyan-400 mf-flow-fast shrink-0 shadow-xs" />
                  <div className="text-left min-w-0">
                    <p className="font-black text-slate-900 truncate">Auto-Rotate All 7 Colors</p>
                    <p className="text-[10px] text-slate-500 font-semibold truncate">
                      Each manifest card gets its own unique gradient
                    </p>
                  </div>
                </div>
                {draft.patternMode === 'auto_cycle' && (
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </button>

              {MANIFEST_COLOR_PATTERNS.map((pat) => {
                const selected = draft.patternMode === pat.key;
                return (
                  <button
                    key={pat.key}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        patternMode: pat.key as ManifestPatternKey,
                      }))
                    }
                    className={`p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 transition cursor-pointer ${
                      selected
                        ? 'bg-indigo-50 border-indigo-600 shadow-2xs'
                        : 'bg-white border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg bg-gradient-to-br ${pat.swatchGradient} ${
                          draft.animationEnabled ? pat.animClass : ''
                        } shrink-0 shadow-xs`}
                      />
                      <span className="font-extrabold text-slate-900 truncate">{pat.name}</span>
                    </div>
                    {selected && (
                      <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Preview */}
          <div className="space-y-2">
            <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-500">
              3. Live Preview ({activeModeLabel})
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-100 border border-slate-200">
              {[
                { label: '#1 LPG Manifest Preview', stream: 'LPG', style: previewCard0 },
                { label: '#2 NFI Manifest Preview', stream: 'NFI', style: previewCard1 },
              ].map((item) => (
                <div key={item.label} className={item.style.outerClass}>
                  <div className={item.style.innerClass}>
                    <div className={`px-3 py-2 border-b ${item.style.headerClass}`}>
                      <span
                        className={`inline-block text-[9px] font-black px-2 py-0.5 rounded-full text-white ${
                          item.stream === 'LPG' ? 'bg-indigo-600' : 'bg-emerald-600'
                        }`}
                      >
                        {item.stream}
                      </span>
                      <p className="font-black text-slate-900 text-xs mt-1 truncate">
                        {item.label}
                      </p>
                    </div>
                    <div className="p-2.5">
                      <div className="h-7 rounded-lg bg-white/95 border border-slate-200 px-2.5 flex items-center justify-between text-[10.5px] font-bold text-slate-600">
                        <span>Sample Product</span>
                        <span className="text-indigo-700 font-black">55</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-500">
            Active: <strong className="text-slate-900">{activeModeLabel}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave(draft)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{saving ? 'Saving...' : 'Save for Both Pages'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}