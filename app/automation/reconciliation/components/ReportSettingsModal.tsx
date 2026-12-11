'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Check,
  CheckCircle2,
  Columns,
  EyeOff,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ColumnGroupId,
  CustomFormulaColumn,
  GROUP_META,
  PartnerLite,
  ReconciliationColumnDef,
  ReconciliationRow,
  ReportSettingsConfig,
  SavedPresetRecord,
  computeRowAllNumericValues,
  evaluateSafeFormula,
  formatDisplayDate,
  formatNumericDisplay,
  getStatusLabel,
} from './exportUtils';

export interface SuccessPopupInfo {
  title: string;
  subtitle: string;
  badges?: {
    label: string;
    value: string;
    tone?: 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate';
  }[];
}

// =========================================================================
// 1. REPORT SETTINGS, COLUMN SELECTOR, FORMULA BUILDER & PRESETS MODAL
// =========================================================================
interface ReportSettingsModalProps {
  open: boolean;
  onClose: () => void;
  partners: PartnerLite[];
  allColumns: ReconciliationColumnDef[];
  config: ReportSettingsConfig;
  sampleRow: ReconciliationRow | null;
  presets: SavedPresetRecord[];
  presetsDbSupported: boolean;
  onApplyConfig: (next: ReportSettingsConfig) => void;
  onResetDefault: () => void;
  onSavePreset: (name: string, cfg: ReportSettingsConfig) => Promise<void>;
  onDeletePreset: (preset: SavedPresetRecord) => Promise<void>;
}

const FORMULA_OPERATORS = ['+', '-', '*', '/', '(', ')'] as const;

