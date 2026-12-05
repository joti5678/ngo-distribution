'use client';

import React, { useEffect, useMemo, useState } from 'react';

interface PortalItem {
  id: string;
  site_name: string;
  site_code: string;
}

interface DpItem {
  id: string;
  name: string;
  code: string | null;
}

interface ProductItem {
  id: string;
  name: string;
  code: string | null;
}

interface CatalogReportItem {
  id: string;
  site_id: string;
  report_name: string;
}

interface MasterManifestLite {
  id: string;
  title: string;
  manifest_code: string | null;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  distribution_point_id: string | null;
  manifest_type: string | null;
  valid_from: string | null;
  valid_to: string | null;
  is_active: boolean;
  status_override: 'auto' | 'force_active' | 'force_inactive';
  report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  source_daily_report_name: string | null;
  target_total: number;
  delivered_count: number;
  pending_count: number;
  litigation_count: number;
}

interface ManifestProductRuleLite {
  id?: string;
  manifest_id?: string;
  product_id: string;
  target_qty: number;
  distributed_qty?: number;
}

interface UsageStat {
  line_count: number;
  txn_count: number;
  total_qty: number;
}

interface PortalSuggestion {
  site_id: string;
  manifest_name: string;
  report_name: string | null;
}

interface CardDraftState {
  mode: 'merge_into_auto' | 'link_to_portal';
  targetManifestId: string;
  portalSiteId: string;
  portalManifestName: string;
  reportCategory: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  sourceDailyReportName: string;
  renameTitle: boolean;
}

interface ConfirmPreviewData {
  manual: MasterManifestLite;
  draft: CardDraftState;
  targetAuto: MasterManifestLite | null;
  usage: UsageStat;
  manualProductsCount: number;
}

interface SuccessSummaryData {
  mode: 'merge_into_auto' | 'link_to_portal';
  manualTitle: string;
  targetTitle: string;
  portalName?: string;
  movedLines: number;
  mergedProducts: number;
  movedProducts: number;
}

interface ManifestAlignmentPanelProps {
  manifests: MasterManifestLite[];
  manifestItems: ManifestProductRuleLite[];
  sites: PortalItem[];
  dps: DpItem[];
  products: ProductItem[];
  catalogReports: CatalogReportItem[];
  onAligned: () => Promise<void>;
}

