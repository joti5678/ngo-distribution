'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Loader2,
  MessageSquareText,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_PRODUCT_CUBES,
  ALL_SECTION_CUBES,
  DEFAULT_WHATSAPP_TEMPLATES,
  ItemHhCondition,
  PRODUCT_CUBE_META,
  SECTION_CUBE_META,
  WhatsAppButtonColor,
  WhatsAppGroupMode,
  WhatsAppProductCube,
  WhatsAppSectionCube,
  WhatsAppTemplateConfig,
  buildWhatsAppMessageFromTemplate,
} from '@/lib/whatsappBuilder';

const BUTTON_COLOR_OPTIONS: { key: WhatsAppButtonColor; label: string; dot: string }[] = [
  { key: 'emerald', label: 'Emerald', dot: 'bg-emerald-500' },
  { key: 'indigo', label: 'Indigo', dot: 'bg-indigo-500' },
  { key: 'sky', label: 'Sky', dot: 'bg-sky-500' },
  { key: 'amber', label: 'Amber', dot: 'bg-amber-500' },
  { key: 'violet', label: 'Violet', dot: 'bg-violet-500' },
  { key: 'slate', label: 'Clean White', dot: 'bg-slate-500' },
];

const SAMPLE_PREVIEW_GROUPS = [
  {
    dpName: 'Camp 04 EXT. NFI & LPG DP',
    blocks: [
      {
        distribution_point_id: 'sample_dp',
        stream_type: 'LPG' as const,
        title: 'CXB: Camp 04Ext LPG Distribution',
        total_hh: '55',
        products: [{ product_id: 'p1', quantity: 55, item_hh: 55 }],
      },
      {
        distribution_point_id: 'sample_dp',
        stream_type: 'LPG' as const,
        title: 'Camp-4X_LPGINI_20261207',
        total_hh: '56',
        products: [
          { product_id: 'p2', quantity: 22, item_hh: 22 },
          { product_id: 'p3', quantity: 23, item_hh: 23 },
          { product_id: 'p4', quantity: 56, item_hh: 56 },
        ],
      },
      {
        distribution_point_id: 'sample_dp',
        stream_type: 'NFI' as const,
        title: 'Camp-04_Ext_ToteBag_20261101',
        total_hh: '25',
        products: [{ product_id: 'p5', quantity: 25, item_hh: 25 }],
      },
    ],
  },
];

const SAMPLE_PRODUCT_META: Record<string, { name: string; code: string; unit_type: string }> = {
  p1: { name: 'LPG Refill', code: 'LPG1', unit_type: 'cyl' },
  p2: { name: 'LPG Initial', code: 'LPG2', unit_type: 'set' },
  p3: { name: 'JTS Stove / Gas Stove', code: '0421', unit_type: 'pcs' },
  p4: { name: 'Hose Pipe', code: '2303', unit_type: 'pcs' },
  p5: { name: 'Eco Friendly Tote Bag with Zipper', code: 'TB01', unit_type: 'pcs' },
};