export function ReportSettingsModal({
  open,
  onClose,
  partners,
  allColumns,
  config,
  sampleRow,
  presets,
  presetsDbSupported,
  onApplyConfig,
  onResetDefault,
  onSavePreset,
  onDeletePreset,
}: ReportSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'columns' | 'formulas' | 'presets'>('columns');
  const [draft, setDraft] = useState<ReportSettingsConfig>(config);

  // Formula Builder Local State
  const [editingFormulaId, setEditingFormulaId] = useState<string | null>(null);
  const [formulaLabel, setFormulaLabel] = useState<string>('');
  const [formulaExpr, setFormulaExpr] = useState<string>('');
  const [formulaDecimals, setFormulaDecimals] = useState<number>(0);
  const [formulaSuffix, setFormulaSuffix] = useState<string>('');
  const [formulaErr, setFormulaErr] = useState<string>('');

  // Preset Save State
  const [presetName, setPresetName] = useState<string>('');
  const [savingPreset, setSavingPreset] = useState<boolean>(false);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setDraft({
        selectedColumnKeys: [...config.selectedColumnKeys],
        columnOrder: [...config.columnOrder],
        customColumns: config.customColumns.map((c) => ({ ...c })),
        hideZeroValueColumns: Boolean(config.hideZeroValueColumns),
      });
      setFormulaErr('');
    }
  }, [open, config]);

  // Combine base columns + draft custom columns in current draft order
  const mergedColumns = useMemo(() => {
    const baseNonCustom = allColumns.filter((c) => c.group !== 'custom');
    const customDefs: ReconciliationColumnDef[] = (draft.customColumns || []).map((cc) => ({
      key: cc.id,
      group: 'custom',
      groupLabel: GROUP_META.custom.label,
      label: cc.label || 'Calculated Column',
      shortLabel: cc.shortLabel || cc.label || 'Formula',
      kind: 'formula',
      align: 'right',
      formula: cc.formula,
      decimals: cc.decimals ?? 0,
      suffix: cc.suffix || '',
      minWidthPx: 115,
    }));

    const fullList = [...baseNonCustom, ...customDefs];
    const orderMap = new Map<string, number>();
    draft.columnOrder.forEach((k, idx) => orderMap.set(k, idx));

    return [...fullList].sort((a, b) => {
      const ia = orderMap.has(a.key) ? orderMap.get(a.key)! : 9999;
      const ib = orderMap.has(b.key) ? orderMap.get(b.key)! : 9999;
      return ia - ib;
    });
  }, [allColumns, draft.customColumns, draft.columnOrder]);

  const numericFormulaSourceCols = useMemo(
    () =>
      mergedColumns.filter(
        (c) =>
          (c.kind === 'number' || c.kind === 'diff' || c.kind === 'formula') &&
          c.key !== editingFormulaId
      ),
    [mergedColumns, editingFormulaId]
  );

  const sampleNumericMap = useMemo(() => {
    if (!sampleRow) return {};
    return computeRowAllNumericValues(sampleRow, draft.customColumns);
  }, [sampleRow, draft.customColumns]);

  const liveFormulaPreviewVal = useMemo(() => {
    if (!formulaExpr.trim()) return null;
    return evaluateSafeFormula(formulaExpr, sampleNumericMap);
  }, [formulaExpr, sampleNumericMap]);

  if (!open) return null;

  const selectedSet = new Set(draft.selectedColumnKeys);

  const toggleColumn = (key: string) => {
    setDraft((prev) => {
      const exists = prev.selectedColumnKeys.includes(key);
      const next = exists
        ? prev.selectedColumnKeys.filter((k) => k !== key)
        : [...prev.selectedColumnKeys, key];
      return { ...prev, selectedColumnKeys: next };
    });
  };

  const toggleGroupColumns = (groupId: ColumnGroupId, select: boolean) => {
    const groupKeys = mergedColumns.filter((c) => c.group === groupId).map((c) => c.key);
    setDraft((prev) => {
      const curSet = new Set(prev.selectedColumnKeys);
      if (select) groupKeys.forEach((k) => curSet.add(k));
      else groupKeys.forEach((k) => curSet.delete(k));
      return { ...prev, selectedColumnKeys: Array.from(curSet) };
    });
  };

  const handleSelectAll = () => {
    setDraft((prev) => ({
      ...prev,
      selectedColumnKeys: mergedColumns.map((c) => c.key),
    }));
  };

  const handleMinimalEssential = () => {
    setDraft((prev) => ({
      ...prev,
      selectedColumnKeys: [
        'sl_date',
        'wh_name',
        'cuboid_product',
        'our_product',
        'cuboid_opening',
        'our_opening',
        'distributed_qty',
        'shortage_gap',
        'cuboid_closing',
        'our_closing',
        'difference',
        'status',
      ],
    }));
  };

  const moveColumnOrder = (key: string, dir: -1 | 1) => {
    const keys = mergedColumns.map((c) => c.key);
    const idx = keys.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= keys.length) return;
    const [moved] = keys.splice(idx, 1);
    keys.splice(target, 0, moved);
    setDraft((prev) => ({ ...prev, columnOrder: keys }));
  };

  const appendToFormula = (token: string) => {
    setFormulaErr('');
    setFormulaExpr((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${token}` : token;
    });
  };

  const handleSaveFormula = () => {
    const cleanLabel = formulaLabel.trim();
    const cleanExpr = formulaExpr.trim();
    if (!cleanLabel) {
      setFormulaErr('ক্যালকুলেটেড কলামের একটি নাম দিন (যেমন: Total Inbound)।');
      return;
    }
    if (!cleanExpr) {
      setFormulaErr('নিচের কলাম ও অপারেটর (+, -, *, /) ক্লিক করে ফর্মুলা তৈরি করুন।');
      return;
    }

    const newId = editingFormulaId || `custom_${Date.now()}`;
    const newCol: CustomFormulaColumn = {
      id: newId,
      label: cleanLabel,
      shortLabel: cleanLabel.length > 18 ? cleanLabel.slice(0, 18) : cleanLabel,
      formula: cleanExpr,
      decimals: formulaDecimals,
      suffix: formulaSuffix.trim(),
    };

    setDraft((prev) => {
      const exists = prev.customColumns.some((c) => c.id === newId);
      const nextCustom = exists
        ? prev.customColumns.map((c) => (c.id === newId ? newCol : c))
        : [...prev.customColumns, newCol];
      const nextSelected = prev.selectedColumnKeys.includes(newId)
        ? prev.selectedColumnKeys
        : [...prev.selectedColumnKeys, newId];
      const nextOrder = prev.columnOrder.includes(newId)
        ? prev.columnOrder
        : [...mergedColumns.map((c) => c.key), newId];
      return {
        ...prev,
        customColumns: nextCustom,
        selectedColumnKeys: nextSelected,
        columnOrder: nextOrder,
      };
    });

    setEditingFormulaId(null);
    setFormulaLabel('');
    setFormulaExpr('');
    setFormulaDecimals(0);
    setFormulaSuffix('');
    setFormulaErr('');
  };

  const handleDeleteFormula = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      customColumns: prev.customColumns.filter((c) => c.id !== id),
      selectedColumnKeys: prev.selectedColumnKeys.filter((k) => k !== id),
      columnOrder: prev.columnOrder.filter((k) => k !== id),
    }));
    if (editingFormulaId === id) {
      setEditingFormulaId(null);
      setFormulaLabel('');
      setFormulaExpr('');
    }
  };

  // Ready 1-Click Formula Templates for Logistics Reconciliation
  const applyFormulaTemplate = (tpl: 'inbound' | 'outbound' | 'expected_closing' | 'variance_pct') => {
    setEditingFormulaId(null);
    setFormulaErr('');
    const entryPartnerExpr = partners.map((p) => `[entry_partner_${p.id}]`).join(' + ');
    const baseEntryParts = [entryPartnerExpr, '[entry_contingency]', '[entry_bulk]', '[transfer_in_camp]']
      .filter(Boolean)
      .join(' + ');
    const baseOutParts = [
      '[transfer_out_camp]',
      '[transfer_to_donor_partner]',
      '[transfer_contingency]',
      '[distributed_qty]',
      '[shortage_gap]',
    ].join(' + ');

    if (tpl === 'inbound') {
      setFormulaLabel('Total Inbound');
      setFormulaExpr(baseEntryParts);
      setFormulaDecimals(0);
      setFormulaSuffix('');
    } else if (tpl === 'outbound') {
      setFormulaLabel('Total Outbound');
      setFormulaExpr(baseOutParts);
      setFormulaDecimals(0);
      setFormulaSuffix('');
    } else if (tpl === 'expected_closing') {
      setFormulaLabel('Expected WH Closing');
      setFormulaExpr(`[our_opening] + (${baseEntryParts}) - (${baseOutParts})`);
      setFormulaDecimals(0);
      setFormulaSuffix('');
    } else {
      setFormulaLabel('Variance %');
      setFormulaExpr('([difference] / [cuboid_closing]) * 100');
      setFormulaDecimals(2);
      setFormulaSuffix('%');
    }
  };

  const handleSavePresetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    setSavingPreset(true);
    try {
      await onSavePreset(presetName.trim(), draft);
      setPresetName('');
    } finally {
      setSavingPreset(false);
    }
  };

  const groupsOrdered: ColumnGroupId[] = [
    'identity',
    'opening',
    'entry',
    'transfer',
    'distribution',
    'closing',
    'custom',
  ];

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-fuchsia-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-cyan-300 shrink-0">
              <Settings size={18} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black tracking-tight">
                Report Settings, Column Selector &amp; Formula Studio
              </h3>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                কলাম সিলেক্ট করুন, অর্ডার সাজান, যেকোনো কলাম দিয়ে + − × ÷ ফর্মুলা বানান ও প্রিসেট সেভ করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap gap-1.5 pb-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('columns')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'columns'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Columns size={13} />
              <span>
                1. Columns &amp; Order ({draft.selectedColumnKeys.length}/{mergedColumns.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('formulas')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'formulas'
                  ? 'bg-fuchsia-700 text-white shadow-sm'
                  : 'bg-white border border-fuchsia-200 text-fuchsia-900 hover:bg-fuchsia-50'
              }`}
            >
              <Calculator size={13} />
              <span>2. Formula Builder (+ − × ÷) ({draft.customColumns.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'presets'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-indigo-200 text-indigo-900 hover:bg-indigo-50'
              }`}
            >
              <Layers size={13} />
              <span>3. Saved Presets ({presets.length})</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* TAB 1: COLUMNS & ORDER */}
          {activeTab === 'columns' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer"
                  >
                    ✓ Select All ({mergedColumns.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleMinimalEssential}
                    className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-black cursor-pointer"
                  >
                    Compact Summary Only
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDefault();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Reset Defaults</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-300 font-bold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.hideZeroValueColumns}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, hideZeroValueColumns: e.target.checked }))
                    }
                    className="accent-indigo-600"
                  />
                  <EyeOff size={13} className="text-slate-500" />
                  <span>Auto-Hide Empty (All 0) Columns</span>
                </label>
              </div>

              {/* Group-wise quick pills */}
              <div className="space-y-3">
                {groupsOrdered.map((gId) => {
                  const groupCols = mergedColumns.filter((c) => c.group === gId);
                  if (groupCols.length === 0) return null;
                  const meta = GROUP_META[gId];
                  const selectedInGroup = groupCols.filter((c) => selectedSet.has(c.key)).length;
                  const allGroupSelected = selectedInGroup === groupCols.length;

                  return (
                    <div
                      key={gId}
                      className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs"
                    >
                      <div
                        className={`px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 ${meta.uiHeaderBg}`}
                      >
                        <span className="font-black text-[11px] uppercase tracking-wider">
                          {meta.label} ({selectedInGroup}/{groupCols.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleGroupColumns(gId, !allGroupSelected)}
                          className="px-2.5 py-0.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[10.5px] font-black cursor-pointer"
                        >
                          {allGroupSelected ? 'Unselect Group' : 'Select All in Group'}
                        </button>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {groupCols.map((col) => {
                          const isChecked = selectedSet.has(col.key);
                          return (
                            <div
                              key={col.key}
                              className={`px-3.5 py-2 flex items-center justify-between gap-2 transition ${
                                isChecked ? 'bg-white' : 'bg-slate-50/70 opacity-70'
                              }`}
                            >
                              <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleColumn(col.key)}
                                  className="w-4 h-4 accent-indigo-600 rounded shrink-0"
                                />
                                <div className="min-w-0">
                                  <span className="font-extrabold text-slate-900 block truncate">
                                    {col.label}
                                  </span>
                                  {col.kind === 'formula' && col.formula && (
                                    <span className="text-[10px] font-mono text-fuchsia-700 block truncate">
                                      ƒx = {col.formula}
                                    </span>
                                  )}
                                </div>
                              </label>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => moveColumnOrder(col.key, -1)}
                                  className="p-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 cursor-pointer"
                                  title="Move Up"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveColumnOrder(col.key, 1)}
                                  className="p-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 cursor-pointer"
                                  title="Move Down"
                                >
                                  <ArrowDown size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: CUSTOM FORMULA BUILDER (+, -, *, /) */}
          {activeTab === 'formulas' && (
            <div className="space-y-4">
              {/* Quick 1-Click Formula Templates */}
              <div className="p-3.5 rounded-2xl bg-fuchsia-50/70 border border-fuchsia-200 space-y-2">
                <span className="block text-[10.5px] font-black uppercase text-fuchsia-950 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-fuchsia-600" /> Quick 1-Click Formula Templates
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyFormulaTemplate('inbound')}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-fuchsia-600 hover:text-white border border-fuchsia-300 text-fuchsia-950 font-black transition cursor-pointer"
                  >
                    + Total Inbound (All Entries + Camp In)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormulaTemplate('outbound')}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-fuchsia-600 hover:text-white border border-fuchsia-300 text-fuchsia-950 font-black transition cursor-pointer"
                  >
                    + Total Outbound (Transfers + Dist + Gap)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormulaTemplate('expected_closing')}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-fuchsia-600 hover:text-white border border-fuchsia-300 text-fuchsia-950 font-black transition cursor-pointer"
                  >
                    + Expected WH Closing
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormulaTemplate('variance_pct')}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-fuchsia-600 hover:text-white border border-fuchsia-300 text-fuchsia-950 font-black transition cursor-pointer"
                  >
                    + Variance %
                  </button>
                </div>
              </div>

              {/* Visual Formula Editor Card */}
              <div className="p-4 rounded-2xl bg-white border-2 border-indigo-200 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 text-sm">
                    {editingFormulaId
                      ? 'Edit Calculated Column'
                      : '+ Create New Calculated Total / Formula Column'}
                  </h4>
                  {editingFormulaId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFormulaId(null);
                        setFormulaLabel('');
                        setFormulaExpr('');
                      }}
                      className="text-slate-500 hover:text-slate-900 font-bold cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      New Column Name *
                    </label>
                    <input
                      type="text"
                      value={formulaLabel}
                      onChange={(e) => {
                        setFormulaLabel(e.target.value);
                        setFormulaErr('');
                      }}
                      placeholder="e.g., Total Received, Net Balance, Loss %"
                      className="w-full px-3 py-2 rounded-xl border-2 border-slate-300 focus:border-fuchsia-500 font-bold outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Decimals
                    </label>
                    <select
                      value={formulaDecimals}
                      onChange={(e) => setFormulaDecimals(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border-2 border-slate-300 bg-white font-bold cursor-pointer"
                    >
                      <option value={0}>Whole Number (0)</option>
                      <option value={2}>2 Decimals (0.00)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Suffix (Optional)
                    </label>
                    <input
                      type="text"
                      value={formulaSuffix}
                      onChange={(e) => setFormulaSuffix(e.target.value)}
                      placeholder="e.g., % or pcs"
                      className="w-full px-3 py-2 rounded-xl border-2 border-slate-300 font-bold outline-none focus:border-fuchsia-500"
                    />
                  </div>
                </div>

                {/* Operator Buttons */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[10px] font-black uppercase text-slate-600">
                      Formula Expression (Click column chips &amp; operators below) *
                    </label>
                    <div className="flex items-center gap-1">
                      {FORMULA_OPERATORS.map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() => appendToFormula(op)}
                          className="w-8 h-7 rounded-lg bg-slate-900 hover:bg-fuchsia-600 text-white font-mono font-black text-sm transition cursor-pointer"
                        >
                          {op}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setFormulaExpr('')}
                        className="px-2.5 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-black text-[10.5px] cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={formulaExpr}
                    onChange={(e) => {
                      setFormulaExpr(e.target.value);
                      setFormulaErr('');
                    }}
                    placeholder="e.g., [our_opening] + [entry_bulk] - [distributed_qty]"
                    className="w-full px-3 py-2 rounded-xl border-2 border-fuchsia-300 bg-fuchsia-50/30 font-mono font-bold text-xs text-slate-900 outline-none focus:border-fuchsia-600 focus:bg-white"
                  />
                </div>

                {/* Clickable Column Chips */}
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-black uppercase text-slate-500">
                    Click Any Column to Insert into Formula:
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    {numericFormulaSourceCols.map((col) => (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => appendToFormula(`[${col.key}]`)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-600 hover:text-white border border-slate-300 text-slate-800 text-[11px] font-bold transition shadow-2xs cursor-pointer"
                        title={`Insert [${col.key}]`}
                      >
                        + {col.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Sample Row Calculation Preview */}
                {sampleRow && formulaExpr.trim() && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900">
                      Live Preview ({sampleRow.display_product_name}):
                    </span>
                    <span className="text-sm font-black text-emerald-700 tabular-nums">
                      {formatNumericDisplay(
                        liveFormulaPreviewVal ?? 0,
                        formulaDecimals,
                        formulaSuffix.trim()
                      )}
                    </span>
                  </div>
                )}

                {formulaErr && (
                  <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    ⚠ {formulaErr}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveFormula}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fuchsia-700 hover:bg-fuchsia-800 text-white font-black shadow-sm cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>
                      {editingFormulaId ? 'Update Formula Column' : 'Add Calculated Column'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Existing Custom Columns List */}
              {draft.customColumns.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-[10.5px] font-black uppercase text-slate-500">
                    Active Calculated Columns ({draft.customColumns.length})
                  </span>
                  <div className="space-y-1.5">
                    {draft.customColumns.map((cc) => (
                      <div
                        key={cc.id}
                        className="p-3 rounded-xl bg-fuchsia-50/40 border border-fuchsia-200 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-black text-slate-900 text-xs">{cc.label}</p>
                          <p className="text-[11px] font-mono text-fuchsia-800 break-all">
                            {cc.formula}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFormulaId(cc.id);
                              setFormulaLabel(cc.label);
                              setFormulaExpr(cc.formula);
                              setFormulaDecimals(cc.decimals ?? 0);
                              setFormulaSuffix(cc.suffix || '');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFormula(cc.id)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SAVED GLOBAL PRESETS */}
          {activeTab === 'presets' && (
            <div className="space-y-4">
              <form
                onSubmit={handleSavePresetSubmit}
                className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-indigo-950 text-xs">
                    Save Current Columns &amp; Formulas as Reusable Preset
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200">
                    {presetsDbSupported ? '🌐 Global DB Sync Active' : '💾 Local Browser Storage'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="e.g., UNHCR Monthly Audit / Compact Discrepancy View"
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-white border border-indigo-300 font-bold outline-none focus:border-indigo-600"
                  />
                  <button
                    type="submit"
                    disabled={savingPreset || !presetName.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black disabled:opacity-45 cursor-pointer"
                  >
                    {savingPreset ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Save size={14} />
                    )}
                    <span>{savingPreset ? 'Saving...' : 'Save Preset'}</span>
                  </button>
                </div>
              </form>

              {presets.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border-2 border-dashed border-slate-200 text-slate-400 font-bold">
                  No saved presets yet. Configure your columns or formulas and save above!
                </div>
              ) : (
                <div className="space-y-2">
                  {presets.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-2xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 shadow-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-black text-slate-900 text-xs">{p.name}</p>
                        <p className="text-[10.5px] text-slate-500">
                          {p.config?.selectedColumnKeys?.length || 0} columns •{' '}
                          {p.config?.customColumns?.length || 0} custom formula(s)
                          {p.updated_by ? ` • By ${p.updated_by}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setDraft({
                              selectedColumnKeys: [...(p.config.selectedColumnKeys || [])],
                              columnOrder: [...(p.config.columnOrder || [])],
                              customColumns: (p.config.customColumns || []).map((c) => ({ ...c })),
                              hideZeroValueColumns: Boolean(p.config.hideZeroValueColumns),
                            });
                            setActiveTab('columns');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer"
                        >
                          Load Preset
                        </button>
                        <button
                          type="button"
                          disabled={deletingPresetId === p.id}
                          onClick={async () => {
                            setDeletingPresetId(p.id);
                            try {
                              await onDeletePreset(p);
                            } finally {
                              setDeletingPresetId(null);
                            }
                          }}
                          className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-500">
            Selected: <strong className="text-slate-900">{draft.selectedColumnKeys.length}</strong>{' '}
            column(s) • <strong className="text-fuchsia-700">{draft.customColumns.length}</strong>{' '}
            formula(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyConfig(draft);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white font-black text-xs shadow-md cursor-pointer"
            >
              <Check size={14} />
              <span>Apply to Report &amp; Exports</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. ROW AUDIT BREAKDOWN POPUP (CLICK ANY ROW TO INSPECT FULL RECONCILIATION)
// =========================================================================
export function RowAuditModal({
  row,
  partners,
  customColumns,
  cuboidOpeningDate,
  onClose,
}: {
  row: ReconciliationRow | null;
  partners: PartnerLite[];
  customColumns: CustomFormulaColumn[];
  cuboidOpeningDate: string;
  onClose: () => void;
}) {
  if (!row) return null;
  const vals = computeRowAllNumericValues(row, customColumns);

  const totalEntry =
    partners.reduce((s, p) => s + (vals[`entry_partner_${p.id}`] || 0), 0) +
    (vals.entry_contingency || 0) +
    (vals.entry_bulk || 0);
  const totalIn = totalEntry + (vals.transfer_in_camp || 0);
  const totalOut =
    (vals.transfer_out_camp || 0) +
    (vals.transfer_to_donor_partner || 0) +
    (vals.transfer_contingency || 0) +
    (vals.distributed_qty || 0) +
    (vals.shortage_gap || 0);
  const diff = vals.difference || 0;

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-mono font-black">
                WH: {row.wh_code}
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-500/25 text-cyan-200 text-[10px] font-black">
                {formatDisplayDate(row.from_date)} → {formatDisplayDate(row.to_date)}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                  row.status === 'MATCHED'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-rose-500 text-white'
                }`}
              >
                {getStatusLabel(row.status)}
              </span>
            </div>
            <h3 className="text-base font-black truncate">{row.display_product_name}</h3>
            <p className="text-[11px] text-indigo-200/85 truncate">
              {row.wh_name} • Code: {row.wh_product_code !== '-' ? row.wh_product_code : row.cuboid_product_code}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs tabular-nums">
          {/* Top Opening vs Closing Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-2xl bg-teal-50 border border-teal-200">
              <span className="block text-[9.5px] font-black uppercase text-teal-800">
                Our WH Opening
              </span>
              <span className="text-lg font-black text-teal-950">
                {(vals.our_opening || 0).toLocaleString()}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
              <span className="block text-[9.5px] font-black uppercase text-emerald-800">
                Total Inbound (+)
              </span>
              <span className="text-lg font-black text-emerald-700">
                +{totalIn.toLocaleString()}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
              <span className="block text-[9.5px] font-black uppercase text-amber-800">
                Total Outbound (−)
              </span>
              <span className="text-lg font-black text-rose-700">
                −{totalOut.toLocaleString()}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200">
              <span className="block text-[9.5px] font-black uppercase text-indigo-800">
                Our WH Closing
              </span>
              <span className="text-lg font-black text-indigo-900">
                {(vals.our_closing || 0).toLocaleString()}
              </span>
            </div>
          </div>

          {/* Movement Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="font-black text-emerald-800 uppercase text-[10px] border-b border-slate-200 pb-1">
                Inbound Breakdown (Entry &amp; Transfer In)
              </p>
              {partners.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-slate-600 font-semibold">Entry ({p.name})</span>
                  <span className="font-black text-slate-900">
                    {(vals[`entry_partner_${p.id}`] || 0).toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="flex justify-between">
                <span className="text-slate-600 font-semibold">Entry (Contingency)</span>
                <span className="font-black text-slate-900">
                  {(vals.entry_contingency || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 font-semibold">Entry (Initial Bulk)</span>
                <span className="font-black text-slate-900">
                  {(vals.entry_bulk || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-sky-800 font-bold">Received from Other Camp</span>
                <span className="font-black text-sky-700">
                  +{(vals.transfer_in_camp || 0).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="font-black text-rose-800 uppercase text-[10px] border-b border-slate-200 pb-1">
                Outbound Breakdown (Transfer, Dist. &amp; Gap)
              </p>
              <div className="flex justify-between">
                <span className="text-slate-600 font-semibold">Transfer To Other Camp</span>
                <span className="font-black text-slate-900">
                  {(vals.transfer_out_camp || 0).toLocaleString()}
                </span>
              </div>
              {partners.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-slate-600 font-semibold">Issued to {p.name}</span>
                  <span className="font-black text-slate-900">
                    {(vals[`transfer_partner_${p.id}`] || 0).toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="flex justify-between">
                <span className="text-slate-600 font-semibold">Transfer (Contingency)</span>
                <span className="font-black text-slate-900">
                  {(vals.transfer_contingency || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-amber-800 font-bold">Total Distributed Quantity</span>
                <span className="font-black text-amber-800">
                  {(vals.distributed_qty || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-700 font-bold">Shortage &amp; Gap</span>
                <span className="font-black text-rose-700">
                  {(vals.shortage_gap || 0).toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* CUBOID vs Our WH Closing Check */}
          <div className="p-4 rounded-2xl bg-slate-900 text-white grid grid-cols-3 gap-3 text-center">
            <div>
              <span className="block text-[9.5px] text-emerald-300 font-black uppercase">
                CUBOID Closing ({formatDisplayDate(row.to_date)})
              </span>
              <span className="text-xl font-black text-emerald-400">
                {(vals.cuboid_closing || 0).toLocaleString()}
              </span>
              <span className="block text-[9.5px] text-slate-400">
                Open ({formatDisplayDate(cuboidOpeningDate)}):{' '}
                {(vals.cuboid_opening || 0).toLocaleString()}
              </span>
            </div>
            <div>
              <span className="block text-[9.5px] text-indigo-300 font-black uppercase">
                Our WH Closing
              </span>
              <span className="text-xl font-black text-indigo-300">
                {(vals.our_closing || 0).toLocaleString()}
              </span>
            </div>
            <div>
              <span className="block text-[9.5px] text-slate-300 font-black uppercase">
                Difference
              </span>
              <span
                className={`text-xl font-black ${
                  diff === 0 ? 'text-emerald-400' : diff > 0 ? 'text-amber-400' : 'text-rose-400'
                }`}
              >
                {diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()}
              </span>
            </div>
          </div>

          {customColumns.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-fuchsia-50 border border-fuchsia-200 space-y-1.5">
              <p className="font-black text-fuchsia-950 uppercase text-[10px]">
                Custom Formula Calculations
              </p>
              <div className="grid grid-cols-2 gap-2">
                {customColumns.map((cc) => (
                  <div
                    key={cc.id}
                    className="px-3 py-2 rounded-xl bg-white border border-fuchsia-200 flex justify-between items-center gap-2"
                  >
                    <span className="font-bold text-slate-700 truncate">{cc.label}</span>
                    <span className="font-black text-fuchsia-800 shrink-0">
                      {formatNumericDisplay(vals[cc.id] || 0, cc.decimals ?? 0, cc.suffix || '')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-black text-xs cursor-pointer"
          >
            Close Audit
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. SPORTY GREEN-TICK SUCCESS SCREEN POPUP
// =========================================================================
export function ActionSuccessModal({
  info,
  onClose,
}: {
  info: SuccessPopupInfo | null;
  onClose: () => void;
}) {
  if (!info) return null;

  const toneCls = (tone?: string) => {
    if (tone === 'emerald') return 'bg-emerald-50 border-emerald-200 text-emerald-800';
    if (tone === 'indigo') return 'bg-indigo-50 border-indigo-200 text-indigo-800';
    if (tone === 'amber') return 'bg-amber-50 border-amber-200 text-amber-800';
    if (tone === 'rose') return 'bg-rose-50 border-rose-200 text-rose-800';
    return 'bg-slate-50 border-slate-200 text-slate-800';
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-emerald-200 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50 shadow-inner mb-4">
            <div className="w-14 h-14 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg">
              <CheckCircle2 size={34} strokeWidth={2.5} />
            </div>
          </div>
          <h3 className="text-xl font-black text-slate-900">{info.title}</h3>
          <p className="text-xs font-semibold text-slate-600 mt-1.5 leading-relaxed">
            {info.subtitle}
          </p>

          {info.badges && info.badges.length > 0 && (
            <div className="mt-4 w-full grid grid-cols-2 sm:grid-cols-3 gap-2">
              {info.badges.map((b, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-xl border text-center tabular-nums ${toneCls(b.tone)}`}
                >
                  <span className="block text-[9.5px] font-black uppercase opacity-80">
                    {b.label}
                  </span>
                  <span className="text-base font-black block mt-0.5">{b.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white font-black text-sm shadow-md cursor-pointer"
          >
            OK, Got It
          </button>
        </div>
      </div>
    </div>
  );
}