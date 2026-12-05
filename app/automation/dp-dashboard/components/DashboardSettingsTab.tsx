'use client';

import React, { useEffect, useMemo, useState } from 'react';

export interface CountingRuleConfig {
  target_source: 'gdt_manifest' | 'lpg_monthly_db';
  carry_over_mode: 'reduce_prior' | 'monthly_reset' | 'none';
  counting_method: 'single_product' | 'anchor_product' | 'manifest_total_hh' | 'sum_all_products';
  metric: 'qty' | 'hh';
  anchor_product_id?: string | null;
  selected_product_ids?: string[];
  fallback_method?: 'max_hh' | 'first_product_qty' | 'sum_hh' | 'none';
}

export interface DashboardSettingsData {
  verified_alert_threshold: number;
  type_rules: Record<string, CountingRuleConfig>;
  manifest_overrides: Record<string, CountingRuleConfig>;
  updated_by_name?: string | null;
  updated_at?: string | null;
}

interface ManifestTypeLite {
  id: string;
  name: string;
}

interface ProductLite {
  id: string;
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type: string | null;
}

interface ManifestRowLite {
  id: string;
  title: string;
  dp_name: string;
  type_name: string;
  rule: CountingRuleConfig;
  mapped_products: { product_id: string; name: string; unit_type: string }[];
}

interface DashboardSettingsTabProps {
  settings: DashboardSettingsData;
  effectiveTypeRules: Record<string, CountingRuleConfig>;
  manifestTypes: ManifestTypeLite[];
  products: ProductLite[];
  manifests: ManifestRowLite[];
  currentUserName: string;
  onSaved: () => Promise<void>;
}

const DEFAULT_RULE: CountingRuleConfig = {
  target_source: 'gdt_manifest',
  carry_over_mode: 'reduce_prior',
  counting_method: 'single_product',
  metric: 'hh',
  anchor_product_id: null,
  selected_product_ids: [],
  fallback_method: 'max_hh',
};