export default function WhatsAppBuilderModal({
  open,
  templates,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  templates: WhatsAppTemplateConfig[];
  saving: boolean;
  onClose: () => void;
  onSave: (nextTemplates: WhatsAppTemplateConfig[]) => Promise<void>;
}) {
  const [draftList, setDraftList] = useState<WhatsAppTemplateConfig[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [dragSectionIdx, setDragSectionIdx] = useState<number | null>(null);
  const [dragProductIdx, setDragProductIdx] = useState<number | null>(null);
  const [copiedPreview, setCopiedPreview] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      const cloned = (templates.length > 0 ? templates : DEFAULT_WHATSAPP_TEMPLATES).map((t) => ({
        ...t,
        sectionOrder: [...t.sectionOrder],
        productCubes: [...t.productCubes],
      }));
      setDraftList(cloned);
      setSelectedId(cloned[0]?.id || '');
      setCopiedPreview(false);
    }
  }, [open, templates]);

  const activeTemplate = useMemo(
    () => draftList.find((t) => t.id === selectedId) || draftList[0] || null,
    [draftList, selectedId]
  );

  const updateActive = (patch: Partial<WhatsAppTemplateConfig>) => {
    if (!activeTemplate) return;
    setDraftList((prev) =>
      prev.map((t) => (t.id === activeTemplate.id ? { ...t, ...patch } : t))
    );
  };

  const handleAddTemplate = () => {
    if (draftList.length >= 6) return;
    const newId = `wa_custom_${Date.now().toString(36)}`;
    const newTpl: WhatsAppTemplateConfig = {
      id: newId,
      buttonLabel: `Custom WA ${draftList.length + 1}`,
      buttonColor: 'sky',
      enabled: true,
      headerTitle: '*Daily Distribution Report*',
      includeStreamInTitle: true,
      sectionOrder: ['title', 'dp', 'date', 'body', 'grand_total', 'remarks'],
      groupBy: 'stream',
      showStreamTag: true,
      showManifestTitle: true,
      showManifestHh: true,
      manifestHhLabel: 'Manifest HH:',
      productPrefix: '   - ',
      productCubes: ['serial', 'product_name', 'qty', 'item_hh'],
      itemHhCondition: 'always',
      itemHhPrefix: ' | HH: ',
      showStreamSubtotal: false,
      customFooter: '',
    };
    setDraftList((prev) => [...prev, newTpl]);
    setSelectedId(newId);
  };

  const handleDeleteTemplate = (id: string) => {
    if (draftList.length <= 1) return;
    const remaining = draftList.filter((t) => t.id !== id);
    setDraftList(remaining);
    if (selectedId === id) {
      setSelectedId(remaining[0]?.id || '');
    }
  };

  const handleResetDefaults = () => {
    const cloned = DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({
      ...t,
      sectionOrder: [...t.sectionOrder],
      productCubes: [...t.productCubes],
    }));
    setDraftList(cloned);
    setSelectedId(cloned[0]?.id || '');
  };

  // Section Cube helpers
  const toggleSectionCube = (cube: WhatsAppSectionCube) => {
    if (!activeTemplate) return;
    const exists = activeTemplate.sectionOrder.includes(cube);
    if (exists) {
      if (activeTemplate.sectionOrder.length <= 1) return;
      updateActive({
        sectionOrder: activeTemplate.sectionOrder.filter((c) => c !== cube),
      });
    } else {
      updateActive({
        sectionOrder: [...activeTemplate.sectionOrder, cube],
      });
    }
  };

  const moveSectionCube = (fromIdx: number, toIdx: number) => {
    if (!activeTemplate) return;
    if (toIdx < 0 || toIdx >= activeTemplate.sectionOrder.length || fromIdx === toIdx) return;
    const next = [...activeTemplate.sectionOrder];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    updateActive({ sectionOrder: next });
  };

  // Product Line Cube helpers
  const toggleProductCube = (cube: WhatsAppProductCube) => {
    if (!activeTemplate) return;
    const exists = activeTemplate.productCubes.includes(cube);
    if (exists) {
      if (activeTemplate.productCubes.length <= 1) return;
      updateActive({
        productCubes: activeTemplate.productCubes.filter((c) => c !== cube),
      });
    } else {
      updateActive({
        productCubes: [...activeTemplate.productCubes, cube],
      });
    }
  };

  const moveProductCube = (fromIdx: number, toIdx: number) => {
    if (!activeTemplate) return;
    if (toIdx < 0 || toIdx >= activeTemplate.productCubes.length || fromIdx === toIdx) return;
    const next = [...activeTemplate.productCubes];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    updateActive({ productCubes: next });
  };

  const livePreviewText = useMemo(() => {
    if (!activeTemplate) return '';
    return buildWhatsAppMessageFromTemplate(activeTemplate, {
      streamFilter: 'ALL',
      dpHeaderLabel: 'Camp 04 EXT. NFI & LPG DP',
      formattedDate: '13/12/2026',
      isAllDpsMode: false,
      dpGroups: SAMPLE_PREVIEW_GROUPS,
      getProductMeta: (pid) => SAMPLE_PRODUCT_META[pid] || { name: 'Sample Item' },
      remarks: 'All distributions completed smoothly.',
    });
  }, [activeTemplate]);

  const handleCopyPreview = async () => {
    try {
      await navigator.clipboard.writeText(livePreviewText);
      setCopiedPreview(true);
      setTimeout(() => setCopiedPreview(false), 1800);
    } catch {
      // ignore
    }
  };

  if (!open || !activeTemplate) return null;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white w-full max-w-6xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0">
              <MessageSquareText size={20} />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black truncate">
                Dynamic WhatsApp Copy Cube Builder
              </h3>
              <p className="text-[11px] text-emerald-200/85 font-semibold truncate">
                Drag &amp; drop cubes, rename buttons &amp; customize fields — saved globally for
                both report pages
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-emerald-100 cursor-pointer"
              title="Restore default Summary & EOD templates"
            >
              <RotateCcw size={12} />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Template Selector Tabs Bar */}
        <div className="px-5 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {draftList.map((t) => {
              const isSelected = t.id === activeTemplate.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-black border-2 transition cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      t.enabled ? 'bg-emerald-400' : 'bg-rose-400'
                    }`}
                  />
                  <span>{t.buttonLabel || 'Untitled'}</span>
                </button>
              );
            })}

            {draftList.length < 6 && (
              <button
                type="button"
                onClick={handleAddTemplate}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-2xs cursor-pointer"
              >
                <Plus size={13} />
                <span>Add Button</span>
              </button>
            )}
          </div>

          {draftList.length > 1 && (
            <button
              type="button"
              onClick={() => handleDeleteTemplate(activeTemplate.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-extrabold cursor-pointer"
            >
              <Trash2 size={12} />
              <span>Delete Button</span>
            </button>
          )}
        </div>

        {/* Main 2-Column Split: LEFT Cube Builder Controls | RIGHT Live WhatsApp Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 custom-scrollbar text-xs">
          {/* LEFT: Builder Controls (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {/* 1. Button Identity & Visibility */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                  1. Button Name, Color &amp; Mode
                </h4>
                <label className="inline-flex items-center gap-2 cursor-pointer font-extrabold text-slate-800">
                  <input
                    type="checkbox"
                    checked={activeTemplate.enabled}
                    onChange={(e) => updateActive({ enabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span>Show Button on Report Pages</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Button Name *
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.buttonLabel}
                    onChange={(e) => updateActive({ buttonLabel: e.target.value })}
                    placeholder="e.g. WhatsApp Summary"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-bold text-slate-900 outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Button Theme Color
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {BUTTON_COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => updateActive({ buttonColor: c.key })}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                          activeTemplate.buttonColor === c.key
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${c.dot}`} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Grouping Strategy */}
              <div className="pt-2 border-t border-slate-200/80 space-y-2">
                <label className="block text-[10px] font-black uppercase text-slate-500">
                  Grouping Strategy
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        key: 'stream',
                        title: 'By Stream (Summary)',
                        desc: 'Group LPG & NFI totals',
                      },
                      {
                        key: 'manifest',
                        title: 'By Manifest (EOD)',
                        desc: 'List each manifest separately',
                      },
                      {
                        key: 'flat',
                        title: 'Flat Product List',
                        desc: 'Compact list, no group header',
                      },
                    ] as { key: WhatsAppGroupMode; title: string; desc: string }[]
                  ).map((gm) => (
                    <button
                      key={gm.key}
                      type="button"
                      onClick={() => updateActive({ groupBy: gm.key })}
                      className={`p-2.5 rounded-xl border-2 text-left transition cursor-pointer ${
                        activeTemplate.groupBy === gm.key
                          ? 'bg-emerald-50 border-emerald-600'
                          : 'bg-white border-slate-200 hover:border-emerald-300'
                      }`}
                    >
                      <p className="font-black text-slate-900 text-[11px]">{gm.title}</p>
                      <p className="text-[10px] text-slate-500 font-semibold mt-0.5">{gm.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. DRAG & DROP MESSAGE SECTION CUBE BUILDER */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                  2. Message Structure Cubes (Drag to Reorder)
                </h4>
                <span className="text-[10px] font-bold text-slate-500">
                  Drag cubes or use arrows
                </span>
              </div>

              {/* Active Draggable Section Cubes */}
              <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-white border-2 border-dashed border-indigo-200 min-h-[54px]">
                {activeTemplate.sectionOrder.map((cube, idx) => {
                  const meta = SECTION_CUBE_META[cube];
                  return (
                    <div
                      key={cube}
                      draggable
                      onDragStart={() => setDragSectionIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragSectionIdx !== null) moveSectionCube(dragSectionIdx, idx);
                        setDragSectionIdx(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border-2 font-black text-[11px] shadow-2xs cursor-grab active:cursor-grabbing select-none ${meta.colorClass}`}
                    >
                      <GripVertical size={12} className="opacity-60" />
                      <span>{meta.label}</span>
                      <div className="inline-flex items-center gap-0.5 ml-1">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => moveSectionCube(idx, idx - 1)}
                            className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            title="Move left"
                          >
                            <ChevronLeft size={11} />
                          </button>
                        )}
                        {idx < activeTemplate.sectionOrder.length - 1 && (
                          <button
                            type="button"
                            onClick={() => moveSectionCube(idx, idx + 1)}
                            className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            title="Move right"
                          >
                            <ChevronRight size={11} />
                          </button>
                        )}
                        {activeTemplate.sectionOrder.length > 1 && (
                          <button
                            type="button"
                            onClick={() => toggleSectionCube(cube)}
                            className="p-0.5 rounded hover:bg-rose-500 hover:text-white cursor-pointer"
                            title="Remove cube"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Inactive Section Cubes Palette */}
              {ALL_SECTION_CUBES.some((c) => !activeTemplate.sectionOrder.includes(c)) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-500 mr-1">+ Add Block:</span>
                  {ALL_SECTION_CUBES.filter(
                    (c) => !activeTemplate.sectionOrder.includes(c)
                  ).map((cube) => (
                    <button
                      key={cube}
                      type="button"
                      onClick={() => toggleSectionCube(cube)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-indigo-400 hover:bg-indigo-50 text-[10.5px] font-bold text-slate-700 cursor-pointer"
                    >
                      <Plus size={11} />
                      <span>{SECTION_CUBE_META[cube].label}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Title & Footer text inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Header Title Text
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.headerTitle}
                    onChange={(e) => updateActive({ headerTitle: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-300 font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                  <label className="inline-flex items-center gap-1.5 mt-1.5 cursor-pointer text-[10.5px] font-bold text-slate-600">
                    <input
                      type="checkbox"
                      checked={activeTemplate.includeStreamInTitle}
                      onChange={(e) => updateActive({ includeStreamInTitle: e.target.checked })}
                      className="accent-indigo-600"
                    />
                    <span>Append (LPG &amp; NFI) automatically</span>
                  </label>
                </div>

                {activeTemplate.sectionOrder.includes('custom_footer') && (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Custom Footer Text
                    </label>
                    <input
                      type="text"
                      value={activeTemplate.customFooter}
                      onChange={(e) => updateActive({ customFooter: e.target.value })}
                      placeholder="e.g. Submitted via ACTED DP Portal"
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-300 font-bold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 3. DRAG & DROP SINGLE PRODUCT LINE CUBE BUILDER + MANIFEST HH CONTROLS */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                  3. Single Product Line Cubes (Drag to Arrange)
                </h4>
                <span className="text-[10px] font-bold text-emerald-700">
                  Controls Qty, Single Product HH, Serial, Code...
                </span>
              </div>

              {/* Active Product Line Cubes */}
              <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-white border-2 border-dashed border-emerald-300 min-h-[54px]">
                {activeTemplate.productCubes.map((cube, idx) => {
                  const meta = PRODUCT_CUBE_META[cube];
                  return (
                    <div
                      key={cube}
                      draggable
                      onDragStart={() => setDragProductIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragProductIdx !== null) moveProductCube(dragProductIdx, idx);
                        setDragProductIdx(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border-2 font-black text-[11px] shadow-2xs cursor-grab active:cursor-grabbing select-none ${meta.colorClass}`}
                    >
                      <GripVertical size={12} className="opacity-60" />
                      <span>{meta.label}</span>
                      <span className="text-[9.5px] opacity-70 font-mono">({meta.example})</span>
                      <div className="inline-flex items-center gap-0.5 ml-0.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => moveProductCube(idx, idx - 1)}
                            className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                          >
                            <ChevronLeft size={11} />
                          </button>
                        )}
                        {idx < activeTemplate.productCubes.length - 1 && (
                          <button
                            type="button"
                            onClick={() => moveProductCube(idx, idx + 1)}
                            className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                          >
                            <ChevronRight size={11} />
                          </button>
                        )}
                        {activeTemplate.productCubes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => toggleProductCube(cube)}
                            className="p-0.5 rounded hover:bg-rose-500 hover:text-white cursor-pointer"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Available Product Cubes Palette */}
              {ALL_PRODUCT_CUBES.some((c) => !activeTemplate.productCubes.includes(c)) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-500 mr-1">+ Add Cube:</span>
                  {ALL_PRODUCT_CUBES.filter(
                    (c) => !activeTemplate.productCubes.includes(c)
                  ).map((cube) => (
                    <button
                      key={cube}
                      type="button"
                      onClick={() => toggleProductCube(cube)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-emerald-400 hover:bg-emerald-50 text-[10.5px] font-bold text-slate-700 cursor-pointer"
                    >
                      <Plus size={11} />
                      <span>{PRODUCT_CUBE_META[cube].label}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Manifest HH & Single Product HH Fine-Tuning */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Single Product HH Rule
                  </label>
                  <select
                    value={activeTemplate.itemHhCondition}
                    onChange={(e) =>
                      updateActive({ itemHhCondition: e.target.value as ItemHhCondition })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-xs cursor-pointer"
                  >
                    <option value="always">Always Show HH</option>
                    <option value="when_diff">Only if HH ≠ Qty</option>
                    <option value="never">Hide Item HH</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Item HH Separator
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.itemHhPrefix}
                    onChange={(e) => updateActive({ itemHhPrefix: e.target.value })}
                    placeholder=" | HH: "
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-mono font-bold text-xs outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Manifest HH Label
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.manifestHhLabel}
                    onChange={(e) => updateActive({ manifestHhLabel: e.target.value })}
                    placeholder="Manifest HH:"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-[11px] font-bold text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeTemplate.showManifestHh}
                    onChange={(e) => updateActive({ showManifestHh: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  <span>Show Manifest HH</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeTemplate.showStreamTag}
                    onChange={(e) => updateActive({ showStreamTag: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  <span>Show Stream Header / Tag (LPG / NFI)</span>
                </label>

                {activeTemplate.groupBy === 'manifest' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeTemplate.showManifestTitle}
                      onChange={(e) => updateActive({ showManifestTitle: e.target.checked })}
                      className="accent-emerald-600"
                    />
                    <span>Show Manifest Title</span>
                  </label>
                )}

                {activeTemplate.groupBy === 'stream' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeTemplate.showStreamSubtotal}
                      onChange={(e) => updateActive({ showStreamSubtotal: e.target.checked })}
                      className="accent-emerald-600"
                    />
                    <span>Show LPG/NFI Subtotal Line</span>
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Live WhatsApp Chat Bubble Preview (5 cols) */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="rounded-2xl overflow-hidden border-2 border-emerald-300 shadow-sm flex flex-col flex-1 bg-[#e5ddd5]">
              <div className="px-4 py-2.5 bg-[#075e54] text-white flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-black">Live WhatsApp Preview</p>
                  <p className="text-[10px] text-emerald-200">
                    Button: {activeTemplate.buttonLabel || 'Untitled'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPreview}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10.5px] font-bold cursor-pointer"
                >
                  <Copy size={11} />
                  <span>{copiedPreview ? 'Copied!' : 'Test Copy'}</span>
                </button>
              </div>

              <div className="p-4 flex-1 overflow-y-auto">
                <div className="bg-[#dcf8c6] text-slate-900 rounded-2xl rounded-tl-none p-3.5 shadow-sm border border-emerald-200/80 whitespace-pre-wrap font-sans text-[12px] leading-relaxed break-words">
                  {livePreviewText || '(Empty template — add cubes on the left)'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-500">
            {draftList.filter((t) => t.enabled).length} active button(s) will appear on both report
            pages.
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
              onClick={() => onSave(draftList)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{saving ? 'Saving...' : 'Save Templates for Both Pages'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}