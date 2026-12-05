'use client';

import React, { useState } from 'react';

export interface GlanceManifest {
  id: string;
  title: string;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  camp_id: string | null;
  distribution_point_id: string | null;
  manifest_type: string | null;
  valid_from: string | null;
  valid_to: string | null;
  effectiveActive: boolean;
  review_status: 'pending_review' | 'approved';
  report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  mappedItems: {
    id?: string;
    product_id: string;
    report_column_header?: string;
  }[];
}

interface CategoryGlanceBoardProps {
  manifests: GlanceManifest[];
  manifestTypes: {
    id: string;
    name: string;
    default_report_category: string;
  }[];
  products: {
    id: string;
    name: string;
    code: string | null;
  }[];
  dps: { id: string; name: string }[];
  sites: { id: string; site_name: string }[];
  periodLabel: string;
  onMoveCategory: (manifestId: string, targetTypeName: string | null) => Promise<void>;
  onQuickAddProduct: (manifestId: string, productId: string) => Promise<void>;
  onQuickRemoveProduct: (itemId: string) => Promise<void>;
  onOpenEditModal: (manifestId: string) => void;
  onOpenDeleteModal: (manifestId: string, title: string) => void;
  onQuickApprove: (manifestId: string) => Promise<void>;
}

const ALL_CATEGORIES = '__ALL__';
const UNCATEGORIZED = 'UNCATEGORIZED';