function formatDhakaTime(iso?: string | null): string {
  if (!iso) return 'Not saved yet';
  try {
    return (
      new Date(iso).toLocaleString('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' (GMT+6)'
    );
  } catch {
    return iso;
  }
}

export default function DashboardSettingsTab({
  settings,
  effectiveTypeRules,
  manifestTypes,
  products,
  manifests,
  currentUserName,
  onSaved,
}: DashboardSettingsTabProps) {
  const [verifiedThreshold, setVerifiedThreshold] = useState<number>(
    settings.verified_alert_threshold || 1
  );
  const [typeRules, setTypeRules] = useState<Record<string, CountingRuleConfig>>({});
  const [manifestOverrides, setManifestOverrides] = useState<Record<string, CountingRuleConfig>>(
    {}
  );
  const [selectedOverrideManifestId, setSelectedOverrideManifestId] = useState<string>('');
  const [overrideSearch, setOverrideSearch] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Build ordered list of all manifest type names (from DB manifest_types + any appearing in manifests)
  const allTypeNames = useMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const mt of manifestTypes) {
      const name = String(mt.name || '').trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        ordered.push(name);
      }
    }
    for (const m of manifests) {
      const name = String(m.type_name || 'Uncategorized').trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        ordered.push(name);
      }
    }
    return ordered;
  }, [manifestTypes, manifests]);

  // Sync draft state whenever settings load/refresh
  useEffect(() => {
    setVerifiedThreshold(Math.max(1, Number(settings.verified_alert_threshold) || 1));

    const mergedTypeRules: Record<string, CountingRuleConfig> = {};
    for (const tName of allTypeNames) {
      mergedTypeRules[tName] = {
        ...DEFAULT_RULE,
        ...(effectiveTypeRules[tName] || {}),
        ...(settings.type_rules?.[tName] || {}),
      };
    }
    setTypeRules(mergedTypeRules);
    setManifestOverrides({ ...(settings.manifest_overrides || {}) });
  }, [settings, effectiveTypeRules, allTypeNames]);

  const updateTypeRule = (typeName: string, patch: Partial<CountingRuleConfig>) => {
    setTypeRules((prev) => {
      const cur = prev[typeName] || effectiveTypeRules[typeName] || DEFAULT_RULE;
      const next: CountingRuleConfig = { ...cur, ...patch };
      // Smart defaults when toggling target_source
      if (patch.target_source === 'lpg_monthly_db' && cur.carry_over_mode === 'reduce_prior') {
        next.carry_over_mode = 'monthly_reset';
      } else if (patch.target_source === 'gdt_manifest' && cur.carry_over_mode === 'monthly_reset') {
        next.carry_over_mode = 'reduce_prior';
      }
      return { ...prev, [typeName]: next };
    });
  };

  const toggleTypeSelectedProduct = (typeName: string, productId: string) => {
    setTypeRules((prev) => {
      const cur = prev[typeName] || effectiveTypeRules[typeName] || DEFAULT_RULE;
      const list = Array.isArray(cur.selected_product_ids) ? [...cur.selected_product_ids] : [];
      const exists = list.includes(productId);
      const nextList = exists ? list.filter((id) => id !== productId) : [...list, productId];
      return { ...prev, [typeName]: { ...cur, selected_product_ids: nextList } };
    });
  };

  const handleAddManifestOverride = () => {
    if (!selectedOverrideManifestId) return;
    if (manifestOverrides[selectedOverrideManifestId]) {
      setSelectedOverrideManifestId('');
      return;
    }
    const found = manifests.find((m) => m.id === selectedOverrideManifestId);
    const seedRule = found?.rule || DEFAULT_RULE;
    setManifestOverrides((prev) => ({
      ...prev,
      [selectedOverrideManifestId]: { ...seedRule },
    }));
    setSelectedOverrideManifestId('');
  };

  const updateManifestOverride = (manifestId: string, patch: Partial<CountingRuleConfig>) => {
    setManifestOverrides((prev) => {
      const cur = prev[manifestId] || DEFAULT_RULE;
      return { ...prev, [manifestId]: { ...cur, ...patch } };
    });
  };

  const removeManifestOverride = (manifestId: string) => {
    setManifestOverrides((prev) => {
      const next = { ...prev };
      delete next[manifestId];
      return next;
    });
  };

  const handleSaveAllSettings = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/dp/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_settings',
          payload: {
            verified_alert_threshold: Math.max(1, Number(verifiedThreshold) || 1),
            type_rules: typeRules,
            manifest_overrides: manifestOverrides,
            updated_by_name: currentUserName || 'Admin',
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save settings');

      await onSaved();
      setFeedback({
        type: 'ok',
        text: data.message || 'Global dashboard settings saved and recalculated!',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const availableManifestsForOverride = useMemo(() => {
    const q = overrideSearch.trim().toLowerCase();
    return manifests.filter((m) => {
      if (manifestOverrides[m.id]) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.dp_name.toLowerCase().includes(q) ||
        m.type_name.toLowerCase().includes(q)
      );
    });
  }, [manifests, manifestOverrides, overrideSearch]);

  const overrideEntries = Object.entries(manifestOverrides);

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-black tracking-tight">
            ⚙ Global Dashboard Target &amp; Counting Settings
          </h2>
          <p className="text-xs text-slate-300">
            Configure how each Manifest Type calculates targets, carry-over reductions, and
            distribution counts across all DPs.
          </p>
          {settings.updated_at && (
            <p className="text-[11px] text-emerald-300 font-semibold">
              Last saved by {settings.updated_by_name || 'Admin'} •{' '}
              {formatDhakaTime(settings.updated_at)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveAllSettings}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs sm:text-sm shadow-lg disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving & Recalculating...' : '✓ Save Global Settings'}
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <span>
            {feedback.type === 'ok' ? '✅ ' : '⚠️ '}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-black opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1. General Alert Threshold */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h3 className="text-sm font-extrabold text-slate-900">
            1. Verified Beneficiary Alert Threshold
          </h3>
          <p className="text-xs text-slate-500">
            Trigger a highlighted <strong>Verified Alert</strong> badge whenever a manifest has at
            least this many Verified (undelivered) beneficiaries on GDT.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2">
          <span className="text-xs font-bold text-amber-950">Alert when Verified ≥</span>
          <input
            type="number"
            min={1}
            max={10000}
            value={verifiedThreshold}
            onChange={(e) =>
              setVerifiedThreshold(Math.max(1, parseInt(e.target.value || '1', 10) || 1))
            }
            className="w-20 px-2.5 py-1 text-right font-black text-sm text-amber-950 bg-white border border-amber-400 rounded-lg outline-none focus:border-amber-600"
          />
        </div>
      </div>

      {/* 2. Manifest Type-Wise Counting & Target Rules */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="px-4 py-3.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              2. Manifest Type-Wise Rules ({allTypeNames.length} Types)
            </h3>
            <p className="text-[11px] text-slate-500">
              Rules set here automatically govern both the Type Progress cards and DP/Manifest
              drill-down calculations.
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
            Global Default Rules
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {allTypeNames.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 font-semibold">
              No manifest types found yet.
            </div>
          ) : (
            allTypeNames.map((typeName) => {
              const rule = typeRules[typeName] || effectiveTypeRules[typeName] || DEFAULT_RULE;
              const manifestsOfType = manifests.filter((m) => m.type_name === typeName);

              // Collect products frequently mapped to this type to highlight them first
              const typeProductIds = new Set<string>();
              manifestsOfType.forEach((m) =>
                m.mapped_products.forEach((p) => typeProductIds.add(p.product_id))
              );
              const prioritizedProducts = [
                ...products.filter((p) => typeProductIds.has(p.id)),
                ...products.filter((p) => !typeProductIds.has(p.id)),
              ];

              return (
                <div key={typeName} className="p-4 hover:bg-slate-50/50 transition-colors space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900">{typeName}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        {manifestsOfType.length} active manifest
                        {manifestsOfType.length === 1 ? '' : 's'}
                      </span>
                      {rule.target_source === 'lpg_monthly_db' && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          Monthly Donor Target (Daily + Backlog)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs">
                    {/* Target Source */}
                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                        Target Source
                      </label>
                      <select
                        value={rule.target_source}
                        onChange={(e) =>
                          updateTypeRule(typeName, {
                            target_source: e.target.value as CountingRuleConfig['target_source'],
                          })
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-bold text-slate-900"
                      >
                        <option value="gdt_manifest">GDT / Manual Manifest Target</option>
                        <option value="lpg_monthly_db">
                          Monthly LPG Target DB (Daily + Backlog)
                        </option>
                      </select>
                    </div>

                    {/* Carry-Over Mode */}
                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                        Date-Range Target Carry-Over
                      </label>
                      <select
                        value={rule.carry_over_mode}
                        onChange={(e) =>
                          updateTypeRule(typeName, {
                            carry_over_mode: e.target
                              .value as CountingRuleConfig['carry_over_mode'],
                          })
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-bold text-slate-900"
                      >
                        <option value="reduce_prior">
                          Reduce All Prior Distributed (Multi-Month)
                        </option>
                        <option value="monthly_reset">
                          Reset Monthly (Reduce Only Within Month)
                        </option>
                        <option value="none">No Reduction (Show Full Target)</option>
                      </select>
                    </div>

                    {/* Counting Method */}
                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                        Distribution Counting Method
                      </label>
                      <select
                        value={rule.counting_method}
                        onChange={(e) =>
                          updateTypeRule(typeName, {
                            counting_method: e.target
                              .value as CountingRuleConfig['counting_method'],
                          })
                        }
                        className="w-full px-2.5 py-2 border-2 border-indigo-200 rounded-lg bg-indigo-50/30 font-bold text-slate-900"
                      >
                        <option value="single_product">1. Single Product (Auto)</option>
                        <option value="anchor_product">
                          2. Multi-Product → Pick 1 Anchor Product
                        </option>
                        <option value="manifest_total_hh">
                          3. Manifest Optional Total HH Field
                        </option>
                        <option value="sum_all_products">
                          4. Sum of All / Selected Products (e.g. Sizes)
                        </option>
                      </select>
                    </div>

                    {/* Metric (Qty vs HH) or Fallback */}
                    <div className="lg:col-span-3 grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                          Metric
                        </label>
                        <select
                          value={rule.metric}
                          disabled={rule.counting_method === 'manifest_total_hh'}
                          onChange={(e) =>
                            updateTypeRule(typeName, {
                              metric: e.target.value as 'qty' | 'hh',
                            })
                          }
                          className="w-full px-2 py-2 border border-slate-300 rounded-lg bg-white font-bold text-slate-900 disabled:opacity-45"
                        >
                          <option value="hh">HH Count</option>
                          <option value="qty">Dist. Qty</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                          Fallback
                        </label>
                        <select
                          value={rule.fallback_method || 'max_hh'}
                          onChange={(e) =>
                            updateTypeRule(typeName, {
                              fallback_method: e.target
                                .value as CountingRuleConfig['fallback_method'],
                            })
                          }
                          className="w-full px-2 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                        >
                          <option value="max_hh">Max HH/Qty</option>
                          <option value="first_product_qty">1st Item Qty</option>
                          <option value="sum_hh">Sum HH</option>
                          <option value="none">Zero (0)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Extra selector when Anchor Product is chosen */}
                  {rule.counting_method === 'anchor_product' && (
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs">
                      <span className="font-extrabold text-amber-950 shrink-0">
                        Select Anchor Product:
                      </span>
                      <select
                        value={rule.anchor_product_id || ''}
                        onChange={(e) =>
                          updateTypeRule(typeName, {
                            anchor_product_id: e.target.value || null,
                          })
                        }
                        className="flex-1 px-3 py-1.5 bg-white border border-amber-300 rounded-lg font-bold text-slate-900"
                      >
                        <option value="">-- Choose 1 product to represent HH count --</option>
                        {prioritizedProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {typeProductIds.has(p.id) ? '★ ' : ''}
                            {p.name} {p.code ? `[${p.code}]` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Optional product filter pills when Sum of All / Selected Products is chosen */}
                  {rule.counting_method === 'sum_all_products' && typeProductIds.size > 0 && (
                    <div className="p-3 rounded-xl bg-purple-50/60 border border-purple-200 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-purple-950">
                          Products Included in Sum{' '}
                          {(rule.selected_product_ids || []).length === 0
                            ? '(All Products — default)'
                            : `(${rule.selected_product_ids?.length} selected)`}
                        </span>
                        {(rule.selected_product_ids || []).length > 0 && (
                          <button
                            type="button"
                            onClick={() => updateTypeRule(typeName, { selected_product_ids: [] })}
                            className="text-[11px] font-bold text-purple-700 hover:underline"
                          >
                            Reset to All Products
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(typeProductIds).map((pid) => {
                          const prod = products.find((p) => p.id === pid);
                          const isChecked = (rule.selected_product_ids || []).includes(pid);
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => toggleTypeSelectedProduct(typeName, pid)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                isChecked
                                  ? 'bg-purple-600 text-white border-purple-600'
                                  : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-100'
                              }`}
                            >
                              {isChecked ? '✓ ' : '+ '}
                              {prod?.name || 'Product'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 3. Per-Manifest Custom Overrides (Optional) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="px-4 py-3.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              3. Per-Manifest Custom Overrides ({overrideEntries.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Optional: If one specific manifest counts differently than its Manifest Type, add a
              custom override below.
            </p>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* Add Override Bar */}
          <div className="flex flex-col sm:flex-row gap-2 text-xs">
            <input
              type="text"
              value={overrideSearch}
              onChange={(e) => setOverrideSearch(e.target.value)}
              placeholder="Filter manifest list..."
              className="sm:w-52 px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            />
            <select
              value={selectedOverrideManifestId}
              onChange={(e) => setSelectedOverrideManifestId(e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="">-- Select a specific manifest to override --</option>
              {availableManifestsForOverride.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.dp_name}] {m.title} ({m.type_name})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddManifestOverride}
              disabled={!selectedOverrideManifestId}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-40 shrink-0"
            >
              + Add Override
            </button>
          </div>

          {overrideEntries.length === 0 ? (
            <p className="text-xs text-slate-400 italic text-center py-4">
              No per-manifest overrides active. All manifests follow their Manifest Type rule above.
            </p>
          ) : (
            <div className="space-y-3">
              {overrideEntries.map(([mId, rule]) => {
                const mObj = manifests.find((x) => x.id === mId);
                return (
                  <div
                    key={mId}
                    className="p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-200 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-black text-slate-900">
                          {mObj ? mObj.title : `Manifest (${mId.slice(0, 8)})`}
                        </p>
                        {mObj && (
                          <p className="text-[11px] text-slate-600 font-semibold">
                            {mObj.dp_name} • Type: {mObj.type_name}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeManifestOverride(mId)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold text-[11px]"
                      >
                        Remove Override
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                          Target Source
                        </label>
                        <select
                          value={rule.target_source}
                          onChange={(e) =>
                            updateManifestOverride(mId, {
                              target_source: e.target.value as CountingRuleConfig['target_source'],
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        >
                          <option value="gdt_manifest">GDT / Manual Target</option>
                          <option value="lpg_monthly_db">Monthly LPG Target DB</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                          Carry-Over
                        </label>
                        <select
                          value={rule.carry_over_mode}
                          onChange={(e) =>
                            updateManifestOverride(mId, {
                              carry_over_mode: e.target
                                .value as CountingRuleConfig['carry_over_mode'],
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        >
                          <option value="reduce_prior">Reduce Prior</option>
                          <option value="monthly_reset">Monthly Reset</option>
                          <option value="none">No Reduction</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                          Counting Method
                        </label>
                        <select
                          value={rule.counting_method}
                          onChange={(e) =>
                            updateManifestOverride(mId, {
                              counting_method: e.target
                                .value as CountingRuleConfig['counting_method'],
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold"
                        >
                          <option value="single_product">Single Product</option>
                          <option value="anchor_product">Anchor Product</option>
                          <option value="manifest_total_hh">Manifest Total HH</option>
                          <option value="sum_all_products">Sum All Products</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                          Metric
                        </label>
                        <select
                          value={rule.metric}
                          disabled={rule.counting_method === 'manifest_total_hh'}
                          onChange={(e) =>
                            updateManifestOverride(mId, {
                              metric: e.target.value as 'qty' | 'hh',
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-bold disabled:opacity-45"
                        >
                          <option value="hh">HH Count</option>
                          <option value="qty">Dist. Qty</option>
                        </select>
                      </div>
                    </div>

                    {rule.counting_method === 'anchor_product' && (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <span className="font-bold text-slate-700 shrink-0">Anchor Product:</span>
                        <select
                          value={rule.anchor_product_id || ''}
                          onChange={(e) =>
                            updateManifestOverride(mId, {
                              anchor_product_id: e.target.value || null,
                            })
                          }
                          className="flex-1 px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white font-bold"
                        >
                          <option value="">-- Select Product --</option>
                          {(mObj?.mapped_products || []).map((mp) => (
                            <option key={mp.product_id} value={mp.product_id}>
                              ★ {mp.name}
                            </option>
                          ))}
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Save Button */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSaveAllSettings}
          disabled={saving}
          className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md disabled:opacity-50"
        >
          {saving ? 'Saving & Recalculating...' : '✓ Save All Global Settings'}
        </button>
      </div>
    </div>
  );
}