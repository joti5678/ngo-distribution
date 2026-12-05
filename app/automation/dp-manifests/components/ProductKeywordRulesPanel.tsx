'use client';

import React, { useState } from 'react';

export interface ProductKeywordRuleItem {
  id: string;
  rule_name: string;
  match_keywords: string[] | null;
  product_ids: string[] | null;
  apply_to_type: string | null;
  is_active: boolean;
  sort_order?: number;
}

interface ProductKeywordRulesPanelProps {
  rules: ProductKeywordRuleItem[];
  manifests: {
    id: string;
    title: string;
    portal_manifest_name: string | null;
    manifest_type: string | null;
  }[];
  manifestTypes: { id: string; name: string }[];
  products: { id: string; name: string; code: string | null }[];
  onSaveRule: (payload: {
    id: string | null;
    rule_name: string;
    keywords_text: string;
    product_ids: string[];
    apply_to_type: string | null;
  }) => Promise<string | void>;
  onDeleteRule: (id: string, ruleName: string) => void;
  onApplyRules: (ruleId?: string, includeInactive?: boolean) => Promise<string | void>;
}

function splitTokens(text: string): string[] {
  const parts = (text || '')
    .split(/[_\-\s:/]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && !/^\d{6,8}$/.test(p));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    if (!seen.has(p.toLowerCase())) {
      seen.add(p.toLowerCase());
      out.push(p);
    }
  }
  return out;
}