function tokenizeTitle(str: string): string[] {
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

function computeSimilarityScore(
  manual: MasterManifestLite,
  candidate: MasterManifestLite
): number {
  let score = 0;

  // Strong boost for same DP
  if (
    manual.distribution_point_id &&
    candidate.distribution_point_id &&
    manual.distribution_point_id === candidate.distribution_point_id
  ) {
    score += 45;
  }

  // Boost for same manifest type
  if (
    manual.manifest_type &&
    candidate.manifest_type &&
    manual.manifest_type.trim().toLowerCase() === candidate.manifest_type.trim().toLowerCase()
  ) {
    score += 20;
  }

  // Token overlap between titles / portal names
  const manualTokens = new Set(tokenizeTitle(manual.title));
  const candTokens = new Set(
    tokenizeTitle(`${candidate.title} ${candidate.portal_manifest_name || ''}`)
  );

  let overlap = 0;
  for (const t of manualTokens) {
    if (candTokens.has(t)) overlap++;
  }
  if (manualTokens.size > 0 && overlap > 0) {
    score += Math.round((overlap / Math.max(manualTokens.size, 1)) * 35);
  }

  // Date range overlap bonus
  if (manual.valid_from && manual.valid_to && candidate.valid_from && candidate.valid_to) {
    if (manual.valid_from <= candidate.valid_to && manual.valid_to >= candidate.valid_from) {
      score += 10;
    }
  }

  return score;
}

function formatDateDMY(iso?: string | null): string {
  if (!iso) return '-';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}/${m}/${y}` : clean;
}

export default function ManifestAlignmentPanel({
  manifests,
  manifestItems,
  sites,
  dps,
  products,
  catalogReports,
  onAligned,
}: ManifestAlignmentPanelProps) {
  const [loadingMeta, setLoadingMeta] = useState<boolean>(true);
  const [usageByManifest, setUsageByManifest] = useState<Record<string, UsageStat>>({});
  const [portalSuggestions, setPortalSuggestions] = useState<PortalSuggestion[]>([]);
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [searchText, setSearchText] = useState<string>('');
  const [cardDrafts, setCardDrafts] = useState<Record<string, CardDraftState>>({});
  const [inlineError, setInlineError] = useState<string>('');

  // Confirm Preview Modal + Big Green Tick Success Modal
  const [confirmPreview, setConfirmPreview] = useState<ConfirmPreviewData | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [successInfo, setSuccessInfo] = useState<SuccessSummaryData | null>(null);

  const fetchAlignMeta = async () => {
    setLoadingMeta(true);
    try {
      const res = await fetch('/api/dp/manifests/align', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setUsageByManifest(data.usage_by_manifest || {});
        setPortalSuggestions(data.portal_manifest_suggestions || []);
      }
    } catch {
      // Keep previous state on transient network hiccup
    } finally {
      setLoadingMeta(false);
    }
  };

  useEffect(() => {
    fetchAlignMeta();
  }, []);

  const dpNameById = (id: string | null) =>
    dps.find((d) => d.id === id)?.name || 'Unassigned DP';
  const siteNameById = (id: string | null) =>
    sites.find((s) => s.id === id)?.site_name || 'Portal';
  const productNameById = (id: string) =>
    products.find((p) => p.id === id)?.name || 'Unknown Product';

  const manualManifests = useMemo(
    () => manifests.filter((m) => !m.portal_site_id || !m.portal_manifest_name),
    [manifests]
  );

  const autoScannedManifests = useMemo(
    () => manifests.filter((m) => Boolean(m.portal_site_id && m.portal_manifest_name)),
    [manifests]
  );

  const filteredManuals = useMemo(() => {
    return manualManifests.filter((m) => {
      if (dpFilter === 'UNASSIGNED' && m.distribution_point_id) return false;
      if (
        dpFilter !== 'ALL' &&
        dpFilter !== 'UNASSIGNED' &&
        m.distribution_point_id !== dpFilter
      ) {
        return false;
      }
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hit =
          (m.title || '').toLowerCase().includes(q) ||
          (m.manifest_code || '').toLowerCase().includes(q) ||
          (m.manifest_type || '').toLowerCase().includes(q) ||
          dpNameById(m.distribution_point_id).toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [manualManifests, dpFilter, searchText, dps]);

  const getDraftFor = (m: MasterManifestLite): CardDraftState => {
    const existing = cardDrafts[m.id];
    if (existing) return existing;
    return {
      mode: autoScannedManifests.length > 0 ? 'merge_into_auto' : 'link_to_portal',
      targetManifestId: '',
      portalSiteId: sites[0]?.id || '',
      portalManifestName: '',
      reportCategory: m.report_category || 'single_product',
      sourceDailyReportName: m.source_daily_report_name || '',
      renameTitle: true,
    };
  };

  const patchDraft = (manifestId: string, base: MasterManifestLite, patch: Partial<CardDraftState>) => {
    setCardDrafts((prev) => ({
      ...prev,
      [manifestId]: {
        ...(prev[manifestId] || getDraftFor(base)),
        ...patch,
      },
    }));
  };

  const handleOpenConfirm = (m: MasterManifestLite) => {
    setInlineError('');
    const draft = getDraftFor(m);

    if (draft.mode === 'merge_into_auto') {
      if (!draft.targetManifestId) {
        setInlineError(`Please select a target Auto-Scanned manifest for "${m.title}".`);
        return;
      }
      const targetAuto =
        autoScannedManifests.find((x) => x.id === draft.targetManifestId) || null;
      if (!targetAuto) {
        setInlineError('Selected target Auto-Scanned manifest was not found.');
        return;
      }
      const usage = usageByManifest[m.id] || { line_count: 0, txn_count: 0, total_qty: 0 };
      const manualProductsCount = manifestItems.filter((it) => it.manifest_id === m.id).length;

      setConfirmPreview({
        manual: m,
        draft,
        targetAuto,
        usage,
        manualProductsCount,
      });
      return;
    }

    if (!draft.portalSiteId || !draft.portalManifestName.trim()) {
      setInlineError(
        `Please select a Portal and enter the exact Portal Manifest Name for "${m.title}".`
      );
      return;
    }

    const usage = usageByManifest[m.id] || { line_count: 0, txn_count: 0, total_qty: 0 };
    const manualProductsCount = manifestItems.filter((it) => it.manifest_id === m.id).length;

    setConfirmPreview({
      manual: m,
      draft,
      targetAuto: null,
      usage,
      manualProductsCount,
    });
  };

  const handleExecuteAlign = async () => {
    if (!confirmPreview) return;
    setSubmitting(true);
    setInlineError('');

    try {
      const { manual, draft } = confirmPreview;
      const res = await fetch('/api/dp/manifests/align', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          mode: draft.mode,
          manual_manifest_id: manual.id,
          target_manifest_id: draft.mode === 'merge_into_auto' ? draft.targetManifestId : null,
          portal_site_id: draft.mode === 'link_to_portal' ? draft.portalSiteId : null,
          portal_manifest_name:
            draft.mode === 'link_to_portal' ? draft.portalManifestName.trim() : null,
          source_daily_report_name:
            draft.mode === 'link_to_portal' ? draft.sourceDailyReportName.trim() || null : null,
          report_category: draft.mode === 'link_to_portal' ? draft.reportCategory : null,
          rename_title: draft.mode === 'link_to_portal' ? draft.renameTitle : false,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Manifest alignment failed.');
      }

      const rpc = data.result || {};
      setConfirmPreview(null);

      // Clear local draft for the aligned manifest
      setCardDrafts((prev) => {
        const next = { ...prev };
        delete next[manual.id];
        return next;
      });

      await Promise.all([onAligned(), fetchAlignMeta()]);

      setSuccessInfo({
        mode: draft.mode,
        manualTitle: rpc.manual_title || manual.title,
        targetTitle: rpc.target_title || confirmPreview.targetAuto?.title || manual.title,
        portalName: rpc.portal_manifest_name || draft.portalManifestName,
        movedLines: Number(rpc.moved_distribution_lines || 0),
        mergedProducts: Number(rpc.merged_products || 0),
        movedProducts: Number(rpc.moved_products || 0),
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Alignment failed safely. No changes were saved.');
      setConfirmPreview(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Intro Hero Banner */}
      <div className="bg-gradient-to-r from-violet-50 via-indigo-50 to-sky-50 border border-indigo-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-indigo-950">
              Manifest Alignment (Manual → Auto-Scanned GDT Sync)
            </h2>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-600 text-white uppercase">
              Atomic Safe Merge
            </span>
          </div>
          <p className="text-xs text-indigo-900 leading-relaxed">
            When users create a manual manifest before it appears on the GDT server, align it here
            once scanned. All previously submitted daily distribution records and product progress
            transfer atomically without losing any history, and live GDT progress updates take over
            automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-extrabold">
            Manual Unlinked: {manualManifests.length}
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-extrabold">
            Auto-Scanned: {autoScannedManifests.length}
          </span>
          <button
            type="button"
            onClick={fetchAlignMeta}
            disabled={loadingMeta}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
          >
            {loadingMeta ? 'Refreshing...' : '↻ Refresh Usage'}
          </button>
        </div>
      </div>

      {inlineError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center justify-between gap-2">
          <span>⚠️ {inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="text-rose-700 font-black"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-5">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search manual manifest title, code, type, or DP..."
            className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg outline-none focus:border-indigo-500"
          />
        </div>
        <div className="md:col-span-4">
          <select
            value={dpFilter}
            onChange={(e) => setDpFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white outline-none focus:border-indigo-500"
          >
            <option value="ALL">All DPs ({manualManifests.length} Manual Manifests)</option>
            <option value="UNASSIGNED">Unassigned DP Only</option>
            {dps.map((dp) => {
              const cnt = manualManifests.filter((m) => m.distribution_point_id === dp.id).length;
              return (
                <option key={dp.id} value={dp.id}>
                  {dp.name} ({cnt})
                </option>
              );
            })}
          </select>
        </div>
        <div className="md:col-span-3 text-right text-[11px] font-semibold text-slate-500">
          Showing <strong className="text-slate-800">{filteredManuals.length}</strong> manual
          manifest(s) ready to align
        </div>
      </div>

      {/* Manual Manifests Alignment List */}
      {filteredManuals.length === 0 ? (
        <div className="bg-white border-2 border-dashed border-emerald-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
          <p className="text-3xl">✅</p>
          <h3 className="text-sm font-extrabold text-slate-900">
            All Manifests Are Aligned!
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No unlinked manual manifests match your current filter. Any manual manifest created by
            field users will automatically appear here for alignment.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredManuals.map((m) => {
            const draft = getDraftFor(m);
            const usage = usageByManifest[m.id] || { line_count: 0, txn_count: 0, total_qty: 0 };
            const mappedItems = manifestItems.filter((it) => it.manifest_id === m.id);

            // Split Auto-Scanned candidates into Same DP (priority) vs Other DPs, sorted by similarity
            const scoredCandidates = autoScannedManifests
              .map((cand) => ({
                manifest: cand,
                score: computeSimilarityScore(m, cand),
                sameDp:
                  Boolean(m.distribution_point_id) &&
                  m.distribution_point_id === cand.distribution_point_id,
              }))
              .sort((a, b) => b.score - a.score);

            const sameDpCandidates = scoredCandidates.filter((c) => c.sameDp);
            const otherDpCandidates = scoredCandidates.filter((c) => !c.sameDp);
            const topSuggestion =
              scoredCandidates.length > 0 && scoredCandidates[0].score >= 30
                ? scoredCandidates[0]
                : null;

            const selectedTargetObj = draft.targetManifestId
              ? autoScannedManifests.find((x) => x.id === draft.targetManifestId) || null
              : null;

            const siteReports = catalogReports.filter((r) => r.site_id === draft.portalSiteId);
            const sitePortalSuggestions = portalSuggestions.filter(
              (s) => s.site_id === draft.portalSiteId
            );

            return (
              <div
                key={m.id}
                className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden border-l-4 border-l-amber-500"
              >
                <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
                  {/* LEFT (5 cols): Manual Manifest Info + Existing Submitted History */}
                  <div className="xl:col-span-5 p-4 space-y-3 bg-amber-50/20">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500 text-white">
                        MANUAL MANIFEST
                      </span>
                      {m.manifest_code && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                          {m.manifest_code}
                        </span>
                      )}
                      {m.manifest_type && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                          {m.manifest_type}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 [overflow-wrap:anywhere]">
                      {m.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-bold text-slate-800">
                        📍 {dpNameById(m.distribution_point_id)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold">
                        📅 {formatDateDMY(m.valid_from)} → {formatDateDMY(m.valid_to)}
                      </span>
                      {Number(m.target_total) > 0 && (
                        <span className="px-2 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-900 font-bold">
                          🎯 Target: {Number(m.target_total).toLocaleString()} HH
                        </span>
                      )}
                    </div>

                    {/* Submitted Report History Stats */}
                    <div
                      className={`p-3 rounded-xl border text-xs ${
                        usage.line_count > 0
                          ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <p className="text-[10px] font-black uppercase tracking-wide opacity-75 mb-1">
                        Submitted Distribution History on This Manual Manifest
                      </p>
                      {usage.line_count > 0 ? (
                        <div className="flex flex-wrap items-center gap-3 font-extrabold">
                          <span>{usage.txn_count} Transaction(s)</span>
                          <span>•</span>
                          <span>{usage.line_count} Report Line(s)</span>
                          <span>•</span>
                          <span className="text-emerald-700">
                            {usage.total_qty.toLocaleString()} Total Units
                          </span>
                        </div>
                      ) : (
                        <p className="font-semibold">
                          No daily distribution reports submitted under this manifest yet.
                        </p>
                      )}
                    </div>

                    {/* Mapped Products */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500">
                        Products ({mappedItems.length}):
                      </span>
                      {mappedItems.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">None assigned</span>
                      ) : (
                        mappedItems.map((it, idx) => (
                          <span
                            key={it.id || idx}
                            className="text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-semibold"
                          >
                            {productNameById(it.product_id)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  {/* RIGHT (7 cols): Alignment Action Controls */}
                  <div className="xl:col-span-7 p-4 space-y-3.5 bg-white flex flex-col justify-between">
                    <div className="space-y-3">
                      {/* Mode Switcher */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
                          <button
                            type="button"
                            onClick={() => patchDraft(m.id, m, { mode: 'merge_into_auto' })}
                            className={`px-3 py-1.5 rounded-lg font-bold transition ${
                              draft.mode === 'merge_into_auto'
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            1. Merge into Auto-Scanned Manifest
                          </button>
                          <button
                            type="button"
                            onClick={() => patchDraft(m.id, m, { mode: 'link_to_portal' })}
                            className={`px-3 py-1.5 rounded-lg font-bold transition ${
                              draft.mode === 'link_to_portal'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            2. Direct Link to Portal Name
                          </button>
                        </div>
                      </div>

                      {draft.mode === 'merge_into_auto' ? (
                        <div className="space-y-3 text-xs">
                          {/* Smart Suggestion Pill */}
                          {topSuggestion &&
                            draft.targetManifestId !== topSuggestion.manifest.id && (
                              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <span className="text-[10px] font-black uppercase text-emerald-800 block">
                                    ✨ Suggested Best Match
                                  </span>
                                  <span className="font-bold text-slate-900 truncate block">
                                    [{siteNameById(topSuggestion.manifest.portal_site_id)}]{' '}
                                    {topSuggestion.manifest.title}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchDraft(m.id, m, {
                                      targetManifestId: topSuggestion.manifest.id,
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] shrink-0"
                                >
                                  Select Match
                                </button>
                              </div>
                            )}

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Select Target Auto-Scanned GDT Manifest *
                            </label>
                            <select
                              value={draft.targetManifestId}
                              onChange={(e) =>
                                patchDraft(m.id, m, { targetManifestId: e.target.value })
                              }
                              className="w-full px-3 py-2.5 border-2 border-indigo-200 rounded-xl bg-white font-bold text-xs text-slate-900 outline-none focus:border-indigo-600"
                            >
                              <option value="">
                                -- Choose Auto-Scanned Manifest to Merge Into --
                              </option>
                              {sameDpCandidates.length > 0 && (
                                <optgroup
                                  label={`Same DP (${dpNameById(m.distribution_point_id)})`}
                                >
                                  {sameDpCandidates.map((c) => (
                                    <option key={c.manifest.id} value={c.manifest.id}>
                                      [{siteNameById(c.manifest.portal_site_id)}] {c.manifest.title}{' '}
                                      ({formatDateDMY(c.manifest.valid_from)} →{' '}
                                      {formatDateDMY(c.manifest.valid_to)})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {otherDpCandidates.length > 0 && (
                                <optgroup label="Other DPs / Unassigned Auto-Scanned">
                                  {otherDpCandidates.map((c) => (
                                    <option key={c.manifest.id} value={c.manifest.id}>
                                      [{siteNameById(c.manifest.portal_site_id)}] {c.manifest.title}{' '}
                                      — {dpNameById(c.manifest.distribution_point_id)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>

                          {/* Target Auto-Scanned Preview Card */}
                          {selectedTargetObj && (
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-extrabold text-slate-900">
                                  Target: {selectedTargetObj.title}
                                </span>
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-slate-800 text-white">
                                  {siteNameById(selectedTargetObj.portal_site_id)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                                <span>
                                  DP: <strong>{dpNameById(selectedTargetObj.distribution_point_id)}</strong>
                                </span>
                                <span>
                                  Validity:{' '}
                                  <strong>
                                    {formatDateDMY(selectedTargetObj.valid_from)} →{' '}
                                    {formatDateDMY(selectedTargetObj.valid_to)}
                                  </strong>
                                </span>
                                <span>
                                  GDT Progress:{' '}
                                  <strong className="text-emerald-700">
                                    {selectedTargetObj.delivered_count || 0} /{' '}
                                    {selectedTargetObj.target_total || 0}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Mode 2: Direct Link to Portal Name */
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Portal Site *
                            </label>
                            <select
                              value={draft.portalSiteId}
                              onChange={(e) =>
                                patchDraft(m.id, m, { portalSiteId: e.target.value })
                              }
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                            >
                              {sites.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.site_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Auto-Report Category
                            </label>
                            <select
                              value={draft.reportCategory}
                              onChange={(e) =>
                                patchDraft(m.id, m, {
                                  reportCategory: e.target.value as CardDraftState['reportCategory'],
                                })
                              }
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                            >
                              <option value="single_product">Single Product</option>
                              <option value="kit_multiplier">Kit Multiplier</option>
                              <option value="column_mapped">Column Mapped</option>
                              <option value="manual_only">Manual Only</option>
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block font-bold text-slate-700 mb-1">
                              Exact Portal Manifest Name *
                            </label>
                            <input
                              list={`portal-suggest-${m.id}`}
                              type="text"
                              value={draft.portalManifestName}
                              onChange={(e) =>
                                patchDraft(m.id, m, { portalManifestName: e.target.value })
                              }
                              placeholder="Type or pick exact GDT manifest name..."
                              className="w-full px-3 py-2 border-2 border-emerald-200 rounded-lg font-mono text-xs outline-none focus:border-emerald-600"
                            />
                            <datalist id={`portal-suggest-${m.id}`}>
                              {sitePortalSuggestions.map((s, idx) => (
                                <option key={idx} value={s.manifest_name} />
                              ))}
                            </datalist>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block font-bold text-slate-700 mb-1">
                              Source Daily Report Name (optional)
                            </label>
                            <input
                              list={`report-suggest-${m.id}`}
                              type="text"
                              value={draft.sourceDailyReportName}
                              onChange={(e) =>
                                patchDraft(m.id, m, { sourceDailyReportName: e.target.value })
                              }
                              placeholder="e.g., LPG Refill Daily Report"
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                            />
                            <datalist id={`report-suggest-${m.id}`}>
                              {siteReports.map((r) => (
                                <option key={r.id} value={r.report_name} />
                              ))}
                            </datalist>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.renameTitle}
                                onChange={(e) =>
                                  patchDraft(m.id, m, { renameTitle: e.target.checked })
                                }
                              />
                              Also update Manifest Title to match exact Portal Manifest Name
                            </label>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Action Footer */}
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        {draft.mode === 'merge_into_auto'
                          ? 'Transfers all reports & products into target, then removes duplicate manual row.'
                          : 'Keeps this manifest ID & history intact while enabling GDT server sync.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenConfirm(m)}
                        disabled={
                          draft.mode === 'merge_into_auto'
                            ? !draft.targetManifestId
                            : !draft.portalSiteId || !draft.portalManifestName.trim()
                        }
                        className={`px-4 py-2 rounded-xl text-white text-xs font-extrabold shadow-sm disabled:opacity-40 transition-colors ${
                          draft.mode === 'merge_into_auto'
                            ? 'bg-indigo-600 hover:bg-indigo-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {draft.mode === 'merge_into_auto'
                          ? 'Review & Align (Merge) →'
                          : 'Review & Link to Portal →'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CONFIRMATION PREVIEW MODAL */}
      {confirmPreview && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !submitting && setConfirmPreview(null)}
        >
          <div
            className="bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden border border-indigo-200 flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-indigo-50 border-b border-indigo-200 flex items-start justify-between gap-3 shrink-0">
              <div>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-indigo-600 text-white">
                  Atomic Alignment Preview
                </span>
                <h3 className="text-base font-black text-indigo-950 mt-1">
                  {confirmPreview.draft.mode === 'merge_into_auto'
                    ? 'Confirm Merge Manual → Auto-Scanned Manifest'
                    : 'Confirm Direct Link to GDT Portal'}
                </h3>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmPreview(null)}
                className="px-2.5 py-1 bg-white border border-indigo-200 text-indigo-700 rounded-lg font-bold text-xs"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                <span className="text-[10px] font-black uppercase text-amber-800">
                  Source (Manual Manifest)
                </span>
                <p className="text-sm font-black text-slate-900">{confirmPreview.manual.title}</p>
                <p className="text-slate-600">
                  DP: <strong>{dpNameById(confirmPreview.manual.distribution_point_id)}</strong> •{' '}
                  {confirmPreview.manualProductsCount} product(s) •{' '}
                  {confirmPreview.usage.line_count} report line(s)
                </p>
              </div>

              <div className="text-center font-black text-indigo-600 text-sm">↓</div>

              {confirmPreview.draft.mode === 'merge_into_auto' && confirmPreview.targetAuto ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                  <span className="text-[10px] font-black uppercase text-emerald-800">
                    Target (Auto-Scanned GDT Manifest)
                  </span>
                  <p className="text-sm font-black text-slate-900">
                    {confirmPreview.targetAuto.title}
                  </p>
                  <p className="text-slate-600">
                    Portal: <strong>{siteNameById(confirmPreview.targetAuto.portal_site_id)}</strong>{' '}
                    • DP: <strong>{dpNameById(confirmPreview.targetAuto.distribution_point_id)}</strong>
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                  <span className="text-[10px] font-black uppercase text-emerald-800">
                    Target GDT Portal Connection
                  </span>
                  <p className="text-sm font-black font-mono text-slate-900">
                    {confirmPreview.draft.portalManifestName}
                  </p>
                  <p className="text-slate-600">
                    Portal: <strong>{siteNameById(confirmPreview.draft.portalSiteId)}</strong> •
                    Category: <strong>{confirmPreview.draft.reportCategory}</strong>
                  </p>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-slate-700">
                <p className="font-extrabold text-slate-900">What happens on confirm:</p>
                {confirmPreview.draft.mode === 'merge_into_auto' ? (
                  <ul className="list-disc pl-5 space-y-1">
                    <li>
                      All <strong>{confirmPreview.usage.line_count}</strong> submitted distribution
                      report line(s) ({confirmPreview.usage.txn_count} transaction(s)) will be
                      re-pointed safely to the target Auto-Scanned manifest.
                    </li>
                    <li>
                      All <strong>{confirmPreview.manualProductsCount}</strong> assigned product(s)
                      and their distributed quantities will merge into the target manifest.
                    </li>
                    <li>
                      The duplicate manual manifest entry will be removed cleanly — zero history
                      loss, 100% atomic transaction.
                    </li>
                  </ul>
                ) : (
                  <ul className="list-disc pl-5 space-y-1">
                    <li>
                      This manifest keeps its existing ID and all{' '}
                      <strong>{confirmPreview.usage.line_count}</strong> report line(s) untouched.
                    </li>
                    <li>
                      Future Smart Sync &amp; Validity Scans will automatically update Delivered,
                      Pending, Litigation &amp; Target progress from GDT.
                    </li>
                  </ul>
                )}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmPreview(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleExecuteAlign}
                className="px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-md disabled:opacity-50"
              >
                {submitting ? 'Aligning Atomically...' : '✓ Confirm & Align Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BIG GREEN TICK SUCCESS POPUP */}
      {successInfo && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4"
          onClick={() => setSuccessInfo(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-emerald-200"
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
              <h3 className="text-xl font-black text-slate-900">
                Manifest Aligned Successfully!
              </h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5">
                {successInfo.mode === 'merge_into_auto'
                  ? `Merged "${successInfo.manualTitle}" into "${successInfo.targetTitle}". GDT auto-updates are now active.`
                  : `Linked "${successInfo.targetTitle}" directly to GDT portal "${successInfo.portalName}".`}
              </p>

              {successInfo.mode === 'merge_into_auto' && (
                <div className="mt-4 w-full grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                    <span className="block text-[10px] font-bold text-indigo-700 uppercase">
                      Reports Moved
                    </span>
                    <span className="text-lg font-black text-indigo-950">
                      {successInfo.movedLines}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="block text-[10px] font-bold text-emerald-700 uppercase">
                      Merged Prods
                    </span>
                    <span className="text-lg font-black text-emerald-950">
                      {successInfo.mergedProducts}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
                    <span className="block text-[10px] font-bold text-sky-700 uppercase">
                      Added Prods
                    </span>
                    <span className="text-lg font-black text-sky-950">
                      {successInfo.movedProducts}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSuccessInfo(null)}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md"
              >
                OK, Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}