export default function CategoryGlanceBoard({
  manifests,
  manifestTypes,
  products,
  dps,
  sites,
  periodLabel,
  onMoveCategory,
  onQuickAddProduct,
  onQuickRemoveProduct,
  onOpenEditModal,
  onOpenDeleteModal,
  onQuickApprove,
}: CategoryGlanceBoardProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORIES);
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [onlyEmptyProducts, setOnlyEmptyProducts] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Collapsible product rows (collapsed by default)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  // Inline quick-add product state per manifest
  const [addSearchByManifest, setAddSearchByManifest] = useState<Record<string, string>>({});
  const [addProductByManifest, setAddProductByManifest] = useState<Record<string, string>>({});
  const [busyManifestId, setBusyManifestId] = useState<string | null>(null);

  // Drag & Drop State
  const [draggingManifestId, setDraggingManifestId] = useState<string | null>(null);
  const [dropHoverCategory, setDropHoverCategory] = useState<string | null>(null);

  const dpName = (id: string | null) =>
    id ? dps.find((d) => d.id === id)?.name || 'Unassigned DP' : 'Unassigned DP';
  const siteName = (id: string | null) =>
    id ? sites.find((s) => s.id === id)?.site_name || 'Manual' : 'Manual';
  const productName = (id: string) => {
    const p = products.find((x) => x.id === id);
    return p ? `${p.name}${p.code ? ` [${p.code}]` : ''}` : 'Unknown Product';
  };

  // Base list respecting Active/Inactive toggle
  const statusScoped = showInactive ? manifests : manifests.filter((m) => m.effectiveActive);

  // Build category list (Configured types + any legacy type names present in manifests)
  const configuredNamesLower = new Set(manifestTypes.map((t) => t.name.trim().toLowerCase()));
  const extraLegacyTypes = Array.from(
    new Set(
      manifests
        .map((m) => (m.manifest_type || '').trim())
        .filter((name) => name && !configuredNamesLower.has(name.toLowerCase()))
    )
  );

  const categoryEntries = [
    ...manifestTypes.map((t) => ({ key: t.name, label: t.name, isLegacy: false })),
    ...extraLegacyTypes.map((name) => ({ key: name, label: `${name} (Legacy)`, isLegacy: true })),
  ];

  const countForCategory = (catKey: string) => {
    if (catKey === ALL_CATEGORIES) return statusScoped.length;
    if (catKey === UNCATEGORIZED) return statusScoped.filter((m) => !m.manifest_type?.trim()).length;
    return statusScoped.filter(
      (m) => (m.manifest_type || '').trim().toLowerCase() === catKey.toLowerCase()
    ).length;
  };

  const emptyCountForCategory = (catKey: string) => {
    const list =
      catKey === ALL_CATEGORIES
        ? statusScoped
        : catKey === UNCATEGORIZED
        ? statusScoped.filter((m) => !m.manifest_type?.trim())
        : statusScoped.filter(
            (m) => (m.manifest_type || '').trim().toLowerCase() === catKey.toLowerCase()
          );
    return list.filter((m) => m.mappedItems.length === 0).length;
  };

  const visibleManifests = statusScoped.filter((m) => {
    if (selectedCategory === UNCATEGORIZED) {
      if (m.manifest_type?.trim()) return false;
    } else if (selectedCategory !== ALL_CATEGORIES) {
      if ((m.manifest_type || '').trim().toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }
    }

    if (dpFilter === 'UNASSIGNED' && m.distribution_point_id) return false;
    if (dpFilter !== 'ALL' && dpFilter !== 'UNASSIGNED' && m.distribution_point_id !== dpFilter) {
      return false;
    }

    if (onlyEmptyProducts && m.mappedItems.length > 0) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const prodMatch = m.mappedItems.some((it) =>
        productName(it.product_id).toLowerCase().includes(q)
      );
      const hit =
        (m.title || '').toLowerCase().includes(q) ||
        (m.manifest_type || '').toLowerCase().includes(q) ||
        dpName(m.distribution_point_id).toLowerCase().includes(q) ||
        prodMatch;
      if (!hit) return false;
    }

    return true;
  });

  const handleDropOnCategory = async (targetCatKey: string) => {
    const mId = draggingManifestId;
    setDraggingManifestId(null);
    setDropHoverCategory(null);
    if (!mId || targetCatKey === ALL_CATEGORIES) return;

    const targetName = targetCatKey === UNCATEGORIZED ? null : targetCatKey;
    const current = manifests.find((m) => m.id === mId);
    if (
      current &&
      (current.manifest_type || null)?.toLowerCase() === (targetName || null)?.toLowerCase()
    ) {
      return;
    }

    setBusyManifestId(mId);
    try {
      await onMoveCategory(mId, targetName);
    } finally {
      setBusyManifestId(null);
    }
  };

  const handleAddProduct = async (manifestId: string) => {
    const productId = addProductByManifest[manifestId];
    if (!productId) return;
    setBusyManifestId(manifestId);
    try {
      await onQuickAddProduct(manifestId, productId);
      setAddProductByManifest((prev) => ({ ...prev, [manifestId]: '' }));
    } finally {
      setBusyManifestId(null);
    }
  };

  const handleRemoveProduct = async (manifestId: string, itemId?: string) => {
    if (!itemId) return;
    setBusyManifestId(manifestId);
    try {
      await onQuickRemoveProduct(itemId);
    } finally {
      setBusyManifestId(null);
    }
  };

  const allExpanded =
    visibleManifests.length > 0 && visibleManifests.every((m) => expandedIds[m.id]);

  const toggleExpandAll = () => {
    const next: Record<string, boolean> = {};
    if (!allExpanded) {
      for (const m of visibleManifests) next[m.id] = true;
    }
    setExpandedIds(next);
  };

  return (
    <div className="space-y-3">
      {/* Compact Instruction Banner */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-indigo-950">
          At-a-Glance Category Board ({periodLabel}) — ডান পাশের যেকোনো ম্যানিফেস্ট <strong>Drag &amp; Drop</strong> করে বাম পাশের অন্য ক্যাটাগরিতে নিলেই ক্যাটাগরি বদলে যাবে। প্রোডাক্ট দেখতে বা অ্যাড করতে রো-এর <strong>Products ▸</strong> বাটনে ক্লিক করুন।
        </span>
        <span className="text-[11px] font-bold text-indigo-700">
          {visibleManifests.length} manifest(s) shown
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (3 cols): Category Sidebar + Drop Targets */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm lg:sticky lg:top-4">
          <div className="px-3.5 py-3 bg-slate-900 text-white">
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Manifest Categories
            </h3>
            <p className="text-[10px] text-slate-300 mt-0.5">
              Click to filter • Drop manifest here to re-route
            </p>
          </div>

          <div className="divide-y divide-slate-100 max-h-[72vh] overflow-y-auto text-xs">
            {/* All Categories */}
            <button
              type="button"
              onClick={() => setSelectedCategory(ALL_CATEGORIES)}
              className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition ${
                selectedCategory === ALL_CATEGORIES
                  ? 'bg-slate-900 text-white font-bold'
                  : 'hover:bg-slate-50 text-slate-800 font-semibold'
              }`}
            >
              <span>All Categories</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                  selectedCategory === ALL_CATEGORIES
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {countForCategory(ALL_CATEGORIES)}
              </span>
            </button>

            {/* Uncategorized Drop Target */}
            <button
              type="button"
              onClick={() => setSelectedCategory(UNCATEGORIZED)}
              onDragOver={(e) => {
                e.preventDefault();
                setDropHoverCategory(UNCATEGORIZED);
              }}
              onDragLeave={() => setDropHoverCategory(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnCategory(UNCATEGORIZED);
              }}
              className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition ${
                dropHoverCategory === UNCATEGORIZED
                  ? 'bg-amber-100 ring-2 ring-inset ring-amber-500 text-amber-950 font-extrabold'
                  : selectedCategory === UNCATEGORIZED
                  ? 'bg-rose-600 text-white font-bold'
                  : 'hover:bg-rose-50/70 text-rose-800 font-semibold'
              }`}
            >
              <span className="truncate">⚠ Uncategorized</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                  selectedCategory === UNCATEGORIZED
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {countForCategory(UNCATEGORIZED)}
              </span>
            </button>

            {/* Configured & Legacy Manifest Categories (Drop Targets) */}
            {categoryEntries.map((cat) => {
              const cnt = countForCategory(cat.key);
              const emptyCnt = emptyCountForCategory(cat.key);
              const isSelected = selectedCategory === cat.key;
              const isHover = dropHoverCategory === cat.key;

              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setSelectedCategory(cat.key)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropHoverCategory(cat.key);
                  }}
                  onDragLeave={() => setDropHoverCategory(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnCategory(cat.key);
                  }}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition ${
                    isHover
                      ? 'bg-indigo-100 ring-2 ring-inset ring-indigo-600 text-indigo-950 font-extrabold'
                      : isSelected
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'hover:bg-slate-50 text-slate-800 font-semibold'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{cat.label}</div>
                    {isHover && (
                      <span className="text-[10px] text-indigo-700 font-bold block">
                        Drop here to move →
                      </span>
                    )}
                    {!isHover && emptyCnt > 0 && (
                      <span
                        className={`text-[10px] block ${
                          isSelected ? 'text-amber-200' : 'text-rose-600'
                        }`}
                      >
                        {emptyCnt} without product
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN (9 cols): Compact Serial Manifest List with Collapsible Products */}
        <div className="lg:col-span-9 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          {/* Toolbar */}
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search manifest, DP, or product..."
                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white flex-1 min-w-[180px]"
              />
              <select
                value={dpFilter}
                onChange={(e) => setDpFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="ALL">All DPs</option>
                {dps.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name}
                  </option>
                ))}
                <option value="UNASSIGNED">⚠ Unassigned DP</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={onlyEmptyProducts}
                  onChange={(e) => setOnlyEmptyProducts(e.target.checked)}
                />
                No Products Only
              </label>
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
                Show Inactive
              </label>
              <button
                type="button"
                onClick={toggleExpandAll}
                className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-100"
              >
                {allExpanded ? 'Collapse All Products' : 'Expand All Products'}
              </button>
            </div>
          </div>

          {/* Compact Manifest Rows */}
          {visibleManifests.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No manifests in this category for {periodLabel}. Toggle &ldquo;Show Inactive&rdquo; or drag a manifest here from another category.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleManifests.map((m, idx) => {
                const isExpanded = Boolean(expandedIds[m.id]);
                const isBusy = busyManifestId === m.id;
                const prodCount = m.mappedItems.length;
                const searchStr = (addSearchByManifest[m.id] || '').trim().toLowerCase();
                const attachedIds = new Set(m.mappedItems.map((it) => it.product_id));
                const availableProducts = products.filter(
                  (p) =>
                    !attachedIds.has(p.id) &&
                    (!searchStr ||
                      p.name.toLowerCase().includes(searchStr) ||
                      (p.code || '').toLowerCase().includes(searchStr))
                );

                return (
                  <div
                    key={m.id}
                    draggable
                    onDragStart={() => setDraggingManifestId(m.id)}
                    onDragEnd={() => {
                      setDraggingManifestId(null);
                      setDropHoverCategory(null);
                    }}
                    className={`transition ${
                      draggingManifestId === m.id
                        ? 'opacity-45 bg-indigo-50'
                        : !m.effectiveActive
                        ? 'bg-slate-50/80'
                        : 'bg-white hover:bg-slate-50/60'
                    }`}
                  >
                    {/* Main Compact Row */}
                    <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className="text-slate-400 hover:text-indigo-600 cursor-grab active:cursor-grabbing select-none font-bold px-0.5"
                          title="Drag to any category on the left"
                        >
                          ☰
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 w-6 shrink-0">
                          {idx + 1}.
                        </span>

                        {/* Active/Inactive dot + Portal + Category */}
                        <span
                          className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                            m.effectiveActive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-400 text-white'
                          }`}
                        >
                          {m.effectiveActive ? 'ACT' : 'INACT'}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-white shrink-0">
                          {siteName(m.portal_site_id)}
                        </span>

                        {/* Manifest Name & Compact Sub-meta */}
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 truncate" title={m.title}>
                            {m.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-500">
                            <span className="font-semibold text-indigo-700">
                              {dpName(m.distribution_point_id)}
                            </span>
                            <span
                              className={`font-semibold ${
                                m.manifest_type ? 'text-sky-700' : 'text-rose-600'
                              }`}
                            >
                              Cat: {m.manifest_type || 'Uncategorized'}
                            </span>
                            <span>
                              {m.valid_from || '?'} → {m.valid_to || '?'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right Controls: Collapsible Products Button + Quick Category + Edit + Del */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {/* Collapsible Products Toggle */}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                          }
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition flex items-center gap-1 ${
                            prodCount === 0
                              ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                              : isExpanded
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          <span>
                            {prodCount === 0
                              ? '⚠ 0 Products'
                              : `${prodCount} Product${prodCount > 1 ? 's' : ''}`}
                          </span>
                          <span>{isExpanded ? '▾' : '▸'}</span>
                        </button>

                        {/* Quick Mobile-Friendly Category Dropdown */}
                        <select
                          value={m.manifest_type || UNCATEGORIZED}
                          disabled={isBusy}
                          onChange={(e) => {
                            const val = e.target.value;
                            onMoveCategory(m.id, val === UNCATEGORIZED ? null : val);
                          }}
                          title="Quick switch category"
                          className="text-[11px] font-semibold px-2 py-1 rounded-lg border border-slate-300 bg-white max-w-[130px]"
                        >
                          <option value={UNCATEGORIZED}>Uncategorized</option>
                          {manifestTypes.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name}
                            </option>
                          ))}
                        </select>

                        {m.review_status === 'pending_review' && (
                          <button
                            type="button"
                            onClick={() => onQuickApprove(m.id)}
                            className="text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                            title="Approve manifest"
                          >
                            ✓
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenEditModal(m.id)}
                          className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDeleteModal(m.id, m.title)}
                          className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        >
                          Del
                        </button>
                      </div>
                    </div>

                    {/* COLLAPSIBLE PRODUCTS PANEL (Names Only — No Default Qty Needed) */}
                    {isExpanded && (
                      <div className="px-4 py-3 bg-indigo-50/40 border-t border-indigo-100 space-y-2.5 text-xs">
                        {/* Attached Product Chips */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-extrabold text-slate-600 mr-1">
                            Attached Products:
                          </span>
                          {m.mappedItems.length === 0 ? (
                            <span className="text-[11px] text-rose-600 font-semibold italic">
                              No products attached yet — pick a product below to attach.
                            </span>
                          ) : (
                            m.mappedItems.map((it, pi) => (
                              <span
                                key={it.id || pi}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-slate-900 font-semibold shadow-2xs"
                              >
                                <span>{productName(it.product_id)}</span>
                                {it.id && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRemoveProduct(m.id, it.id)}
                                    title="Remove product from this manifest"
                                    className="text-rose-500 hover:text-rose-700 font-bold leading-none pl-0.5"
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            ))
                          )}
                        </div>

                        {/* Quick Inline Add Product Bar (No Qty Input) */}
                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-indigo-100/80">
                          <input
                            type="text"
                            value={addSearchByManifest[m.id] || ''}
                            onChange={(e) =>
                              setAddSearchByManifest((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            placeholder="Filter products..."
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs w-40"
                          />
                          <select
                            value={addProductByManifest[m.id] || ''}
                            onChange={(e) =>
                              setAddProductByManifest((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1.5 border border-indigo-300 rounded-lg bg-white text-xs font-semibold flex-1 min-w-[200px]"
                          >
                            <option value="">-- Select Warehouse Product to Add --</option>
                            {availableProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} {p.code ? `[${p.code}]` : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy || !addProductByManifest[m.id]}
                            onClick={() => handleAddProduct(m.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-40"
                          >
                            {isBusy ? 'Saving...' : '+ Add Product'}
                          </button>
                        </div>
                      </div>
                    )}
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