function renderHighlighted(text: string, keywords: string[]) {
  const clean = keywords
    .map((k) => k.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (clean.length === 0) return <span>{text}</span>;

  const escaped = clean.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) => {
        const hit = clean.some((k) => k.toLowerCase() === part.toLowerCase());
        return hit ? (
          <mark key={i} className="bg-emerald-200 text-slate-900 font-bold px-0.5 rounded">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

export default function ProductKeywordRulesPanel({
  rules,
  manifests,
  manifestTypes,
  products,
  onSaveRule,
  onDeleteRule,
  onApplyRules,
}: ProductKeywordRulesPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState<string>('');
  const [applyToType, setApplyToType] = useState<string>('ALL');
  const [keywordsText, setKeywordsText] = useState<string>('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');
  const [productPickValue, setProductPickValue] = useState<string>('');

  const [sampleManifestId, setSampleManifestId] = useState<string>('');
  const [highlightedSnippet, setHighlightedSnippet] = useState<string>('');

  const [includeInactiveOnApply, setIncludeInactiveOnApply] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const productLabel = (id: string) => {
    const p = products.find((x) => x.id === id);
    return p ? `${p.name}${p.code ? ` [${p.code}]` : ''}` : 'Unknown Product';
  };

  const resetForm = () => {
    setEditingId(null);
    setRuleName('');
    setApplyToType('ALL');
    setKeywordsText('');
    setSelectedProductIds([]);
    setProductSearch('');
    setProductPickValue('');
    setHighlightedSnippet('');
  };

  const loadIntoForm = (r: ProductKeywordRuleItem) => {
    setEditingId(r.id);
    setRuleName(r.rule_name);
    setApplyToType(r.apply_to_type || 'ALL');
    setKeywordsText((r.match_keywords || []).join(', '));
    setSelectedProductIds(Array.isArray(r.product_ids) ? [...r.product_ids] : []);
    setHighlightedSnippet('');
  };

  const appendKeyword = (kw: string) => {
    const clean = kw.trim();
    if (!clean) return;
    const existing = keywordsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (existing.some((s) => s.toLowerCase() === clean.toLowerCase())) return;
    setKeywordsText([...existing, clean].join(', '));
  };

  const addProductId = (pid: string) => {
    if (!pid) return;
    setSelectedProductIds((prev) => (prev.includes(pid) ? prev : [...prev, pid]));
    setProductPickValue('');
  };

  const removeProductId = (pid: string) => {
    setSelectedProductIds((prev) => prev.filter((x) => x !== pid));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !keywordsText.trim() || selectedProductIds.length === 0) return;
    setSaving(true);
    setLocalNotice(null);
    try {
      const msg = await onSaveRule({
        id: editingId,
        rule_name: ruleName.trim(),
        keywords_text: keywordsText,
        product_ids: selectedProductIds,
        apply_to_type: applyToType === 'ALL' ? null : applyToType,
      });
      resetForm();
      setLocalNotice({
        type: 'ok',
        text: msg || 'Rule saved! Click "Run" to route & attach products now.',
      });
    } catch (err: any) {
      setLocalNotice({ type: 'err', text: err?.message || 'Failed to save rule.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRunApply = async (ruleId?: string) => {
    setApplyingId(ruleId || '__ALL__');
    setLocalNotice(null);
    try {
      const msg = await onApplyRules(ruleId, includeInactiveOnApply);
      if (msg) {
        setLocalNotice({ type: 'ok', text: msg });
      }
    } catch (err: any) {
      setLocalNotice({ type: 'err', text: err?.message || 'Failed to apply product rules.' });
    } finally {
      setApplyingId(null);
    }
  };

  const keywordsArray = keywordsText
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  // Sample manifests: show uncategorized + matching target category
  const scopedSampleManifests =
    applyToType === 'ALL'
      ? manifests
      : manifests.filter((m) => {
          const cur = (m.manifest_type || '').trim().toLowerCase();
          return !cur || cur === applyToType.toLowerCase();
        });
  const sampleOptions = scopedSampleManifests.length > 0 ? scopedSampleManifests : manifests;
  const activeSample =
    sampleOptions.find((m) => m.id === sampleManifestId) || sampleOptions[0] || null;
  const sampleTokens = activeSample
    ? splitTokens(activeSample.portal_manifest_name || activeSample.title)
    : [];

  // Live Match Preview: includes Uncategorized (will auto-route) + already in target category
  const liveMatches = (() => {
    const lowerKws = keywordsArray.map((k) => k.toLowerCase()).filter(Boolean);
    if (lowerKws.length === 0) return [];
    return manifests.filter((m) => {
      if (applyToType !== 'ALL') {
        const cur = (m.manifest_type || '').trim().toLowerCase();
        if (cur && cur !== applyToType.toLowerCase()) {
          return false;
        }
      }
      const txt = `${m.portal_manifest_name || ''} ${m.title || ''}`.toLowerCase();
      return lowerKws.some((kw) => txt.includes(kw));
    });
  })();

  const availableProducts = products.filter((p) => {
    if (selectedProductIds.includes(p.id)) return false;
    if (!productSearch.trim()) return true;
    const q = productSearch.trim().toLowerCase();
    return p.name.toLowerCase().includes(q) || (p.code || '').toLowerCase().includes(q);
  });

  return (
    <div className="space-y-3">
      {/* Section Header */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-emerald-950">
            C. Manifest Name Keyword → Auto-Route Category &amp; Attach Products (General NFI &amp; Dynamic Items)
          </h3>
          <p className="text-xs text-emerald-800 mt-0.5">
            ম্যানিফেস্টের নামের ভেতর নির্দিষ্ট শব্দ (যেমন <code>ToteBag</code>, <code>Tarpaulin</code>,{' '}
            <code>Solar</code>) থাকলেই Uncategorized ম্যানিফেস্ট অটো নির্ধারিত ক্যাটাগরিতে রাউট হবে এবং ওয়্যারহাউজ প্রোডাক্ট যুক্ত হয়ে যাবে।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-emerald-900 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInactiveOnApply}
              onChange={(e) => setIncludeInactiveOnApply(e.target.checked)}
            />
            Include Inactive
          </label>
          <button
            type="button"
            disabled={rules.length === 0 || applyingId !== null}
            onClick={() => handleRunApply()}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-45 shadow-xs"
          >
            {applyingId === '__ALL__'
              ? 'Routing & Attaching...'
              : `⚡ Run All Product Rules (${rules.length})`}
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner inside Section C */}
      {localNotice && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 ${
            localNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          <span>{localNotice.text}</span>
          <button
            type="button"
            onClick={() => setLocalNotice(null)}
            className="opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT (5 cols): Configured Product Keyword Rules */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Configured Product Rules ({rules.length})
              </h4>
              <p className="text-[11px] text-slate-500">
                Routes uncategorized matches &amp; auto-links warehouse products
              </p>
            </div>
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              + New Rule
            </button>
          </div>

          <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
            {rules.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No keyword-to-product rules added yet. Create your first rule on the right.
              </div>
            ) : (
              rules.map((r) => {
                const isEditing = editingId === r.id;
                return (
                  <div
                    key={r.id}
                    className={`p-3.5 space-y-2 text-xs ${
                      isEditing ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-slate-900">{r.rule_name}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                            {r.apply_to_type
                              ? `Route & Attach: ${r.apply_to_type}`
                              : 'All Categories (Attach Only)'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={applyingId !== null}
                          onClick={() => handleRunApply(r.id)}
                          title="Run this rule now"
                          className="text-[11px] font-bold px-2 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-45"
                        >
                          {applyingId === r.id ? '...' : 'Run'}
                        </button>
                        <button
                          type="button"
                          onClick={() => loadIntoForm(r)}
                          className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRule(r.id, r.rule_name)}
                          className="text-[11px] font-semibold px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                        >
                          Del
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500">Keywords:</span>
                      {(r.match_keywords || []).map((kw, ki) => (
                        <span
                          key={ki}
                          className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-mono"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500">Auto Products:</span>
                      {(r.product_ids || []).map((pid, pi) => (
                        <span
                          key={pi}
                          className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold"
                        >
                          {productLabel(pid)}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT (7 cols): Create / Edit Product Keyword Rule Form */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <h4 className="text-sm font-bold text-slate-900">
              {editingId
                ? `Edit Product Keyword Rule: ${ruleName}`
                : '+ Create Manifest Name → Auto-Route & Product Rule'}
            </h4>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-500 hover:text-slate-900 font-semibold"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Rule Label *</label>
                <input
                  type="text"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g., Tote Bag / Tarpaulin / Solar Lamp"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Auto-Route Category (if Uncategorized)
                </label>
                <select
                  value={applyToType}
                  onChange={(e) => setApplyToType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="ALL">All Categories (Attach Product Only)</option>
                  {manifestTypes.map((t) => (
                    <option key={t.id} value={t.name}>
                      Route to &amp; Attach in: {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Manifest Name Keywords (comma-separated) *
                </label>
                <textarea
                  rows={2}
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="e.g., ToteBag, Tote_Bag, Tarpaulin"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                  required
                />
              </div>
            </div>

            {sampleOptions.length > 0 && (
              <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-emerald-950">
                    Interactive Text Extractor (Highlight or Click Word)
                  </span>
                  <select
                    value={activeSample?.id || ''}
                    onChange={(e) => {
                      setSampleManifestId(e.target.value);
                      setHighlightedSnippet('');
                    }}
                    className="text-[11px] px-2.5 py-1 border border-emerald-300 rounded-lg bg-white max-w-xs"
                  >
                    {sampleOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.portal_manifest_name || m.title}
                      </option>
                    ))}
                  </select>
                </div>

                {activeSample && (
                  <>
                    <div
                      onMouseUp={() => {
                        const sel = window.getSelection()?.toString().trim() || '';
                        if (sel) setHighlightedSnippet(sel);
                      }}
                      className="p-2.5 rounded-lg bg-white border border-emerald-200 font-mono text-xs text-slate-900 select-text [overflow-wrap:anywhere]"
                    >
                      {renderHighlighted(
                        activeSample.portal_manifest_name || activeSample.title,
                        keywordsArray
                      )}
                    </div>

                    {highlightedSnippet && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-emerald-900">
                          Selected: <strong className="font-mono">{highlightedSnippet}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            appendKeyword(highlightedSnippet);
                            setHighlightedSnippet('');
                          }}
                          className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                          + Add Highlighted Text
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1">
                      {sampleTokens.map((tok, ti) => (
                        <button
                          key={ti}
                          type="button"
                          onClick={() => appendKeyword(tok)}
                          className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-emerald-300 text-emerald-950 hover:bg-emerald-200 font-mono"
                        >
                          + {tok}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                <div className="pt-2 border-t border-emerald-200">
                  <span className="text-[11px] font-bold text-emerald-950 block mb-1">
                    Live Match Preview: {liveMatches.length} manifest(s) match this rule
                  </span>
                  {liveMatches.length > 0 && (
                    <div className="max-h-24 overflow-y-auto space-y-1 bg-white p-2 rounded-lg border border-emerald-100 text-[11px] font-mono">
                      {liveMatches.slice(0, 12).map((m) => (
                        <div key={m.id} className="[overflow-wrap:anywhere]">
                          {renderHighlighted(m.portal_manifest_name || m.title, keywordsArray)}
                          {!m.manifest_type && applyToType !== 'ALL' && (
                            <span className="ml-1.5 text-[10px] font-sans text-sky-700 font-bold">
                              → {applyToType}
                            </span>
                          )}
                        </div>
                      ))}
                      {liveMatches.length > 12 && (
                        <div className="text-slate-400">+{liveMatches.length - 12} more</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Warehouse Products Picker (Names Only — No Default Qty) */}
            <div className="space-y-2.5">
              <label className="block font-extrabold uppercase text-slate-600 border-b border-slate-200 pb-1">
                Products to Auto-Attach ({selectedProductIds.length}) *
              </label>

              <div className="flex flex-wrap gap-1.5">
                {selectedProductIds.length === 0 ? (
                  <span className="text-[11px] text-slate-400 italic">
                    Select one or more warehouse products below.
                  </span>
                ) : (
                  selectedProductIds.map((pid) => (
                    <span
                      key={pid}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-950 font-semibold"
                    >
                      <span>{productLabel(pid)}</span>
                      <button
                        type="button"
                        onClick={() => removeProductId(pid)}
                        className="text-rose-600 hover:text-rose-800 font-bold leading-none"
                      >
                        ×
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Filter products..."
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white w-40"
                />
                <select
                  value={productPickValue}
                  onChange={(e) => addProductId(e.target.value)}
                  className="px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-semibold flex-1 min-w-[200px]"
                >
                  <option value="">-- Click a Warehouse Product to Add --</option>
                  {availableProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.code ? `[${p.code}]` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={
                  saving ||
                  !ruleName.trim() ||
                  !keywordsText.trim() ||
                  selectedProductIds.length === 0
                }
                className="px-5 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-45"
              >
                {saving
                  ? 'Saving...'
                  : editingId
                  ? 'Update Product Keyword Rule'
                  : 'Save Product Keyword Rule'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}