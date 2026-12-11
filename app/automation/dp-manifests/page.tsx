'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import CategoryGlanceBoard from './components/CategoryGlanceBoard';
import ProductKeywordRulesPanel, {
  ProductKeywordRuleItem,
} from './components/ProductKeywordRulesPanel';
import ManifestAlignmentPanel from './components/ManifestAlignmentPanel';

type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

interface PortalItem {
  id: string;
  site_name: string;
  site_code: string;
  sort_order: number;
  last_catalog_synced_at: string | null;
  last_synced_report_count?: number | null;
  last_synced_manifest_count?: number | null;
}

interface CampItem {
  id: string;
  camp_name: string;
  match_keywords: string[] | null;
  distribution_point_id: string | null;
  sort_order: number;
}

interface DpItem {
  id: string;
  name: string;
  code: string | null;
  lpg_warehouse_id: string | null;
  nfi_warehouse_id: string | null;
  sort_order: number;
}

interface ManifestTypeItem {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  match_keywords: string[] | null;
  default_report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  default_source_daily_report: string | null;
  hh_calc_mode?: HhCalcMode;
}

interface TypeDefaultProductItem {
  id?: string;
  manifest_type_id?: string;
  product_id: string;
  qty_per_hh: number;
  report_column_header: string;
  sort_order?: number;
}

interface ProductItem {
  id: string;
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type: string | null;
  status: string | null;
}

interface CatalogReportItem {
  id: string;
  site_id: string;
  report_name: string;
  date_mode: string;
  read_mode: string;
}

interface MasterManifest {
  id: string;
  title: string;
  manifest_code: string | null;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  camp_id: string | null;
  distribution_point_id: string | null;
  manifest_type: string | null;
  other_type_desc: string | null;
  valid_from: string | null;
  valid_to: string | null;
  is_active: boolean;
  status: string | null;
  status_override: 'auto' | 'force_active' | 'force_inactive';
  review_status: 'pending_review' | 'approved';
  report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  source_daily_report_name: string | null;
  hh_calc_mode?: HhCalcMode | null;
  target_total: number;
  delivered_count: number;
  pending_count: number;
  litigation_count: number;
  last_status_synced_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  sort_order: number;
  submitted_report_count?: number;
  deleted_at?: string | null;
  deleted_by?: string | null;
}

interface ManifestProductRule {
  id?: string;
  manifest_id?: string;
  product_id: string;
  qty_per_hh: number;
  report_column_header: string;
  target_qty: number;
  distributed_qty?: number;
  sort_order?: number;
}

interface WorkerPcItem {
  worker_id: string;
  worker_name: string;
  hostname: string | null;
  platform: string | null;
  status: 'online' | 'busy' | 'paused' | 'offline';
  current_job_id: string | null;
  last_heartbeat: string | null;
}

interface JobStatusItem {
  id: string;
  site_id: string;
  job_type?: string;
  status: string;
  target_worker_id?: string | null;
  claimed_by_worker?: string | null;
  logs: { time: string; message: string }[];
  error_message: string | null;
}

const HH_CALC_MODE_META: Record<
  HhCalcMode,
  { label: string; short: string; desc: string; badge: string }
> = {
  max_item_hh: {
    label: 'Auto: Max Item HH (CRI / LPG Initial / Replenishment)',
    short: 'HH: MAX',
    desc: 'সব প্রোডাক্টের Item HH-এর মধ্যে সর্বোচ্চ সংখ্যাটি Manifest Total HH হিসেবে অটো বসবে।',
    badge: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  sum_item_hh: {
    label: 'Auto: Sum of Item HH (LPG Refill / Pressure Cooker / Single NFI)',
    short: 'HH: SUM',
    desc: 'সব প্রোডাক্টের Item HH-এর যোগফল Manifest Total HH হিসেবে অটো বসবে।',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  manual_required: {
    label: 'Manual Required (Variable Ratio e.g. Soap)',
    short: 'HH: MANUAL',
    desc: 'অটো-হিসাব হবে না; ডেইলি রিপোর্টে প্রকৃত HH ম্যানুয়ালি না বসানো পর্যন্ত সাবমিট হবে না।',
    badge: 'bg-orange-50 text-orange-800 border-orange-300',
  },
};

function isValidHhMode(val: any): val is HhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

function getTodayDhaka(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getMonthBounds(ym: string): { start: string; end: string; label: string } {
  const parts = (ym || '').split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!year || !month || month < 1 || month > 12) {
    return { start: '', end: '', label: '...' };
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { start, end, label };
}

function formatDhakaTime(iso: string | null | undefined): string {
  if (!iso) return 'Not synced';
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

function computeActiveForPeriod(
  m: MasterManifest,
  mode: 'date' | 'month',
  selectedDate: string,
  selectedMonth: string
): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;

  if (mode === 'month') {
    if (!selectedMonth) return Boolean(m.is_active);
    const { start, end } = getMonthBounds(selectedMonth);
    if (!start || !end) return Boolean(m.is_active);
    if (m.valid_from && m.valid_to) return m.valid_from <= end && m.valid_to >= start;
    if (m.valid_to) return m.valid_to >= start;
    if (m.valid_from) return m.valid_from <= end;
    return Boolean(m.is_active);
  }

  if (!selectedDate) return Boolean(m.is_active);
  if (m.valid_from && m.valid_to) {
    return selectedDate >= m.valid_from && selectedDate <= m.valid_to;
  }
  if (m.valid_to) return selectedDate <= m.valid_to;
  if (m.valid_from) return selectedDate >= m.valid_from;
  return Boolean(m.is_active);
}

function getDaysRemainingLabel(
  validTo: string | null,
  refDate: string
): {
  text: string;
  tone: 'ok' | 'warn' | 'expired' | 'neutral';
} {
  if (!validTo) return { text: 'No end date', tone: 'neutral' };
  if (!refDate) return { text: '...', tone: 'neutral' };
  const t1 = new Date(`${refDate}T00:00:00Z`).getTime();
  const t2 = new Date(`${validTo}T00:00:00Z`).getTime();
  const diffDays = Math.round((t2 - t1) / 86400000);
  if (diffDays < 0) return { text: `Expired ${Math.abs(diffDays)}d before`, tone: 'expired' };
  if (diffDays === 0) return { text: 'Ends on this date', tone: 'warn' };
  if (diffDays <= 5) return { text: `${diffDays}d left`, tone: 'warn' };
  return { text: `${diffDays}d left`, tone: 'ok' };
}

function splitManifestTokens(text: string): string[] {
  const rawParts = (text || '')
    .split(/[_\-\s:/]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && !/^\d{6,8}$/.test(p));
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of rawParts) {
    if (!seen.has(part.toLowerCase())) {
      seen.add(part.toLowerCase());
      unique.push(part);
    }
  }
  return unique;
}

function renderHighlightedText(text: string, keywords: string[]) {
  const cleanKws = keywords
    .map((k) => k.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (cleanKws.length === 0) return <span>{text}</span>;

  const escaped = cleanKws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) => {
        const isMatch = cleanKws.some((k) => k.toLowerCase() === part.toLowerCase());
        return isMatch ? (
          <mark key={i} className="bg-amber-200 text-slate-900 font-bold px-0.5 rounded">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

const CATEGORY_LABELS: Record<
  MasterManifest['report_category'],
  { label: string; short: string; desc: string; badge: string }
> = {
  single_product: {
    label: 'Type 1: Single Count -> 1 Product',
    short: 'Single Product',
    desc: 'Report shows total HH count (e.g. LPG Refill Daily) — maps to 1 warehouse product.',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  kit_multiplier: {
    label: 'Type 2: Single Count -> Multi-Product Kit',
    short: 'Kit Multiplier',
    desc: 'Report shows distribution count — applies across all kit products.',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  column_mapped: {
    label: 'Type 3: Column-Header Mapped',
    short: 'Column Mapped',
    desc: 'Report has item columns in header & Total row at bottom (e.g. Pressure Cooker 4.5L, 5L, 6L).',
    badge: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  manual_only: {
    label: 'Type 4: Manual / Hybrid Entry',
    short: 'Manual Only',
    desc: 'Quantities are entered or adjusted manually during daily distribution reporting.',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export default function DpMasterManifestsPage() {
  const defaultWorkerInitialized = useRef(false);

  const [loading, setLoading] = useState(true);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<
    'registry' | 'routing' | 'category_board' | 'alignment' | 'recycle_bin'
  >('registry');
  const [todayDhaka, setTodayDhaka] = useState<string>('');
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [onlineWorkerCount, setOnlineWorkerCount] = useState<number>(0);
  const [workers, setWorkers] = useState<WorkerPcItem[]>([]);
  const [targetWorkerId, setTargetWorkerId] = useState<string>('AUTO');

  // Dynamic Validity Period Selector (Specific Date vs Whole Month)
  const [validityMode, setValidityMode] = useState<'date' | 'month'>('date');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('');

  const [sites, setSites] = useState<PortalItem[]>([]);
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [dps, setDps] = useState<DpItem[]>([]);
  const [manifestTypes, setManifestTypes] = useState<ManifestTypeItem[]>([]);
  const [typeDefaultProducts, setTypeDefaultProducts] = useState<TypeDefaultProductItem[]>([]);
  const [productKeywordRules, setProductKeywordRules] = useState<ProductKeywordRuleItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [catalogReports, setCatalogReports] = useState<CatalogReportItem[]>([]);
  const [manifests, setManifests] = useState<MasterManifest[]>([]);
  const [trashedManifests, setTrashedManifests] = useState<MasterManifest[]>([]);
  const [manifestItems, setManifestItems] = useState<ManifestProductRule[]>([]);

  // Recycle Bin Filters & Restore State (Tab 5)
  const [trashSearch, setTrashSearch] = useState<string>('');
  const [trashDpFilter, setTrashDpFilter] = useState<string>('ALL');
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // Integrated Sync Hub State (Default: Scan ALL Manifests on Portal)
  const [syncModeTab, setSyncModeTab] = useState<'smart' | 'validity_only' | 'catalog_only'>(
    'smart'
  );
  const [smartValidityScope, setSmartValidityScope] = useState<
    'all' | 'new_and_active' | 'new_only'
  >('all');
  const [scanSiteId, setScanSiteId] = useState<string>('');
  const [scanDpId, setScanDpId] = useState<string>('ALL');
  const [scanBeneficiaryReport, setScanBeneficiaryReport] = useState<string>('');
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);
  const [activeJobs, setActiveJobs] = useState<JobStatusItem[]>([]);

  // Multi-select checkboxes for Targeted Scan
  const [selectedForScanIds, setSelectedForScanIds] = useState<Record<string, boolean>>({});

  // Registry Filters
  const [selectedDpDropdown, setSelectedDpDropdown] = useState<string>('ALL_GROUPED');
  const [portalFilter, setPortalFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [issueFilter, setIssueFilter] = useState<
    'all' | 'pending_review' | 'needs_mapping' | 'approved'
  >('all');
  const [searchText, setSearchText] = useState<string>('');
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [collapsedDpGroups, setCollapsedDpGroups] = useState<Record<string, boolean>>({});

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Universal Auto-Routing State (Tab 2)
  const [campRoutingEdits, setCampRoutingEdits] = useState<
    Record<string, { campName: string; dpId: string; keywords: string }>
  >({});
  const [savingCampId, setSavingCampId] = useState<string | null>(null);
  const [showAddCampForm, setShowAddCampForm] = useState<boolean>(false);
  const [newCampName, setNewCampName] = useState<string>('');
  const [newCampDpId, setNewCampDpId] = useState<string>('');
  const [newCampKeywords, setNewCampKeywords] = useState<string>('');
  const [addingCamp, setAddingCamp] = useState<boolean>(false);

  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [typeNameInput, setTypeNameInput] = useState<string>('');
  const [typeKeywordsInput, setTypeKeywordsInput] = useState<string>('');
  const [typeDefaultCatInput, setTypeDefaultCatInput] = useState<
    'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped'
  >('manual_only');
  const [typeHhCalcModeInput, setTypeHhCalcModeInput] = useState<HhCalcMode>('sum_item_hh');
  const [typeDefaultReportInput, setTypeDefaultReportInput] = useState<string>('');
  const [typeDefaultProdRows, setTypeDefaultProdRows] = useState<TypeDefaultProductItem[]>([]);
  const [typeProductSearch, setTypeProductSearch] = useState<string>('');
  const [typeAutoSyncOnSave, setTypeAutoSyncOnSave] = useState<boolean>(true);
  const [typeSyncIncludeInactive, setTypeSyncIncludeInactive] = useState<boolean>(false);
  const [savingTypeRule, setSavingTypeRule] = useState<boolean>(false);

  // Interactive Text Extractor (Section B)
  const [sampleManifestId, setSampleManifestId] = useState<string>('');
  const [selectedSnippet, setSelectedSnippet] = useState<string>('');

  // Apply Universal Rules Modal
  const [applyModalOpen, setApplyModalOpen] = useState<boolean>(false);
  const [applyMode, setApplyMode] = useState<'fill_missing' | 'resync_pending'>('fill_missing');
  const [applyIncludeInactive, setApplyIncludeInactive] = useState<boolean>(false);
  const [applyingRules, setApplyingRules] = useState<boolean>(false);

  // Manifest Review & Edit Modal
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [savingManifest, setSavingManifest] = useState<boolean>(false);
  const [formId, setFormId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formCode, setFormCode] = useState<string>('');
  const [formPortalSiteId, setFormPortalSiteId] = useState<string>('');
  const [formPortalManifestName, setFormPortalManifestName] = useState<string>('');
  const [formCampId, setFormCampId] = useState<string>('');
  const [formDpId, setFormDpId] = useState<string>('');
  const [formManifestType, setFormManifestType] = useState<string>('');
  const [formOtherTypeDesc, setFormOtherTypeDesc] = useState<string>('');
  const [formValidFrom, setFormValidFrom] = useState<string>('');
  const [formValidTo, setFormValidTo] = useState<string>('');
  const [formStatusOverride, setFormStatusOverride] = useState<
    'auto' | 'force_active' | 'force_inactive'
  >('auto');
  const [formReportCategory, setFormReportCategory] = useState<
    'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped'
  >('manual_only');
  const [formHhCalcMode, setFormHhCalcMode] = useState<'inherit' | HhCalcMode>('inherit');
  const [formSourceDailyReport, setFormSourceDailyReport] = useState<string>('');
  const [formTargetTotal, setFormTargetTotal] = useState<number>(0);
  const [formProductRules, setFormProductRules] = useState<ManifestProductRule[]>([]);
  const [productSearchFilter, setProductSearchFilter] = useState<string>('');

  // Bulk Approve Modal
  const [bulkApproveIds, setBulkApproveIds] = useState<string[] | null>(null);

  // Common Master Password Protected Delete Modal (Soft Trash & Permanent Delete)
  const [deletePasswordSession, setDeletePasswordSession] = useState<string>('');
  const [deleteUnlocked, setDeleteUnlocked] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'manifest' | 'permanent_manifest' | 'manifest_type' | 'product_keyword_rule' | 'camp';
    id: string;
    label: string;
    submittedReportCount?: number;
  } | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deletePassInput, setDeletePassInput] = useState<string>('');
  const [deleteTypedConfirm, setDeleteTypedConfirm] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string>('');
  const [deleteSubmitting, setDeleteSubmitting] = useState<boolean>(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6500);
  };

  useEffect(() => {
    const today = getTodayDhaka();
    setTodayDhaka(today);
    setSelectedDate((prev) => prev || today);
    setSelectedMonth((prev) => prev || today.slice(0, 7));
  }, []);

  const fetchData = async (jobIdsOverride?: string[]) => {
    try {
      const targetJobs = jobIdsOverride !== undefined ? jobIdsOverride : activeJobIds;
      const url =
        targetJobs.length > 0
          ? `/api/dp/manifests?jobIds=${encodeURIComponent(targetJobs.join(','))}`
          : '/api/dp/manifests';
      const res = await fetch(url, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load manifest registry');

      if (data.today_dhaka) {
        setTodayDhaka(data.today_dhaka);
        setSelectedDate((prev) => prev || data.today_dhaka);
        setSelectedMonth((prev) => prev || String(data.today_dhaka).slice(0, 7));
      }
      setSites(data.sites || []);
      setCamps(data.camps || []);
      setDps(data.distribution_points || []);
      setManifestTypes(data.manifest_types || []);
      setTypeDefaultProducts(data.type_default_products || []);
      setProductKeywordRules(data.product_keyword_rules || []);
      setProducts(data.products || []);
      setCatalogReports(data.catalog_reports || []);
      setManifests(data.manifests || []);
      setTrashedManifests(data.trashed_manifests || []);
      setManifestItems(data.manifest_items || []);
      setWorkers(data.workers || []);

      if (data.worker?.status) setWorkerStatus(data.worker.status);
      if (typeof data.worker?.online_count === 'number') {
        setOnlineWorkerCount(data.worker.online_count);
      }

      if (!defaultWorkerInitialized.current && data.default_target_worker) {
        defaultWorkerInitialized.current = true;
        setTargetWorkerId(data.default_target_worker);
      }

      const nextCampMap: Record<string, { campName: string; dpId: string; keywords: string }> = {};
      for (const c of data.camps || []) {
        nextCampMap[c.id] = {
          campName: c.camp_name || '',
          dpId: c.distribution_point_id || '',
          keywords: (c.match_keywords || []).join(', '),
        };
      }
      setCampRoutingEdits(nextCampMap);

      if (!scanSiteId && data.sites && data.sites.length > 0) {
        setScanSiteId(data.sites[0].id);
      }

      if (Array.isArray(data.jobs) && targetJobs.length > 0) {
        setActiveJobs(data.jobs);
        const allFinished =
          data.jobs.length === targetJobs.length &&
          data.jobs.every((j: JobStatusItem) => j.status === 'done' || j.status === 'error');
        if (allFinished) {
          setActiveJobIds([]);
          const hasErr = data.jobs.some((j: JobStatusItem) => j.status === 'error');
          if (hasErr) {
            showNotice('err', 'Sync finished with warnings. Check live log below.');
          } else {
            showNotice(
              'ok',
              'Sync completed! Master Manifests and DP Live Catalog are now up to date.'
            );
          }
        }
      }
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const intervalMs = activeJobIds.length > 0 ? 2500 : 12000;
    const timer = setInterval(() => {
      fetchData(activeJobIds);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeJobIds, scanSiteId]);

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/dp/manifests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  const siteById = (id: string | null) => sites.find((s) => s.id === id) || null;
  const siteNameById = (id: string | null) => siteById(id)?.site_name || 'Manual / Legacy';
  const campNameById = (id: string | null) =>
    camps.find((c) => c.id === id)?.camp_name || 'Unassigned';
  const dpNameById = (id: string | null) =>
    dps.find((d) => d.id === id)?.name || 'Unassigned DP';
  const productById = (id: string) => products.find((p) => p.id === id);
  const itemsForManifest = (manifestId: string) =>
    manifestItems.filter((it) => it.manifest_id === manifestId);
  const defaultProductsForType = (typeId: string) =>
    typeDefaultProducts.filter((p) => p.manifest_type_id === typeId);

  const resolveEffectiveHhMode = (m: MasterManifest) => {
    const matchedType = manifestTypes.find(
      (t) => m.manifest_type && t.name.toLowerCase() === m.manifest_type.trim().toLowerCase()
    );
    const inheritedMode: HhCalcMode = isValidHhMode(matchedType?.hh_calc_mode)
      ? matchedType!.hh_calc_mode
      : 'sum_item_hh';
    const isOverride = isValidHhMode(m.hh_calc_mode);
    const mode: HhCalcMode = isOverride ? (m.hh_calc_mode as HhCalcMode) : inheritedMode;
    return {
      mode,
      isOverride,
      inheritedMode,
      meta: HH_CALC_MODE_META[mode],
    };
  };

  const selectedScanSiteObj = siteById(scanSiteId);
  const beneficiaryReportsForScanSite = catalogReports.filter(
    (r) => r.site_id === scanSiteId && r.report_name.toLowerCase().includes('beneficiary')
  );

  const unlinkedManualCount = manifests.filter(
    (m) => !m.portal_site_id || !m.portal_manifest_name
  ).length;

  const enrichedManifests = manifests.map((m) => ({
    ...m,
    effectiveActive: computeActiveForPeriod(m, validityMode, selectedDate, selectedMonth),
    mappedItems: itemsForManifest(m.id),
  }));

  const periodLabel =
    validityMode === 'month'
      ? `Month: ${selectedMonth ? getMonthBounds(selectedMonth).label : '...'}`
      : `Date: ${selectedDate || '...'}`;

  const portalScopedManifests = enrichedManifests.filter((m) => {
    if (portalFilter === 'MANUAL') return !m.portal_site_id;
    if (portalFilter !== 'ALL') return m.portal_site_id === portalFilter;
    return true;
  });

  const activeTotalCount = portalScopedManifests.filter((m) => m.effectiveActive).length;
  const inactiveTotalCount = portalScopedManifests.length - activeTotalCount;
  const pendingReviewCount = portalScopedManifests.filter(
    (m) => m.review_status === 'pending_review'
  ).length;
  const unassignedOrUnmappedCount = portalScopedManifests.filter(
    (m) =>
      m.effectiveActive &&
      (!m.distribution_point_id || !m.manifest_type || m.mappedItems.length === 0)
  ).length;

  const portalBreakdown = sites.map((s) => {
    const allForSite = enrichedManifests.filter((m) => m.portal_site_id === s.id);
    const activeForSite = allForSite.filter((m) => m.effectiveActive).length;
    return {
      id: s.id,
      name: s.site_name,
      active: activeForSite,
      inactive: allForSite.length - activeForSite,
      total: allForSite.length,
    };
  });
  const manualOnlyAll = enrichedManifests.filter((m) => !m.portal_site_id);
  const manualOnlyActive = manualOnlyAll.filter((m) => m.effectiveActive).length;

  const dpCountsMap = new Map<string, { total: number; active: number; needsMapping: number }>();
  for (const m of portalScopedManifests) {
    if (!showInactive && !m.effectiveActive) continue;
    const key = m.distribution_point_id || 'UNASSIGNED';
    const cur = dpCountsMap.get(key) || { total: 0, active: 0, needsMapping: 0 };
    cur.total++;
    if (m.effectiveActive) cur.active++;
    if (!m.distribution_point_id || !m.manifest_type || m.mappedItems.length === 0) {
      cur.needsMapping++;
    }
    dpCountsMap.set(key, cur);
  }

  const filteredManifests = portalScopedManifests.filter((m) => {
    if (!showInactive && !m.effectiveActive) return false;
    if (typeFilter === 'MISSING' && m.manifest_type) return false;
    if (
      typeFilter !== 'ALL' &&
      typeFilter !== 'MISSING' &&
      (m.manifest_type || '').toLowerCase() !== typeFilter.toLowerCase()
    ) {
      return false;
    }
    if (issueFilter === 'pending_review' && m.review_status !== 'pending_review') return false;
    if (issueFilter === 'approved' && m.review_status !== 'approved') return false;
    if (
      issueFilter === 'needs_mapping' &&
      m.distribution_point_id &&
      m.manifest_type &&
      m.mappedItems.length > 0
    ) {
      return false;
    }
    if (selectedDpDropdown === 'UNASSIGNED' && m.distribution_point_id) return false;
    if (
      selectedDpDropdown !== 'ALL_GROUPED' &&
      selectedDpDropdown !== 'UNASSIGNED' &&
      m.distribution_point_id !== selectedDpDropdown
    ) {
      return false;
    }
    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      const hit =
        (m.title || '').toLowerCase().includes(q) ||
        (m.portal_manifest_name || '').toLowerCase().includes(q) ||
        (m.manifest_type || '').toLowerCase().includes(q) ||
        dpNameById(m.distribution_point_id).toLowerCase().includes(q) ||
        campNameById(m.camp_id).toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const filteredTrashedManifests = trashedManifests.filter((m) => {
    if (trashDpFilter === 'UNASSIGNED' && m.distribution_point_id) return false;
    if (
      trashDpFilter !== 'ALL' &&
      trashDpFilter !== 'UNASSIGNED' &&
      m.distribution_point_id !== trashDpFilter
    ) {
      return false;
    }
    if (trashSearch.trim()) {
      const q = trashSearch.trim().toLowerCase();
      return (
        (m.title || '').toLowerCase().includes(q) ||
        (m.portal_manifest_name || '').toLowerCase().includes(q) ||
        (m.manifest_type || '').toLowerCase().includes(q) ||
        (m.deleted_by || '').toLowerCase().includes(q) ||
        dpNameById(m.distribution_point_id).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const visibleActivePortalManifests = filteredManifests.filter(
    (m) => m.effectiveActive && m.portal_site_id && (m.portal_manifest_name || m.title)
  );
  const allVisibleActiveChecked =
    visibleActivePortalManifests.length > 0 &&
    visibleActivePortalManifests.every((m) => selectedForScanIds[m.id]);

  const handleToggleSelectAllActive = () => {
    if (visibleActivePortalManifests.length === 0) return;
    setSelectedForScanIds((prev) => {
      const next = { ...prev };
      for (const m of visibleActivePortalManifests) {
        next[m.id] = !allVisibleActiveChecked;
      }
      return next;
    });
  };

  const selectedScanManifests = enrichedManifests.filter(
    (m) => selectedForScanIds[m.id] && m.portal_site_id && (m.portal_manifest_name || m.title)
  );

  const toggleScanCheckbox = (id: string) => {
    setSelectedForScanIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleGroupScanCheckboxes = (groupItems: typeof enrichedManifests) => {
    const portalLinked = groupItems.filter((m) => m.portal_site_id);
    if (portalLinked.length === 0) return;
    const allChecked = portalLinked.every((m) => selectedForScanIds[m.id]);
    setSelectedForScanIds((prev) => {
      const next = { ...prev };
      for (const m of portalLinked) {
        next[m.id] = !allChecked;
      }
      return next;
    });
  };

  const ensureWorkerReady = (): boolean => {
    if (workerStatus === 'offline') {
      showNotice(
        'err',
        'No online Daily Helper worker PC detected. Make sure Daily Helper is running on an office PC.'
      );
      return false;
    }
    if (targetWorkerId !== 'AUTO') {
      const targetPc = workers.find((w) => w.worker_id === targetWorkerId);
      if (targetPc && (targetPc.status === 'offline' || targetPc.status === 'paused')) {
        showNotice(
          'err',
          `Selected PC "${targetPc.worker_name}" is currently ${targetPc.status.toUpperCase()}. Switch Target PC to Auto or resume it.`
        );
        return false;
      }
    }
    return true;
  };

  // Optional 1-Click Direct Re-Scan for ANY single manifest
  const handleSyncSingleManifest = async (m: MasterManifest) => {
    if (!ensureWorkerReady()) return;
    if (!m.portal_site_id) {
      showNotice('err', 'This manifest is not linked to a GDT portal yet.');
      return;
    }
    const targetName = (m.portal_manifest_name || m.title || '').trim();
    if (!targetName) return;

    try {
      setActiveJobs([]);
      const res = await callApi('trigger_validity_sync', {
        site_batches: [
          {
            site_id: m.portal_site_id,
            beneficiary_report_name:
              m.portal_site_id === scanSiteId ? scanBeneficiaryReport || undefined : undefined,
            target_manifests: [targetName],
          },
        ],
        target_worker_id: targetWorkerId,
        show_browser: showBrowser,
      });
      setActiveJobIds(res.job_ids || []);
      showNotice('ok', `Direct GDT validity & progress re-scan queued for "${targetName}"...`);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleTriggerSmartSync = async () => {
    if (!ensureWorkerReady()) return;
    if (!scanSiteId) {
      showNotice('err', 'Please select a portal first.');
      return;
    }
    try {
      setActiveJobs([]);
      const res = await callApi('trigger_smart_sync', {
        site_id: scanSiteId,
        validity_scope: smartValidityScope,
        beneficiary_report_name: scanBeneficiaryReport || undefined,
        target_worker_id: targetWorkerId,
        show_browser: showBrowser,
      });
      setActiveJobIds(res.job_ids || (res.job?.id ? [res.job.id] : []));
      showNotice(
        'ok',
        `Smart Sync started for ${siteNameById(scanSiteId)} (HTML Catalog + ${
          smartValidityScope === 'new_only'
            ? 'New Manifests Only'
            : smartValidityScope === 'new_and_active'
            ? 'New & Active Manifests'
            : 'ALL Manifests on Portal'
        }).`
      );
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleTriggerCatalogOnlySync = async () => {
    if (!ensureWorkerReady()) return;
    if (!scanSiteId) {
      showNotice('err', 'Please select a portal first.');
      return;
    }
    try {
      setActiveJobs([]);
      const res = await callApi('trigger_catalog_sync', {
        site_id: scanSiteId,
        target_worker_id: targetWorkerId,
        show_browser: showBrowser,
      });
      setActiveJobIds(res.job_ids || (res.job?.id ? [res.job.id] : []));
      showNotice('ok', `Whole HTML Catalog sync started for ${siteNameById(scanSiteId)}.`);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleTriggerValidityScan = async (
    scanMode: 'all_or_dp' | 'active_only' | 'recent_expired' | 'selected_checked'
  ) => {
    if (!ensureWorkerReady()) return;

    if (scanMode === 'selected_checked') {
      if (selectedScanManifests.length === 0) {
        showNotice('err', 'Check at least one portal-linked manifest below to scan.');
        return;
      }

      const bySite = new Map<string, string[]>();
      for (const m of selectedScanManifests) {
        const sId = m.portal_site_id!;
        const list = bySite.get(sId) || [];
        const name = (m.portal_manifest_name || m.title).trim();
        if (name && !list.includes(name)) list.push(name);
        bySite.set(sId, list);
      }

      const site_batches = Array.from(bySite.entries()).map(([sId, names]) => ({
        site_id: sId,
        beneficiary_report_name: sId === scanSiteId ? scanBeneficiaryReport || undefined : undefined,
        target_manifests: names,
      }));

      try {
        setActiveJobs([]);
        const res = await callApi('trigger_validity_sync', {
          site_batches,
          target_worker_id: targetWorkerId,
          show_browser: showBrowser,
        });
        setActiveJobIds(res.job_ids || []);
        showNotice('ok', res.message);
      } catch (err: any) {
        showNotice('err', err.message);
      }
      return;
    }

    if (!scanSiteId) {
      showNotice('err', 'Please select a portal to scan.');
      return;
    }

    if (scanMode === 'recent_expired') {
      try {
        setActiveJobs([]);
        const res = await callApi('trigger_validity_sync', {
          site_id: scanSiteId,
          filter_dp_id: scanDpId !== 'ALL' ? scanDpId : undefined,
          scan_preset: 'recent_expired',
          recent_expired_days: 90,
          beneficiary_report_name: scanBeneficiaryReport || undefined,
          target_worker_id: targetWorkerId,
          show_browser: showBrowser,
        });
        setActiveJobIds(res.job_ids || (res.job?.id ? [res.job.id] : []));
        showNotice(
          'ok',
          `Checking ${res.matched_count || ''} expired manifest(s) (last 90 days) for GDT date extensions...`
        );
      } catch (err: any) {
        showNotice('err', err.message);
      }
      return;
    }

    if (scanMode === 'active_only') {
      const activeNames = enrichedManifests
        .filter((m) => {
          if (m.portal_site_id !== scanSiteId || !m.portal_manifest_name) return false;
          if (!m.effectiveActive) return false;
          if (scanDpId !== 'ALL' && m.distribution_point_id !== scanDpId) return false;
          return true;
        })
        .map((m) => m.portal_manifest_name as string);

      if (activeNames.length === 0) {
        showNotice(
          'err',
          `No active manifests found for ${siteNameById(scanSiteId)}${
            scanDpId !== 'ALL' ? ` (${dpNameById(scanDpId)})` : ''
          } in ${periodLabel}.`
        );
        return;
      }

      try {
        setActiveJobs([]);
        const res = await callApi('trigger_validity_sync', {
          site_id: scanSiteId,
          beneficiary_report_name: scanBeneficiaryReport || undefined,
          target_manifests: activeNames,
          target_worker_id: targetWorkerId,
          show_browser: showBrowser,
        });
        setActiveJobIds(res.job_ids || (res.job?.id ? [res.job.id] : []));
        showNotice('ok', `Refreshing ${activeNames.length} active manifest(s) (${periodLabel})...`);
      } catch (err: any) {
        showNotice('err', err.message);
      }
      return;
    }

    try {
      setActiveJobs([]);
      const res = await callApi('trigger_validity_sync', {
        site_id: scanSiteId,
        filter_dp_id: scanDpId !== 'ALL' ? scanDpId : undefined,
        beneficiary_report_name: scanBeneficiaryReport || undefined,
        target_worker_id: targetWorkerId,
        show_browser: showBrowser,
      });
      setActiveJobIds(res.job_ids || (res.job?.id ? [res.job.id] : []));
      showNotice(
        'ok',
        scanDpId !== 'ALL'
          ? `DP-scoped validity scan started for ${dpNameById(scanDpId)} on ${siteNameById(
              scanSiteId
            )} (${res.matched_count || ''} manifests).`
          : `Full Page-1 validity scan started for ALL manifests on ${siteNameById(scanSiteId)}.`
      );
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Universal Routing Handlers
  const handleSaveCampRouting = async (campId: string) => {
    const edit = campRoutingEdits[campId];
    if (!edit) return;
    setSavingCampId(campId);
    try {
      const res = await callApi('save_camp_routing', {
        id: campId,
        camp_name: edit.campName,
        distribution_point_id: edit.dpId || null,
        keywords_text: edit.keywords,
      });
      await fetchData();
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSavingCampId(null);
    }
  };

  const handleCreateCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCampName.trim()) {
      showNotice('err', 'Please enter a Camp Name.');
      return;
    }
    setAddingCamp(true);
    try {
      const res = await callApi('create_camp_routing', {
        camp_name: newCampName.trim(),
        distribution_point_id: newCampDpId || null,
        keywords_text: newCampKeywords,
      });
      await fetchData();
      setNewCampName('');
      setNewCampDpId('');
      setNewCampKeywords('');
      setShowAddCampForm(false);
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setAddingCamp(false);
    }
  };

  const resetTypeRuleForm = () => {
    setEditingTypeId(null);
    setTypeNameInput('');
    setTypeKeywordsInput('');
    setTypeDefaultCatInput('manual_only');
    setTypeHhCalcModeInput('sum_item_hh');
    setTypeDefaultReportInput('');
    setTypeDefaultProdRows([]);
    setTypeProductSearch('');
    setTypeAutoSyncOnSave(true);
    setTypeSyncIncludeInactive(false);
    setSelectedSnippet('');
  };

  const loadTypeIntoEditor = (t: ManifestTypeItem) => {
    setEditingTypeId(t.id);
    setTypeNameInput(t.name);
    setTypeKeywordsInput((t.match_keywords || []).join(', '));
    setTypeDefaultCatInput(t.default_report_category || 'manual_only');
    setTypeHhCalcModeInput(isValidHhMode(t.hh_calc_mode) ? t.hh_calc_mode : 'sum_item_hh');
    setTypeDefaultReportInput(t.default_source_daily_report || '');
    setTypeDefaultProdRows(
      defaultProductsForType(t.id).map((p) => ({
        id: p.id,
        product_id: p.product_id,
        qty_per_hh: Number(p.qty_per_hh) || 1,
        report_column_header: p.report_column_header || '',
      }))
    );
    setTypeAutoSyncOnSave(true);
    setSelectedSnippet('');
  };

  const appendKeywordToTypeInput = (kw: string) => {
    const clean = kw.trim();
    if (!clean) return;
    const existing = typeKeywordsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (existing.some((s) => s.toLowerCase() === clean.toLowerCase())) return;
    setTypeKeywordsInput([...existing, clean].join(', '));
  };

  const handleSaveTypeRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typeNameInput.trim()) return;
    setSavingTypeRule(true);
    try {
      const res = await callApi('save_manifest_type_rule', {
        id: editingTypeId,
        name: typeNameInput,
        keywords_text: typeKeywordsInput,
        default_report_category: typeDefaultCatInput,
        default_source_daily_report: typeDefaultReportInput,
        hh_calc_mode: typeHhCalcModeInput,
        default_products: typeDefaultProdRows.map((r) => ({ ...r, qty_per_hh: 1 })),
        sync_missing_to_manifests: typeAutoSyncOnSave,
        include_inactive: typeSyncIncludeInactive,
      });
      await fetchData();
      resetTypeRuleForm();
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSavingTypeRule(false);
    }
  };

  const handleExecuteUniversalRouting = async () => {
    setApplyingRules(true);
    try {
      const res = await callApi('apply_universal_rules', {
        mode: applyMode,
        include_inactive: applyIncludeInactive,
      });
      await fetchData();
      setApplyModalOpen(false);
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setApplyingRules(false);
    }
  };

  const handleSaveProductKeywordRule = async (payload: {
    id: string | null;
    rule_name: string;
    keywords_text: string;
    product_ids: string[];
    apply_to_type: string | null;
  }) => {
    try {
      const res = await callApi('save_product_keyword_rule', payload);
      await fetchData();
      showNotice('ok', res.message);
      return res.message as string;
    } catch (err: any) {
      showNotice('err', err.message);
      throw err;
    }
  };

  const handleApplyProductKeywordRules = async (ruleId?: string, includeInactive?: boolean) => {
    try {
      const res = await callApi('apply_product_keyword_rules', {
        rule_id: ruleId || undefined,
        include_inactive: Boolean(includeInactive),
      });
      await fetchData();
      showNotice('ok', res.message);
      return res.message as string;
    } catch (err: any) {
      showNotice('err', err.message);
      throw err;
    }
  };

  const handleMoveManifestCategory = async (
    manifestId: string,
    targetTypeName: string | null
  ) => {
    try {
      const res = await callApi('move_manifest_category', {
        manifest_id: manifestId,
        target_type_name: targetTypeName || 'UNCATEGORIZED',
      });
      await fetchData();
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleQuickAddManifestProduct = async (manifestId: string, productId: string) => {
    try {
      const res = await callApi('quick_add_manifest_product', {
        manifest_id: manifestId,
        product_id: productId,
      });
      await fetchData();
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleQuickRemoveManifestProduct = async (itemId: string) => {
    try {
      const res = await callApi('quick_remove_manifest_product', { item_id: itemId });
      await fetchData();
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Restore Manifest from Recycle Bin (1-Click Recovery)
  const handleRestoreManifest = async (m: MasterManifest) => {
    setRestoringId(m.id);
    try {
      const res = await callApi('restore_manifest', { id: m.id });
      await fetchData();
      showNotice('ok', res.message || `Manifest "${m.title}" restored!`);
    } catch (err: any) {
      showNotice('err', err.message || 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  };

  // Manifest Review Modal Handlers
  const openEditModal = (m: MasterManifest | null) => {
    setProductSearchFilter('');
    if (m) {
      setFormId(m.id);
      setFormTitle(m.title || '');
      setFormCode(m.manifest_code || '');
      setFormPortalSiteId(m.portal_site_id || '');
      setFormPortalManifestName(m.portal_manifest_name || '');
      setFormCampId(m.camp_id || '');
      setFormDpId(m.distribution_point_id || '');
      setFormManifestType(m.manifest_type || '');
      setFormOtherTypeDesc(m.other_type_desc || '');
      setFormValidFrom(m.valid_from || '');
      setFormValidTo(m.valid_to || '');
      setFormStatusOverride(m.status_override || 'auto');
      setFormReportCategory(m.report_category || 'manual_only');
      setFormHhCalcMode(isValidHhMode(m.hh_calc_mode) ? m.hh_calc_mode : 'inherit');
      setFormSourceDailyReport(m.source_daily_report_name || '');
      setFormTargetTotal(m.target_total || 0);
      setFormProductRules(
        itemsForManifest(m.id).map((it) => ({
          id: it.id,
          product_id: it.product_id,
          qty_per_hh: Number(it.qty_per_hh) || 1,
          report_column_header: it.report_column_header || '',
          target_qty: it.target_qty || 0,
          distributed_qty: it.distributed_qty || 0,
        }))
      );
    } else {
      setFormId(null);
      setFormTitle('');
      setFormCode('');
      setFormPortalSiteId('');
      setFormPortalManifestName('');
      setFormCampId('');
      setFormDpId('');
      setFormManifestType('');
      setFormOtherTypeDesc('');
      setFormValidFrom(selectedDate || todayDhaka);
      setFormValidTo('');
      setFormStatusOverride('auto');
      setFormReportCategory('manual_only');
      setFormHhCalcMode('inherit');
      setFormSourceDailyReport('');
      setFormTargetTotal(0);
      setFormProductRules([]);
    }
    setEditModalOpen(true);
  };

  const applySelectedTypeDefaultsToForm = (typeName: string, forceReplaceProducts: boolean) => {
    const typeRow = manifestTypes.find(
      (t) => t.name.toLowerCase() === typeName.trim().toLowerCase()
    );
    if (!typeRow) return;

    if (typeRow.default_report_category) {
      setFormReportCategory(typeRow.default_report_category);
    }
    if (typeRow.default_source_daily_report) {
      setFormSourceDailyReport(typeRow.default_source_daily_report);
    }

    const defProds = defaultProductsForType(typeRow.id);
    if (defProds.length > 0 && (forceReplaceProducts || formProductRules.length === 0)) {
      setFormProductRules(
        defProds.map((dp) => ({
          product_id: dp.product_id,
          qty_per_hh: 1,
          report_column_header: dp.report_column_header || '',
          target_qty: 0,
        }))
      );
    }
  };

  const handleSaveManifest = async (reviewStatus: 'pending_review' | 'approved') => {
    if (!formTitle.trim()) {
      showNotice('err', 'Manifest title is required.');
      return;
    }
    setSavingManifest(true);
    try {
      const res = await callApi('save_manifest', {
        id: formId,
        title: formTitle,
        manifest_code: formCode,
        portal_site_id: formPortalSiteId || null,
        portal_manifest_name: formPortalManifestName || null,
        camp_id: formCampId || null,
        distribution_point_id: formDpId || null,
        manifest_type: formManifestType || null,
        other_type_desc: formManifestType === 'Other' ? formOtherTypeDesc : null,
        valid_from: formValidFrom || null,
        valid_to: formValidTo || null,
        status_override: formStatusOverride,
        review_status: reviewStatus,
        report_category: formReportCategory,
        source_daily_report_name: formSourceDailyReport || null,
        hh_calc_mode: formHhCalcMode === 'inherit' ? null : formHhCalcMode,
        target_total: formTargetTotal,
        items: formProductRules.map((it) => ({ ...it, qty_per_hh: Number(it.qty_per_hh) || 1 })),
      });
      await fetchData();
      setEditModalOpen(false);
      showNotice('ok', res.message || 'Saved successfully.');
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSavingManifest(false);
    }
  };

  const handleQuickApprove = async (ids: string[]) => {
    try {
      const res = await callApi('approve_manifests', { ids });
      await fetchData();
      setBulkApproveIds(null);
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleQuickStatusOverride = async (
    m: MasterManifest,
    nextOverride: 'auto' | 'force_active' | 'force_inactive'
  ) => {
    try {
      const res = await callApi('update_status_override', {
        id: m.id,
        status_override: nextOverride,
        valid_from: m.valid_from,
        valid_to: m.valid_to,
      });
      await fetchData();
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Protected Delete Modal Handlers (Common Master Password)
  const openDeleteModal = (target: {
    kind: 'manifest' | 'permanent_manifest' | 'manifest_type' | 'product_keyword_rule' | 'camp';
    id: string;
    label: string;
    submittedReportCount?: number;
  }) => {
    setDeleteTarget(target);
    setDeleteError('');
    setDeleteTypedConfirm('');
    setDeletePassInput(deleteUnlocked ? deletePasswordSession : '');
    setDeleteStep(deleteUnlocked ? 2 : 1);
    setDeleteSubmitting(false);
  };

  const handleVerifyDeletePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    setDeleteSubmitting(true);
    try {
      await callApi('verify_master_password', {}, deletePassInput);
      setDeletePasswordSession(deletePassInput);
      setDeleteUnlocked(true);
      setDeleteStep(2);
    } catch (err: any) {
      setDeleteError(err.message || 'Invalid Common Master Password.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError('');
    setDeleteSubmitting(true);
    try {
      const actionName =
        deleteTarget.kind === 'camp'
          ? 'delete_camp'
          : deleteTarget.kind === 'manifest_type'
          ? 'delete_manifest_type'
          : deleteTarget.kind === 'product_keyword_rule'
          ? 'delete_product_keyword_rule'
          : deleteTarget.kind === 'permanent_manifest'
          ? 'permanent_delete_manifest'
          : 'delete_manifest';
      const res = await callApi(
        actionName,
        { id: deleteTarget.id },
        deletePasswordSession || deletePassInput
      );
      await fetchData();
      setDeleteTarget(null);
      showNotice('ok', res.message);
    } catch (err: any) {
      setDeleteError(err.message || 'Delete failed.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const groupedManifestSections = (() => {
    const groups: {
      groupKey: string;
      dpName: string;
      linkedCampsLabel: string;
      isUnassigned: boolean;
      items: typeof filteredManifests;
    }[] = [];

    const byKey = new Map<string, typeof filteredManifests>();
    for (const m of filteredManifests) {
      const key = m.distribution_point_id || 'UNASSIGNED';
      const list = byKey.get(key) || [];
      list.push(m);
      byKey.set(key, list);
    }

    const unassigned = byKey.get('UNASSIGNED');
    if (unassigned && unassigned.length > 0) {
      unassigned.sort((a, b) => Number(b.effectiveActive) - Number(a.effectiveActive));
      groups.push({
        groupKey: 'UNASSIGNED',
        dpName: 'Unassigned DP / Needs Manual Routing',
        linkedCampsLabel: 'Assign Camp / DP manually or apply Universal Rules',
        isUnassigned: true,
        items: unassigned,
      });
    }

    for (const dp of dps) {
      const list = byKey.get(dp.id);
      if (!list || list.length === 0) continue;
      list.sort((a, b) => {
        if (a.effectiveActive !== b.effectiveActive) return a.effectiveActive ? -1 : 1;
        return (a.sort_order || 9999) - (b.sort_order || 9999);
      });
      const mappedCampNames = camps
        .filter((c) => c.distribution_point_id === dp.id)
        .map((c) => c.camp_name);
      groups.push({
        groupKey: dp.id,
        dpName: dp.name,
        linkedCampsLabel:
          mappedCampNames.length > 0
            ? `Linked Camps: ${mappedCampNames.join(', ')}`
            : dp.code || 'Distribution Point',
        isUnassigned: false,
        items: list,
      });
    }

    return groups;
  })();

  const visiblePendingIds = filteredManifests
    .filter((m) => m.review_status === 'pending_review')
    .map((m) => m.id);

  const typeEditorKeywordsArray = typeKeywordsInput
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  const liveTypeMatchPreview = (() => {
    const kws = [...typeEditorKeywordsArray];
    if (typeNameInput.trim()) kws.push(typeNameInput.trim());
    const cleanLower = kws.map((k) => k.toLowerCase()).filter(Boolean);
    if (cleanLower.length === 0) return [];
    return manifests.filter((m) => {
      const txt = (m.portal_manifest_name || m.title || '').toLowerCase();
      return cleanLower.some((kw) => txt.includes(kw));
    });
  })();

  const selectedSampleManifest =
    manifests.find((m) => m.id === sampleManifestId) || manifests[0] || null;
  const sampleManifestTokens = selectedSampleManifest
    ? splitManifestTokens(selectedSampleManifest.portal_manifest_name || selectedSampleManifest.title)
    : [];

  const filteredProductsForManifestModal = productSearchFilter.trim()
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(productSearchFilter.trim().toLowerCase()) ||
          (p.code || '').toLowerCase().includes(productSearchFilter.trim().toLowerCase())
      )
    : products;

  const filteredProductsForTypeModal = typeProductSearch.trim()
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(typeProductSearch.trim().toLowerCase()) ||
          (p.code || '').toLowerCase().includes(typeProductSearch.trim().toLowerCase())
      )
    : products;

  const dailyReportsForFormPortal = formPortalSiteId
    ? catalogReports.filter((r) => r.site_id === formPortalSiteId)
    : catalogReports;

  const matchedFormTypeRow = manifestTypes.find(
    (t) => formManifestType && t.name.toLowerCase() === formManifestType.toLowerCase()
  );
  const matchedFormTypeDefaults = matchedFormTypeRow
    ? defaultProductsForType(matchedFormTypeRow.id)
    : [];
  const inheritedFormHhMode: HhCalcMode = isValidHhMode(matchedFormTypeRow?.hh_calc_mode)
    ? matchedFormTypeRow!.hh_calc_mode
    : 'sum_item_hh';

  const allConsoleLogs = activeJobs.flatMap((j) =>
    (j.logs || []).map((l) => ({
      time: l.time,
      message: l.message,
    }))
  );
  const claimedWorkerNames = Array.from(
    new Set(activeJobs.map((j) => j.claimed_by_worker).filter(Boolean))
  ).join(', ');

  const refDateForRemaining = validityMode === 'date' ? selectedDate : todayDhaka;

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
      : workerStatus === 'busy'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/40';

  const isSoftManifestDelete = deleteTarget?.kind === 'manifest';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base md:text-xl font-black tracking-tight truncate">
              DP Master Manifest Registry &amp; Integrated Sync Hub
            </h1>
            <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
              Smart Sync, Universal Auto-Routing, Dynamic HH Rules, Safe Recycle Bin &amp;
              Manual-to-Auto Alignment
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${
                    workerStatus === 'busy' ? ' (Syncing)' : ''
                  }`
                : workerStatus === 'online'
                ? 'Worker: Online'
                : workerStatus === 'busy'
                ? 'Worker: Syncing...'
                : 'Workers: Offline'}
            </span>
            <button
              type="button"
              onClick={() => setApplyModalOpen(true)}
              className="text-xs font-black px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              ⚡ Apply Universal Rules
            </button>
            <button
              type="button"
              onClick={() => openEditModal(null)}
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
            >
              + Manual Manifest
            </button>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-sky-600 text-white hover:bg-sky-500"
            >
              Daily Report Generator
            </Link>
            <Link
              href="/automation/gdt-live"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500"
            >
              DP Live Reports
            </Link>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25"
            >
              DP Setup &amp; Vault
            </Link>
          </div>
        </div>
      </header>

      <div className="w-full max-w-[1680px] mx-auto p-3 sm:p-4 md:p-6 space-y-4">
        {notice && (
          <div
            className={`px-4 py-3 rounded-2xl text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Workspace 5-Tab Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-slate-300 pb-2.5">
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('registry')}
            className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
              activeWorkspaceTab === 'registry'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            1. Camp / DP Manifest Registry ({activeTotalCount} Active • {periodLabel})
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('routing')}
            className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
              activeWorkspaceTab === 'routing'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            2. Universal Auto-Routing, HH &amp; Product Rules ({manifestTypes.length} Types •{' '}
            {productKeywordRules.length} Keyword Rules)
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('category_board')}
            className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition cursor-pointer ${
              activeWorkspaceTab === 'category_board'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            3. Category Board (At-a-Glance &amp; Drag-Drop)
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('alignment')}
            className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition inline-flex items-center gap-2 cursor-pointer ${
              activeWorkspaceTab === 'alignment'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'bg-white border border-violet-200 text-violet-900 hover:bg-violet-50'
            }`}
          >
            <span>4. Manifest Alignment (Manual → Auto)</span>
            <span
              className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                activeWorkspaceTab === 'alignment'
                  ? 'bg-white text-violet-700'
                  : unlinkedManualCount > 0
                  ? 'bg-amber-500 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {unlinkedManualCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('recycle_bin')}
            className={`px-4 py-2 text-xs sm:text-sm font-extrabold rounded-xl transition inline-flex items-center gap-2 cursor-pointer ${
              activeWorkspaceTab === 'recycle_bin'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-white border border-rose-200 text-rose-900 hover:bg-rose-50'
            }`}
          >
            <span>5. 🗑️ Recycle Bin</span>
            <span
              className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                activeWorkspaceTab === 'recycle_bin'
                  ? 'bg-white text-rose-700'
                  : trashedManifests.length > 0
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {trashedManifests.length}
            </span>
          </button>
        </div>

        {/* SPACIOUS SHARED DATE & MONTH VALIDITY SWITCHER (Visible for Tab 1 & Tab 3) */}
        {(activeWorkspaceTab === 'registry' || activeWorkspaceTab === 'category_board') && (
          <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-black uppercase text-emerald-900">
                  Active Status Period:
                </span>
                <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setValidityMode('date')}
                    className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                      validityMode === 'date'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Specific Date
                  </button>
                  <button
                    type="button"
                    onClick={() => setValidityMode('month')}
                    className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                      validityMode === 'month'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Whole Month
                  </button>
                </div>

                {validityMode === 'date' ? (
                  <div className="w-full sm:w-[320px]">
                    <SportyDatePicker value={selectedDate} onChange={setSelectedDate} compact />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="text-xs font-bold px-3.5 py-2 rounded-xl border-2 border-emerald-300 bg-emerald-50/40 text-slate-900"
                    />
                    <span className="text-[11px] text-emerald-800 font-bold">
                      Valid anytime in {getMonthBounds(selectedMonth).label}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400 font-bold mr-1">Active by Portal:</span>
                {portalBreakdown.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => setPortalFilter(portalFilter === pb.id ? 'ALL' : pb.id)}
                    className={`px-2.5 py-1 rounded-full font-bold border transition cursor-pointer ${
                      portalFilter === pb.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50'
                    }`}
                  >
                    {pb.name}: {pb.active} Active / {pb.inactive} Inact.
                  </button>
                ))}
                {manualOnlyAll.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPortalFilter(portalFilter === 'MANUAL' ? 'ALL' : 'MANUAL')}
                    className={`px-2.5 py-1 rounded-full font-bold border transition cursor-pointer ${
                      portalFilter === 'MANUAL'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                    }`}
                  >
                    Manual: {manualOnlyActive} Active
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: CAMP / DP GROUPED REGISTRY + INTEGRATED SYNC HUB */}
        {activeWorkspaceTab === 'registry' && (
          <div className="space-y-4">
            {/* INTEGRATED SYNC HUB */}
            <div className="bg-white border-2 border-indigo-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black text-slate-900">
                    Integrated Portal Sync Hub (Master Manifests + DP Live Catalog)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Smart Sync scans ALL manifests present on the GDT portal by default so every
                    date extension &amp; target update is captured automatically, or use ↻ Sync on
                    any individual card.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-600">Target PC:</span>
                    <select
                      value={targetWorkerId}
                      onChange={(e) => setTargetWorkerId(e.target.value)}
                      className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50/40 text-slate-900 cursor-pointer"
                    >
                      <option value="AUTO">Auto (Any Free PC)</option>
                      {workers.map((w) => (
                        <option key={w.worker_id} value={w.worker_id}>
                          {w.worker_name} ({w.status.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedScanSiteObj && (
                    <span className="text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                      {selectedScanSiteObj.site_name} Catalog:{' '}
                      <strong className="text-slate-700">
                        {formatDhakaTime(selectedScanSiteObj.last_catalog_synced_at)}
                      </strong>
                    </span>
                  )}

                  <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBrowser}
                      onChange={(e) => setShowBrowser(e.target.checked)}
                    />
                    Show Browser
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSyncModeTab('smart')}
                  className={`flex-1 min-w-[200px] text-xs font-bold px-3 py-2 rounded-lg transition cursor-pointer ${
                    syncModeTab === 'smart'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  ⚡ Smart Sync (HTML Catalog + Full Validity)
                </button>
                <button
                  type="button"
                  onClick={() => setSyncModeTab('validity_only')}
                  className={`flex-1 min-w-[200px] text-xs font-bold px-3 py-2 rounded-lg transition cursor-pointer ${
                    syncModeTab === 'validity_only'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Manifest Validity Only (Details Beneficiary)
                </button>
                <button
                  type="button"
                  onClick={() => setSyncModeTab('catalog_only')}
                  className={`flex-1 min-w-[200px] text-xs font-bold px-3 py-2 rounded-lg transition cursor-pointer ${
                    syncModeTab === 'catalog_only'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Whole Catalog HTML Only (Reports &amp; Dropdowns)
                </button>
              </div>

              {syncModeTab === 'smart' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    value={scanSiteId}
                    onChange={(e) => {
                      setScanSiteId(e.target.value);
                      setScanBeneficiaryReport('');
                    }}
                    className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 bg-white min-w-[140px] cursor-pointer"
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        Portal: {s.site_name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={smartValidityScope}
                    onChange={(e) => setSmartValidityScope(e.target.value as any)}
                    className="text-xs font-semibold px-3 py-2 rounded-lg border border-indigo-300 bg-indigo-50/40 text-slate-900 min-w-[290px] cursor-pointer"
                  >
                    <option value="all">
                      Stage 2: Scan ALL Manifests on Portal (Recommended — Catches All Extensions)
                    </option>
                    <option value="new_and_active">
                      Stage 2: New + Active Manifests Only (Faster)
                    </option>
                    <option value="new_only">
                      Stage 2: New / Unscanned Manifests Only (Fastest)
                    </option>
                  </select>

                  <select
                    value={scanBeneficiaryReport}
                    onChange={(e) => setScanBeneficiaryReport(e.target.value)}
                    className="text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white min-w-[220px] cursor-pointer"
                  >
                    <option value="">Auto-detect Details Beneficiary Report</option>
                    {beneficiaryReportsForScanSite.map((r) => (
                      <option key={r.id} value={r.report_name}>
                        {r.report_name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleTriggerSmartSync}
                    disabled={activeJobIds.length > 0 || !scanSiteId}
                    className="text-xs font-bold px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    {activeJobIds.length > 0
                      ? 'Syncing...'
                      : `Run Smart Sync (${siteNameById(scanSiteId)})`}
                  </button>
                </div>
              )}

              {syncModeTab === 'validity_only' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    value={scanSiteId}
                    onChange={(e) => {
                      setScanSiteId(e.target.value);
                      setScanBeneficiaryReport('');
                    }}
                    className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 bg-white min-w-[130px] cursor-pointer"
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        Portal: {s.site_name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={scanDpId}
                    onChange={(e) => setScanDpId(e.target.value)}
                    className="text-xs font-semibold px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50/40 text-slate-900 min-w-[200px] cursor-pointer"
                  >
                    <option value="ALL">Scan Scope: All DPs (Full Portal)</option>
                    {dps.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        Only DP: {dp.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={scanBeneficiaryReport}
                    onChange={(e) => setScanBeneficiaryReport(e.target.value)}
                    className="text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white min-w-[210px] cursor-pointer"
                  >
                    <option value="">Auto-detect Details Beneficiary Report</option>
                    {beneficiaryReportsForScanSite.map((r) => (
                      <option key={r.id} value={r.report_name}>
                        {r.report_name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleTriggerValidityScan('all_or_dp')}
                    disabled={activeJobIds.length > 0 || !scanSiteId}
                    className="text-xs font-bold px-3.5 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {activeJobIds.length > 0
                      ? 'Scanning...'
                      : scanDpId !== 'ALL'
                      ? `Scan Only ${dpNameById(scanDpId)}`
                      : 'Scan All Manifests'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerValidityScan('active_only')}
                    disabled={activeJobIds.length > 0 || !scanSiteId}
                    className="text-xs font-bold px-3 py-2 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                  >
                    Refresh Active ({periodLabel})
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerValidityScan('recent_expired')}
                    disabled={activeJobIds.length > 0 || !scanSiteId}
                    title="Re-scan expired manifests (last 90 days) to catch GDT date extensions"
                    className="text-xs font-bold px-3 py-2 rounded-lg bg-violet-50 text-violet-900 border border-violet-300 hover:bg-violet-100 disabled:opacity-50 cursor-pointer"
                  >
                    ↻ Check Expired (90d)
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerValidityScan('selected_checked')}
                    disabled={activeJobIds.length > 0 || selectedScanManifests.length === 0}
                    className="text-xs font-bold px-3.5 py-2 rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-40 cursor-pointer"
                  >
                    Scan Checked ({selectedScanManifests.length})
                  </button>
                </div>
              )}

              {syncModeTab === 'catalog_only' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={scanSiteId}
                      onChange={(e) => setScanSiteId(e.target.value)}
                      className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 bg-white min-w-[140px] cursor-pointer"
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          Portal: {s.site_name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleTriggerCatalogOnlySync}
                      disabled={activeJobIds.length > 0 || !scanSiteId}
                      className="text-xs font-bold px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {activeJobIds.length > 0
                        ? 'Syncing Catalog...'
                        : `Sync Whole HTML Catalog (${siteNameById(scanSiteId)})`}
                    </button>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Scans all report dropdowns &amp; direct summary reports without opening
                    Beneficiary Page-1.
                  </span>
                </div>
              )}

              {syncModeTab !== 'validity_only' && selectedScanManifests.length > 0 && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-900">
                    {selectedScanManifests.length} manifest(s) checked below for targeted validity
                    refresh.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleTriggerValidityScan('selected_checked')}
                      disabled={activeJobIds.length > 0}
                      className="text-xs font-bold px-3.5 py-1.5 rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-40 cursor-pointer"
                    >
                      Scan Checked ({selectedScanManifests.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedForScanIds({})}
                      className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                    >
                      Clear Checks
                    </button>
                  </div>
                </div>
              )}

              {allConsoleLogs.length > 0 && (
                <div className="bg-slate-900 text-slate-100 rounded-xl p-3.5 text-xs font-mono">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="font-bold text-emerald-400">
                      Live Sync Log ({activeJobIds.length > 0 ? 'Running' : 'Finished'}
                      {claimedWorkerNames ? ` • PC: ${claimedWorkerNames}` : ''})
                    </span>
                    {activeJobIds.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveJobs([])}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {allConsoleLogs.map((l, i) => (
                      <div key={i} className="[overflow-wrap:anywhere]">
                        <span className="text-slate-400">[{l.time}]</span> {l.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-emerald-200 rounded-2xl p-3.5 shadow-sm">
                <span className="text-[11px] font-bold text-emerald-700 uppercase">
                  Active (
                  {portalFilter === 'ALL'
                    ? 'All Portals'
                    : portalFilter === 'MANUAL'
                    ? 'Manual'
                    : siteNameById(portalFilter)}{' '}
                  • {periodLabel})
                </span>
                <p className="text-2xl font-black text-emerald-900 mt-1">{activeTotalCount}</p>
              </div>
              <div className="bg-white border border-amber-200 rounded-2xl p-3.5 shadow-sm">
                <span className="text-[11px] font-bold text-amber-700 uppercase">
                  Pending Review
                </span>
                <p className="text-2xl font-black text-amber-900 mt-1">{pendingReviewCount}</p>
              </div>
              <div className="bg-white border border-rose-200 rounded-2xl p-3.5 shadow-sm">
                <span className="text-[11px] font-bold text-rose-700 uppercase">
                  Active Missing DP / Type / Product
                </span>
                <p className="text-2xl font-black text-rose-900 mt-1">
                  {unassignedOrUnmappedCount}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
                <span className="text-[11px] font-bold text-slate-500 uppercase">
                  Inactive for {periodLabel}
                </span>
                <p className="text-2xl font-black text-slate-700 mt-1">{inactiveTotalCount}</p>
              </div>
            </div>

            {/* Camp / DP Selector Dropdown, Select All Active & Filters */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-extrabold uppercase text-slate-600">
                    Camp / DP View:
                  </label>
                  <select
                    value={selectedDpDropdown}
                    onChange={(e) => setSelectedDpDropdown(e.target.value)}
                    className="text-sm font-bold px-3 py-2 rounded-xl border-2 border-indigo-300 bg-indigo-50/40 text-slate-900 min-w-[260px] cursor-pointer"
                  >
                    <option value="ALL_GROUPED">
                      All Camps / DPs (Grouped by DP — {filteredManifests.length})
                    </option>
                    {(dpCountsMap.get('UNASSIGNED')?.total || 0) > 0 && (
                      <option value="UNASSIGNED">
                        ⚠ Unassigned / Needs Routing ({dpCountsMap.get('UNASSIGNED')?.total || 0})
                      </option>
                    )}
                    {dps.map((dp) => {
                      const stats = dpCountsMap.get(dp.id);
                      const count = stats?.total || 0;
                      const warn = stats?.needsMapping || 0;
                      return (
                        <option key={dp.id} value={dp.id}>
                          {dp.name} ({count} manifests{warn > 0 ? ` • ${warn} need mapping` : ''})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSelectAllActive}
                    disabled={visibleActivePortalManifests.length === 0}
                    className={`text-xs font-bold px-3 py-2 rounded-xl border transition disabled:opacity-40 cursor-pointer ${
                      allVisibleActiveChecked
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    {allVisibleActiveChecked
                      ? `✓ Unselect All Active (${visibleActivePortalManifests.length})`
                      : `Select All Active Manifests (${visibleActivePortalManifests.length})`}
                  </button>

                  <label className="flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showInactive}
                      onChange={(e) => setShowInactive(e.target.checked)}
                    />
                    Show Inactive ({inactiveTotalCount})
                  </label>

                  {visiblePendingIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBulkApproveIds(visiblePendingIds)}
                      className="text-xs font-bold px-3 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      Approve Visible Pending ({visiblePendingIds.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search manifest name, camp, DP, or type..."
                  className="lg:col-span-4 text-xs px-3 py-2 border border-slate-300 rounded-xl"
                />
                <select
                  value={portalFilter}
                  onChange={(e) => setPortalFilter(e.target.value)}
                  className="lg:col-span-2 text-xs px-2.5 py-2 border border-slate-300 rounded-xl bg-white font-semibold cursor-pointer"
                >
                  <option value="ALL">All Portals</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      Portal: {s.site_name}
                    </option>
                  ))}
                  <option value="MANUAL">Manual / Legacy</option>
                </select>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="lg:col-span-3 text-xs px-2.5 py-2 border border-slate-300 rounded-xl bg-white cursor-pointer"
                >
                  <option value="ALL">All Manifest Types</option>
                  <option value="MISSING">⚠ Unassigned Type Only</option>
                  {manifestTypes.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={issueFilter}
                  onChange={(e) => setIssueFilter(e.target.value as any)}
                  className="lg:col-span-3 text-xs px-2.5 py-2 border border-slate-300 rounded-xl bg-white cursor-pointer"
                >
                  <option value="all">Filter: All Items</option>
                  <option value="needs_mapping">
                    ⚠ Needs Mapping (Missing DP / Type / Products)
                  </option>
                  <option value="pending_review">Pending Review Only</option>
                  <option value="approved">Approved Only</option>
                </select>
              </div>
            </div>

            {/* Camp / DP Grouped Manifest List */}
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                Loading Master Manifest Registry...
              </div>
            ) : groupedManifestSections.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
                <p className="text-sm font-bold text-slate-700">
                  No manifests match your current period ({periodLabel}) or filter selection
                </p>
                <p className="text-xs text-slate-500">
                  Switch to &ldquo;Whole Month&rdquo;, pick an earlier date, toggle &ldquo;Show
                  Inactive&rdquo;, or run Smart Sync above.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedManifestSections.map((group) => {
                  const isCollapsed = Boolean(collapsedDpGroups[group.groupKey]);
                  const activeInGroup = group.items.filter((m) => m.effectiveActive).length;
                  const needsFixInGroup = group.items.filter(
                    (m) => !m.distribution_point_id || !m.manifest_type || m.mappedItems.length === 0
                  ).length;
                  const portalItemsInGroup = group.items.filter((m) => m.portal_site_id);
                  const allGroupChecked =
                    portalItemsInGroup.length > 0 &&
                    portalItemsInGroup.every((m) => selectedForScanIds[m.id]);

                  return (
                    <div
                      key={group.groupKey}
                      className={`rounded-2xl border overflow-hidden shadow-sm ${
                        group.isUnassigned
                          ? 'border-rose-300 bg-rose-50/20'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div
                        className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b ${
                          group.isUnassigned
                            ? 'bg-rose-50 border-rose-200'
                            : 'bg-slate-100/80 border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedDpGroups((prev) => ({
                              ...prev,
                              [group.groupKey]: !prev[group.groupKey],
                            }))
                          }
                          className="flex flex-wrap items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <span className="text-xs font-bold text-slate-500">
                            {isCollapsed ? '▶' : '▼'}
                          </span>
                          <span
                            className={`text-sm font-extrabold ${
                              group.isUnassigned ? 'text-rose-900' : 'text-slate-900'
                            }`}
                          >
                            {group.dpName}
                          </span>
                          <span className="text-xs text-slate-500">({group.linkedCampsLabel})</span>
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] shrink-0">
                          {portalItemsInGroup.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleGroupScanCheckboxes(group.items)}
                              className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-amber-50 font-semibold cursor-pointer"
                            >
                              {allGroupChecked
                                ? 'Uncheck Group'
                                : `Check Group (${portalItemsInGroup.length})`}
                            </button>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            {activeInGroup} Active
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
                            {group.items.length} Total
                          </span>
                          {needsFixInGroup > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                              {needsFixInGroup} Need Mapping
                            </span>
                          )}
                        </div>
                      </div>

                      {!isCollapsed && (
                        <div className="divide-y divide-slate-100">
                          {group.items.map((m) => {
                            const daysInfo = getDaysRemainingLabel(m.valid_to, refDateForRemaining);
                            const catInfo =
                              CATEGORY_LABELS[m.report_category] || CATEGORY_LABELS.manual_only;
                            const hhInfo = resolveEffectiveHhMode(m);
                            const submittedCount = Number(m.submitted_report_count) || 0;
                            const pct =
                              m.target_total > 0
                                ? Math.min(
                                    100,
                                    Math.round(((m.delivered_count || 0) / m.target_total) * 100)
                                  )
                                : 0;
                            const isCheckedForScan = Boolean(selectedForScanIds[m.id]);

                            return (
                              <div
                                key={m.id}
                                className={`p-4 transition ${
                                  isCheckedForScan
                                    ? 'bg-amber-50/70'
                                    : m.effectiveActive
                                    ? m.review_status === 'pending_review'
                                      ? 'bg-amber-50/25'
                                      : 'bg-white'
                                    : 'bg-slate-50 opacity-85'
                                }`}
                              >
                                <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                    {m.portal_site_id ? (
                                      <input
                                        type="checkbox"
                                        checked={isCheckedForScan}
                                        onChange={() => toggleScanCheckbox(m.id)}
                                        title="Check to include in targeted validity/status scan"
                                        className="mt-1 shrink-0 w-4 h-4 cursor-pointer"
                                      />
                                    ) : (
                                      <span className="w-4 shrink-0" />
                                    )}

                                    <div className="space-y-2 min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                                            m.effectiveActive
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-slate-400 text-white'
                                          }`}
                                        >
                                          {m.effectiveActive ? 'ACTIVE' : 'INACTIVE'}
                                        </span>
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                            m.review_status === 'pending_review'
                                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          }`}
                                        >
                                          {m.review_status === 'pending_review'
                                            ? 'Needs Review'
                                            : 'Approved'}
                                        </span>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                                          {siteNameById(m.portal_site_id)}
                                        </span>
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                            m.manifest_type
                                              ? 'bg-sky-50 text-sky-900 border-sky-200'
                                              : 'bg-rose-50 text-rose-700 border-rose-200'
                                          }`}
                                        >
                                          Type: {m.manifest_type || 'Unassigned'}
                                        </span>
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${catInfo.badge}`}
                                        >
                                          {catInfo.short}
                                        </span>
                                        <span
                                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${hhInfo.meta.badge}`}
                                          title={`${hhInfo.meta.label}${
                                            hhInfo.isOverride
                                              ? ' (Manifest Override)'
                                              : ' (Inherited from Manifest Type)'
                                          }`}
                                        >
                                          {hhInfo.meta.short}
                                          {hhInfo.isOverride ? ' ★' : ''}
                                        </span>
                                        {submittedCount > 0 && (
                                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded border bg-teal-50 text-teal-900 border-teal-200">
                                            📊 {submittedCount} report line
                                            {submittedCount === 1 ? '' : 's'}
                                          </span>
                                        )}
                                      </div>

                                      <h3 className="text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">
                                        {m.title}
                                      </h3>

                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                                        <span>
                                          Camp:{' '}
                                          <strong className="text-slate-800">
                                            {campNameById(m.camp_id)}
                                          </strong>
                                        </span>
                                        <span>
                                          Validity:{' '}
                                          <strong className="text-slate-900">
                                            {m.valid_from || '?'} → {m.valid_to || '?'}
                                          </strong>{' '}
                                          <span
                                            className={`ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                              daysInfo.tone === 'ok'
                                                ? 'bg-emerald-50 text-emerald-700'
                                                : daysInfo.tone === 'warn'
                                                ? 'bg-amber-100 text-amber-800'
                                                : daysInfo.tone === 'expired'
                                                ? 'bg-rose-50 text-rose-700'
                                                : 'bg-slate-100 text-slate-500'
                                            }`}
                                          >
                                            {daysInfo.text}
                                          </span>
                                        </span>
                                        {m.source_daily_report_name && (
                                          <span className="text-indigo-700">
                                            Source: <strong>{m.source_daily_report_name}</strong>
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                        <span className="text-[11px] font-semibold text-slate-500">
                                          Products:
                                        </span>
                                        {m.mappedItems.length === 0 ? (
                                          <span className="text-[11px] text-rose-600 font-semibold">
                                            Not mapped yet
                                          </span>
                                        ) : (
                                          m.mappedItems.map((it, idx) => {
                                            const prod = productById(it.product_id);
                                            return (
                                              <span
                                                key={it.id || idx}
                                                className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 font-medium"
                                              >
                                                {prod ? prod.name : 'Unknown'}
                                                {m.report_category === 'column_mapped' &&
                                                it.report_column_header
                                                  ? ` [Col: ${it.report_column_header}]`
                                                  : ''}
                                              </span>
                                            );
                                          })
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="xl:w-[345px] shrink-0 space-y-2">
                                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-1.5">
                                      <div className="flex items-center justify-between text-[11px]">
                                        <span className="font-bold text-slate-700">
                                          Progress ({pct}%)
                                        </span>
                                        <span className="font-bold text-slate-900">
                                          {m.delivered_count || 0} / {m.target_total || 0}
                                        </span>
                                      </div>
                                      <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                        <div
                                          className="h-full bg-emerald-500"
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                      <div className="grid grid-cols-3 gap-1 text-[10px]">
                                        <div className="bg-white rounded px-1 py-0.5 border border-slate-100 text-center">
                                          Del:{' '}
                                          <strong className="text-emerald-700">
                                            {m.delivered_count || 0}
                                          </strong>
                                        </div>
                                        <div className="bg-white rounded px-1 py-0.5 border border-slate-100 text-center">
                                          Pend:{' '}
                                          <strong className="text-indigo-700">
                                            {m.pending_count || 0}
                                          </strong>
                                        </div>
                                        <div className="bg-white rounded px-1 py-0.5 border border-slate-100 text-center">
                                          Lit:{' '}
                                          <strong className="text-rose-700">
                                            {m.litigation_count || 0}
                                          </strong>
                                        </div>
                                      </div>
                                      {m.last_status_synced_at && (
                                        <p className="text-[10px] text-slate-400 text-right">
                                          Synced: {formatDhakaTime(m.last_status_synced_at)}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                      {m.portal_site_id && (
                                        <button
                                          type="button"
                                          disabled={activeJobIds.length > 0}
                                          onClick={() => handleSyncSingleManifest(m)}
                                          title="Optional: Re-scan this specific manifest on GDT right now"
                                          className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-cyan-50 text-cyan-900 border border-cyan-300 hover:bg-cyan-100 disabled:opacity-45 cursor-pointer"
                                        >
                                          ↻ Sync
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => openEditModal(m)}
                                        className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                                      >
                                        Review &amp; Edit
                                      </button>
                                      {m.review_status === 'pending_review' && (
                                        <button
                                          type="button"
                                          onClick={() => handleQuickApprove([m.id])}
                                          className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                        >
                                          Approve
                                        </button>
                                      )}
                                      <select
                                        value={m.status_override}
                                        onChange={(e) =>
                                          handleQuickStatusOverride(m, e.target.value as any)
                                        }
                                        className="text-[11px] font-semibold px-2 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer"
                                      >
                                        <option value="auto">Auto Date</option>
                                        <option value="force_active">Force Active</option>
                                        <option value="force_inactive">Archive</option>
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openDeleteModal({
                                            kind: 'manifest',
                                            id: m.id,
                                            label: m.title,
                                            submittedReportCount: submittedCount,
                                          })
                                        }
                                        className="text-xs font-semibold px-2 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                                        title="Move to Recycle Bin (Master Password protected)"
                                      >
                                        Del
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: UNIVERSAL AUTO-ROUTING SETTINGS, HH RULES, TYPE DEFAULTS & KEYWORD PRODUCT RULES */}
        {activeWorkspaceTab === 'routing' && (
          <div className="space-y-6">
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-indigo-950">
                  Universal Routing Engine (Rearranges Both Master Manifests &amp; DP Live Catalog)
                </h2>
                <p className="text-xs text-indigo-800 mt-0.5">
                  Configure Camp → DP mapping, Manifest Type rules, Default HH Calculation modes,
                  and Name-Keyword Auto-Product rules below. Adding a new product to any Type now
                  auto-syncs safely to all matching manifests!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApplyModalOpen(true)}
                className="text-xs font-bold px-4 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm cursor-pointer"
              >
                ⚡ Apply Universal Rules Now
              </button>
            </div>

            {/* Section A: Universal Camp -> DP Routing */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    A. Universal Camp → Distribution Point (DP) Routing ({camps.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Any manifest matching a camp&apos;s keywords automatically inherits its assigned
                    Distribution Point across all portals (LPG &amp; NFI).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddCampForm((v) => !v)}
                  className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {showAddCampForm ? '✕ Close Add Form' : '+ Add New Camp'}
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {camps.map((camp) => {
                  const edit = campRoutingEdits[camp.id] || {
                    campName: camp.camp_name || '',
                    dpId: camp.distribution_point_id || '',
                    keywords: (camp.match_keywords || []).join(', '),
                  };
                  return (
                    <div
                      key={camp.id}
                      className="p-3 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center text-xs"
                    >
                      <div className="lg:col-span-2">
                        <input
                          type="text"
                          value={edit.campName}
                          onChange={(e) =>
                            setCampRoutingEdits((prev) => ({
                              ...prev,
                              [camp.id]: { ...edit, campName: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-200 hover:border-slate-300 focus:border-indigo-500 rounded-lg font-bold text-slate-900 bg-slate-50/50 focus:bg-white outline-none"
                        />
                      </div>
                      <div className="lg:col-span-3">
                        <select
                          value={edit.dpId}
                          onChange={(e) =>
                            setCampRoutingEdits((prev) => ({
                              ...prev,
                              [camp.id]: { ...edit, dpId: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold cursor-pointer"
                        >
                          <option value="">-- Link Distribution Point --</option>
                          {dps.map((dp) => (
                            <option key={dp.id} value={dp.id}>
                              {dp.name} {dp.code ? `(${dp.code})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="lg:col-span-5">
                        <input
                          type="text"
                          value={edit.keywords}
                          onChange={(e) =>
                            setCampRoutingEdits((prev) => ({
                              ...prev,
                              [camp.id]: { ...edit, keywords: e.target.value },
                            }))
                          }
                          placeholder="Keywords (comma-separated, e.g. Camp 04Ext, Camp-4X, 4X)"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="lg:col-span-2 flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSaveCampRouting(camp.id)}
                          disabled={savingCampId === camp.id}
                          className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          {savingCampId === camp.id ? 'Saving...' : 'Save Rule'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openDeleteModal({
                              kind: 'camp',
                              id: camp.id,
                              label: camp.camp_name,
                            })
                          }
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                          title="Delete Camp"
                        >
                          Del
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-slate-50 border-t border-slate-200">
                {!showAddCampForm ? (
                  <button
                    type="button"
                    onClick={() => setShowAddCampForm(true)}
                    className="w-full py-2.5 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-100/70 text-indigo-800 text-xs font-black transition cursor-pointer"
                  >
                    + Add New Camp &amp; Routing Logic
                  </button>
                ) : (
                  <form
                    onSubmit={handleCreateCamp}
                    className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-indigo-950">
                        + Add New Camp → Distribution Point Routing Rule
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAddCampForm(false)}
                        className="text-indigo-700 font-bold cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                      <div className="lg:col-span-2">
                        <input
                          type="text"
                          value={newCampName}
                          onChange={(e) => setNewCampName(e.target.value)}
                          placeholder="Camp Name * (e.g. Camp 03)"
                          required
                          autoFocus
                          className="w-full px-2.5 py-2 border border-indigo-300 rounded-lg bg-white font-bold text-slate-900 outline-none focus:border-indigo-600"
                        />
                      </div>

                      <div className="lg:col-span-3">
                        <select
                          value={newCampDpId}
                          onChange={(e) => setNewCampDpId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-indigo-300 rounded-lg bg-white font-semibold cursor-pointer"
                        >
                          <option value="">-- Assign Distribution Point --</option>
                          {dps.map((dp) => (
                            <option key={dp.id} value={dp.id}>
                              {dp.name} {dp.code ? `(${dp.code})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="lg:col-span-5">
                        <input
                          type="text"
                          value={newCampKeywords}
                          onChange={(e) => setNewCampKeywords(e.target.value)}
                          placeholder="Matching Keywords (e.g. Camp 03, Camp-03, Camp 3, C03)"
                          className="w-full px-2.5 py-2 border border-indigo-300 rounded-lg bg-white outline-none focus:border-indigo-600"
                        />
                      </div>

                      <div className="lg:col-span-2 flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowAddCampForm(false)}
                          className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={addingCamp || !newCampName.trim()}
                          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black disabled:opacity-50 cursor-pointer"
                        >
                          {addingCamp ? 'Adding...' : 'Add Camp'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Section B: Manifest Type Routing, HH Calculation Mode, Text Extractor & Default Products */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      B. Configured Manifest Types ({manifestTypes.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Click Edit Rules to configure keywords, HH mode &amp; default products
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetTypeRuleForm}
                    className="text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    + New Type
                  </button>
                </div>

                <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
                  {manifestTypes.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No Manifest Types configured yet. Create your first Manifest Type on the
                      right.
                    </div>
                  ) : (
                    manifestTypes.map((t) => {
                      const defProds = defaultProductsForType(t.id);
                      const catInfo =
                        CATEGORY_LABELS[t.default_report_category] || CATEGORY_LABELS.manual_only;
                      const hhMode: HhCalcMode = isValidHhMode(t.hh_calc_mode)
                        ? t.hh_calc_mode
                        : 'sum_item_hh';
                      const hhMeta = HH_CALC_MODE_META[hhMode];
                      const isEditing = editingTypeId === t.id;

                      return (
                        <div
                          key={t.id}
                          className={`p-3.5 space-y-2 ${
                            isEditing ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="text-sm font-bold text-slate-900">{t.name}</h4>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${catInfo.badge}`}
                                >
                                  {catInfo.short}
                                </span>
                                <span
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${hhMeta.badge}`}
                                  title={hhMeta.label}
                                >
                                  {hhMeta.short}
                                </span>
                              </div>
                              {t.default_source_daily_report && (
                                <p className="text-[11px] text-indigo-700 mt-0.5">
                                  Default Report: <strong>{t.default_source_daily_report}</strong>
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => loadTypeIntoEditor(t)}
                                className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer"
                              >
                                Edit Rules
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openDeleteModal({
                                    kind: 'manifest_type',
                                    id: t.id,
                                    label: t.name,
                                  })
                                }
                                className="text-xs font-semibold px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                Del
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {(t.match_keywords || []).length === 0 ? (
                              <span className="text-[11px] text-amber-700 italic">
                                No routing keywords set (matches exact type name only)
                              </span>
                            ) : (
                              (t.match_keywords || []).map((kw, ki) => (
                                <span
                                  key={ki}
                                  className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-mono"
                                >
                                  {kw}
                                </span>
                              ))
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="text-[10px] font-bold text-slate-500">
                              Default Products:
                            </span>
                            {defProds.length === 0 ? (
                              <span className="text-[10px] text-slate-400 italic">None</span>
                            ) : (
                              defProds.map((dp, di) => {
                                const prod = productById(dp.product_id);
                                return (
                                  <span
                                    key={dp.id || di}
                                    className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold"
                                  >
                                    {prod ? prod.name : 'Unknown'}
                                    {t.default_report_category === 'column_mapped' &&
                                    dp.report_column_header
                                      ? ` [${dp.report_column_header}]`
                                      : ''}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h3 className="text-sm font-black text-slate-900">
                    {editingTypeId
                      ? `Edit Manifest Type Rule: ${typeNameInput}`
                      : '+ Create New Manifest Type Rule & Default Products'}
                  </h3>
                  {editingTypeId && (
                    <button
                      type="button"
                      onClick={resetTypeRuleForm}
                      className="text-xs text-slate-500 hover:text-slate-900 font-semibold cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveTypeRule} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Manifest Type Name *
                      </label>
                      <input
                        type="text"
                        value={typeNameInput}
                        onChange={(e) => setTypeNameInput(e.target.value)}
                        placeholder="e.g., LPG Refill, Pressure Cooker, Solar Lamp"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Default Auto-Report Category
                      </label>
                      <select
                        value={typeDefaultCatInput}
                        onChange={(e) => setTypeDefaultCatInput(e.target.value as any)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold cursor-pointer"
                      >
                        {(
                          Object.keys(CATEGORY_LABELS) as MasterManifest['report_category'][]
                        ).map((key) => (
                          <option key={key} value={key}>
                            {CATEGORY_LABELS[key].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2 p-3 rounded-xl bg-teal-50/60 border border-teal-200 space-y-1.5">
                      <label className="block font-extrabold text-teal-950">
                        Default Manifest Total HH Rule (Daily Distribution Report) *
                      </label>
                      <select
                        value={typeHhCalcModeInput}
                        onChange={(e) => setTypeHhCalcModeInput(e.target.value as HhCalcMode)}
                        className="w-full px-3 py-2 border border-teal-300 rounded-lg bg-white text-xs font-bold text-slate-900 cursor-pointer"
                      >
                        {(Object.keys(HH_CALC_MODE_META) as HhCalcMode[]).map((modeKey) => (
                          <option key={modeKey} value={modeKey}>
                            {HH_CALC_MODE_META[modeKey].label}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-teal-800">
                        {HH_CALC_MODE_META[typeHhCalcModeInput].desc}
                      </p>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">
                        Default Source Daily Report (optional)
                      </label>
                      <input
                        list="routing-daily-reports-list"
                        type="text"
                        value={typeDefaultReportInput}
                        onChange={(e) => setTypeDefaultReportInput(e.target.value)}
                        placeholder="e.g., LPG Refill Daily Report or Pressure Cooker Distribution Daily Report 2025 V2"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                      <datalist id="routing-daily-reports-list">
                        {catalogReports.map((r) => (
                          <option key={r.id} value={r.report_name} />
                        ))}
                      </datalist>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">
                        Routing Keywords / Text Snippets (comma-separated)
                      </label>
                      <textarea
                        rows={2}
                        value={typeKeywordsInput}
                        onChange={(e) => setTypeKeywordsInput(e.target.value)}
                        placeholder="e.g., Pressure_Cooker, Pressure Cooker, PCREP"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                  </div>

                  {manifests.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-950">
                          Interactive Text Extractor (Select Manifest &amp; Click or Highlight Text)
                        </span>
                        <select
                          value={sampleManifestId || (manifests[0]?.id ?? '')}
                          onChange={(e) => {
                            setSampleManifestId(e.target.value);
                            setSelectedSnippet('');
                          }}
                          className="text-[11px] px-2.5 py-1 border border-amber-300 rounded-lg bg-white max-w-xs cursor-pointer"
                        >
                          {manifests.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.portal_manifest_name || m.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedSampleManifest && (
                        <>
                          <div className="space-y-1">
                            <p className="text-[10px] text-amber-800">
                              Highlight any exact text portion with your mouse, or click any
                              extracted word pill below:
                            </p>
                            <div
                              onMouseUp={() => {
                                const sel = window.getSelection()?.toString().trim() || '';
                                if (sel) setSelectedSnippet(sel);
                              }}
                              className="p-2.5 rounded-lg bg-white border border-amber-200 font-mono text-xs text-slate-900 select-text [overflow-wrap:anywhere]"
                            >
                              {renderHighlightedText(
                                selectedSampleManifest.portal_manifest_name ||
                                  selectedSampleManifest.title,
                                typeEditorKeywordsArray
                              )}
                            </div>
                            {selectedSnippet && (
                              <div className="flex items-center gap-2 pt-1">
                                <span className="text-[11px] text-amber-900">
                                  Selected: <strong className="font-mono">{selectedSnippet}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    appendKeywordToTypeInput(selectedSnippet);
                                    setSelectedSnippet('');
                                  }}
                                  className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
                                >
                                  + Add Highlighted Text
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {sampleManifestTokens.map((tok, ti) => (
                              <button
                                key={ti}
                                type="button"
                                onClick={() => appendKeywordToTypeInput(tok)}
                                className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-amber-300 text-amber-950 hover:bg-amber-200 font-mono cursor-pointer"
                              >
                                + {tok}
                              </button>
                            ))}
                          </div>
                        </>
                      )}

                      <div className="pt-2 border-t border-amber-200">
                        <span className="text-[11px] font-bold text-amber-950 block mb-1">
                          Live Match Preview: {liveTypeMatchPreview.length} manifest(s) match this
                          rule
                        </span>
                        {liveTypeMatchPreview.length > 0 && (
                          <div className="max-h-24 overflow-y-auto space-y-1 bg-white p-2 rounded-lg border border-amber-100 text-[11px] font-mono">
                            {liveTypeMatchPreview.slice(0, 15).map((m) => (
                              <div key={m.id} className="[overflow-wrap:anywhere]">
                                {renderHighlightedText(
                                  m.portal_manifest_name || m.title,
                                  [...typeEditorKeywordsArray, typeNameInput.trim()].filter(Boolean)
                                )}
                              </div>
                            ))}
                            {liveTypeMatchPreview.length > 15 && (
                              <div className="text-slate-400">
                                +{liveTypeMatchPreview.length - 15} more matching manifests
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Default Warehouse Products */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Default Warehouse Products for This Type ({typeDefaultProdRows.length})
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={typeProductSearch}
                          onChange={(e) => setTypeProductSearch(e.target.value)}
                          placeholder="Filter products..."
                          className="text-[11px] px-2 py-1 border border-slate-300 rounded-lg w-36"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setTypeDefaultProdRows((prev) => [
                              ...prev,
                              { product_id: '', qty_per_hh: 1, report_column_header: '' },
                            ])
                          }
                          className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                        >
                          + Add Default Product
                        </button>
                      </div>
                    </div>

                    {typeDefaultProdRows.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">
                        No default products added yet. (For mixed types like General NFI, leave
                        empty here and use Section C below!)
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {typeDefaultProdRows.map((row, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                          >
                            <div
                              className={
                                typeDefaultCatInput === 'column_mapped'
                                  ? 'sm:col-span-6'
                                  : 'sm:col-span-10'
                              }
                            >
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                                Warehouse Product
                              </label>
                              <select
                                value={row.product_id}
                                onChange={(e) =>
                                  setTypeDefaultProdRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, product_id: e.target.value } : r
                                    )
                                  )
                                }
                                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-xs cursor-pointer"
                              >
                                <option value="">-- Select Product --</option>
                                {filteredProductsForTypeModal.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} {p.code ? `[${p.code}]` : ''}
                                  </option>
                                ))}
                                {row.product_id &&
                                  !filteredProductsForTypeModal.some(
                                    (p) => p.id === row.product_id
                                  ) &&
                                  productById(row.product_id) && (
                                    <option value={row.product_id}>
                                      {productById(row.product_id)!.name}
                                    </option>
                                  )}
                              </select>
                            </div>

                            {typeDefaultCatInput === 'column_mapped' && (
                              <div className="sm:col-span-4">
                                <label className="block text-[10px] font-bold text-purple-700 mb-1">
                                  Report Column Header
                                </label>
                                <input
                                  type="text"
                                  value={row.report_column_header}
                                  onChange={(e) =>
                                    setTypeDefaultProdRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx
                                          ? { ...r, report_column_header: e.target.value }
                                          : r
                                      )
                                    )
                                  }
                                  placeholder="e.g., 4.5L, 5L, 6L"
                                  className="w-full px-2 py-1.5 border border-purple-300 rounded-lg bg-white"
                                />
                              </div>
                            )}

                            <div className="sm:col-span-2 flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  setTypeDefaultProdRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="px-2.5 py-1.5 rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Additive Auto-Sync Checkbox Box */}
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                    <label className="flex items-start gap-2 font-bold text-emerald-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={typeAutoSyncOnSave}
                        onChange={(e) => setTypeAutoSyncOnSave(e.target.checked)}
                        className="mt-0.5 accent-emerald-600"
                      />
                      <span>
                        ⚡ Auto-sync missing default products to all matching manifests immediately
                        (Additive Safe Merge — keeps existing products &amp; reports intact)
                      </span>
                    </label>
                    {typeAutoSyncOnSave && (
                      <label className="flex items-center gap-2 pl-5 text-[11px] font-semibold text-emerald-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={typeSyncIncludeInactive}
                          onChange={(e) => setTypeSyncIncludeInactive(e.target.checked)}
                          className="accent-emerald-600"
                        />
                        <span>Also add missing products to Inactive / Expired manifests</span>
                      </label>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    {editingTypeId && (
                      <button
                        type="button"
                        onClick={resetTypeRuleForm}
                        className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingTypeRule}
                      className="px-5 py-2 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      {savingTypeRule
                        ? 'Saving & Syncing...'
                        : editingTypeId
                        ? 'Update Type Rule & Sync Defaults'
                        : 'Save New Type Rule'}
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Section C: Product Keyword Auto-Attach Rules */}
            <ProductKeywordRulesPanel
              rules={productKeywordRules}
              manifests={manifests}
              manifestTypes={manifestTypes}
              products={products}
              onSaveRule={handleSaveProductKeywordRule}
              onDeleteRule={(id, ruleName) =>
                openDeleteModal({ kind: 'product_keyword_rule', id, label: ruleName })
              }
              onApplyRules={handleApplyProductKeywordRules}
            />
          </div>
        )}

        {/* TAB 3: AT-A-GLANCE CATEGORY BOARD */}
        {activeWorkspaceTab === 'category_board' && (
          <CategoryGlanceBoard
            manifests={portalScopedManifests}
            manifestTypes={manifestTypes}
            products={products}
            dps={dps}
            sites={sites}
            periodLabel={periodLabel}
            onMoveCategory={handleMoveManifestCategory}
            onQuickAddProduct={handleQuickAddManifestProduct}
            onQuickRemoveProduct={handleQuickRemoveManifestProduct}
            onOpenEditModal={(manifestId) => {
              const found = manifests.find((x) => x.id === manifestId) || null;
              if (found) openEditModal(found);
            }}
            onOpenDeleteModal={(manifestId, title) => {
              const found = manifests.find((x) => x.id === manifestId);
              openDeleteModal({
                kind: 'manifest',
                id: manifestId,
                label: title,
                submittedReportCount: Number(found?.submitted_report_count || 0),
              });
            }}
            onQuickApprove={(manifestId) => handleQuickApprove([manifestId])}
          />
        )}

        {/* TAB 4: MANIFEST ALIGNMENT */}
        {activeWorkspaceTab === 'alignment' && (
          <ManifestAlignmentPanel
            manifests={manifests}
            manifestItems={manifestItems}
            sites={sites}
            dps={dps}
            products={products}
            catalogReports={catalogReports}
            onAligned={async () => {
              await fetchData();
            }}
          />
        )}

        {/* TAB 5: RECYCLE BIN */}
        {activeWorkspaceTab === 'recycle_bin' && (
          <div className="space-y-4">
            <div className="bg-gradient-to-r from-rose-50 via-red-50 to-amber-50 border-2 border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="space-y-1 max-w-3xl">
                <h2 className="text-sm sm:text-base font-black text-rose-950">
                  🗑️ Manifest Recycle Bin &amp; Safe Recovery Vault ({trashedManifests.length})
                </h2>
                <p className="text-xs text-rose-900 leading-relaxed">
                  Soft-deleted manifests from both the Admin Registry and User Manifest pages appear
                  here. All previously submitted distribution reports remain 100% intact. Click{' '}
                  <strong>Restore</strong> to recover anytime. Permanent delete is automatically{' '}
                  <strong>locked</strong> for any manifest that has submitted distribution reports.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fetchData()}
                className="text-xs font-extrabold px-3.5 py-2 rounded-xl bg-white border border-rose-300 text-rose-900 hover:bg-rose-100 cursor-pointer"
              >
                ↻ Refresh Bin
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-5">
                <input
                  type="text"
                  value={trashSearch}
                  onChange={(e) => setTrashSearch(e.target.value)}
                  placeholder="Search deleted manifest title, type, DP, or deleted by..."
                  className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl outline-none focus:border-rose-500"
                />
              </div>
              <div className="md:col-span-4">
                <select
                  value={trashDpFilter}
                  onChange={(e) => setTrashDpFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white cursor-pointer"
                >
                  <option value="ALL">All DPs ({trashedManifests.length} Deleted)</option>
                  <option value="UNASSIGNED">Unassigned DP Only</option>
                  {dps.map((dp) => {
                    const cnt = trashedManifests.filter(
                      (m) => m.distribution_point_id === dp.id
                    ).length;
                    return (
                      <option key={dp.id} value={dp.id}>
                        {dp.name} ({cnt})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="md:col-span-3 text-right text-xs font-semibold text-slate-500">
                Showing <strong className="text-slate-800">{filteredTrashedManifests.length}</strong>{' '}
                item(s) in Recycle Bin
              </div>
            </div>

            {filteredTrashedManifests.length === 0 ? (
              <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl p-12 text-center space-y-2 shadow-sm">
                <p className="text-3xl">✨</p>
                <h3 className="text-sm font-black text-slate-800">Recycle Bin is Empty</h3>
                <p className="text-xs text-slate-500">
                  No deleted manifests match your current filter.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTrashedManifests.map((m) => {
                  const submittedCount = Number(m.submitted_report_count) || 0;
                  const mappedItems = itemsForManifest(m.id);
                  const isRestoring = restoringId === m.id;

                  return (
                    <div
                      key={m.id}
                      className="bg-white rounded-2xl border-2 border-rose-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white">
                            IN RECYCLE BIN
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                            {siteNameById(m.portal_site_id)}
                          </span>
                          {m.manifest_type && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-sky-50 text-sky-900 border-sky-200">
                              {m.manifest_type}
                            </span>
                          )}
                          {submittedCount > 0 ? (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-300">
                              🔒 Protected: {submittedCount} submitted report line
                              {submittedCount === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-slate-100 text-slate-600 border-slate-200">
                              0 submitted reports
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-black text-slate-900 [overflow-wrap:anywhere]">
                          {m.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span>
                            DP:{' '}
                            <strong className="text-slate-800">
                              {dpNameById(m.distribution_point_id)}
                            </strong>
                          </span>
                          <span>
                            Validity:{' '}
                            <strong className="text-slate-800">
                              {m.valid_from || '?'} → {m.valid_to || '?'}
                            </strong>
                          </span>
                          <span>
                            Products: <strong>{mappedItems.length}</strong>
                          </span>
                          <span className="text-rose-700">
                            Deleted by <strong>{m.deleted_by || 'User'}</strong> at{' '}
                            <strong>{formatDhakaTime(m.deleted_at)}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={() => handleRestoreManifest(m)}
                          className="text-xs font-black px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-50 cursor-pointer"
                        >
                          {isRestoring ? 'Restoring...' : '↺ Restore Manifest'}
                        </button>

                        <button
                          type="button"
                          disabled={submittedCount > 0}
                          onClick={() =>
                            openDeleteModal({
                              kind: 'permanent_manifest',
                              id: m.id,
                              label: m.title,
                              submittedReportCount: submittedCount,
                            })
                          }
                          title={
                            submittedCount > 0
                              ? 'Permanent delete blocked because submitted distribution reports exist.'
                              : 'Permanently delete this unused manifest (Common Master Password required)'
                          }
                          className="text-xs font-extrabold px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                        >
                          {submittedCount > 0 ? '🔒 Locked (Has Reports)' : 'Delete Forever'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal 1: Apply Universal Auto-Routing Rules */}
      {applyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !applyingRules && setApplyModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-indigo-950">
                  Apply Universal Auto-Routing Rules Globally
                </h3>
                <p className="text-xs text-indigo-800 mt-0.5">
                  Uses Additive Smart Merge — safely adds newly added Type Default &amp; Keyword
                  Products to ALL matching manifests (including Approved ones!)
                </p>
              </div>
              <button
                type="button"
                onClick={() => !applyingRules && setApplyModalOpen(false)}
                className="text-indigo-800 font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <label
                className={`block p-3 rounded-xl border cursor-pointer ${
                  applyMode === 'fill_missing'
                    ? 'bg-emerald-50 border-emerald-400'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="applyMode"
                    checked={applyMode === 'fill_missing'}
                    onChange={() => setApplyMode('fill_missing')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-slate-900">
                      Safe Fill Missing &amp; Additive Product Merge (Recommended)
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      Fills empty Camp, DP, Manifest Type, and safely appends any missing Default
                      &amp; Keyword-matched Products to all matching manifests (even if they already
                      have other products or are Approved) without deleting existing items.
                    </p>
                  </div>
                </div>
              </label>

              <label
                className={`block p-3 rounded-xl border cursor-pointer ${
                  applyMode === 'resync_pending'
                    ? 'bg-amber-50 border-amber-400'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="applyMode"
                    checked={applyMode === 'resync_pending'}
                    onChange={() => setApplyMode('resync_pending')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-slate-900">
                      Re-Sync Pending Metadata + Merge Missing Products Everywhere
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      Re-evaluates Camp, DP, Type &amp; Category on Pending manifests, keeps manual
                      metadata overrides on Approved manifests, and still merges missing Type
                      Default &amp; Keyword Products across all matching manifests.
                    </p>
                  </div>
                </div>
              </label>

              <label className="flex items-center gap-2 pt-1 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyIncludeInactive}
                  onChange={(e) => setApplyIncludeInactive(e.target.checked)}
                />
                Also apply rules to Inactive / Archived manifests
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApplyModalOpen(false)}
                disabled={applyingRules}
                className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteUniversalRouting}
                disabled={applyingRules}
                className="text-xs font-bold px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {applyingRules ? 'Applying Rules...' : 'Run Global Auto-Routing'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Review & Edit Manifest */}
      {editModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4"
          onClick={() => !savingManifest && setEditModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">
                  {formId
                    ? 'Review Manifest & Connect Warehouse Products'
                    : 'Add Manual Manifest'}
                </h3>
                <p className="text-xs text-slate-300">
                  Select Manifest Type from dropdown to auto-load default warehouse products &amp;
                  HH rules, or override individually
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingManifest && setEditModalOpen(false)}
                className="text-slate-300 hover:text-white font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              <div className="space-y-3">
                <h4 className="text-xs font-extrabold uppercase text-slate-500 border-b border-slate-200 pb-1">
                  1. Manifest Details, Camp / DP &amp; Manifest Type
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manifest Title *
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="e.g., CXB: Camp 04Ext LPG Distribution"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Distribution Point (DP) *
                    </label>
                    <select
                      value={formDpId}
                      onChange={(e) => setFormDpId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white cursor-pointer"
                    >
                      <option value="">-- Select Distribution Point --</option>
                      {dps.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.name} {dp.code ? `(${dp.code})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Camp Mapping</label>
                    <select
                      value={formCampId}
                      onChange={(e) => {
                        const nextCampId = e.target.value;
                        setFormCampId(nextCampId);
                        const foundCamp = camps.find((c) => c.id === nextCampId);
                        if (foundCamp?.distribution_point_id) {
                          setFormDpId(foundCamp.distribution_point_id);
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white cursor-pointer"
                    >
                      <option value="">-- Select Camp --</option>
                      {camps.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.camp_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manifest Type (Dropdown from Database)
                    </label>
                    <select
                      value={formManifestType}
                      onChange={(e) => {
                        const chosen = e.target.value;
                        setFormManifestType(chosen);
                        if (chosen && chosen !== 'Other') {
                          applySelectedTypeDefaultsToForm(chosen, false);
                        }
                      }}
                      className="w-full px-3 py-2 border border-indigo-300 rounded-xl bg-white font-semibold cursor-pointer"
                    >
                      <option value="">-- Select Manifest Type --</option>
                      {manifestTypes.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                      {formManifestType &&
                        formManifestType !== 'Other' &&
                        !manifestTypes.some(
                          (t) => t.name.toLowerCase() === formManifestType.toLowerCase()
                        ) && <option value={formManifestType}>{formManifestType} (Legacy)</option>}
                      <option value="Other">Other (Specify)</option>
                    </select>
                  </div>

                  {formManifestType === 'Other' ? (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Specify Other Type Description
                      </label>
                      <input
                        type="text"
                        value={formOtherTypeDesc}
                        onChange={(e) => setFormOtherTypeDesc(e.target.value)}
                        placeholder="Enter custom manifest type note..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Linked DP Portal (blank for Manual)
                      </label>
                      <select
                        value={formPortalSiteId}
                        onChange={(e) => setFormPortalSiteId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white cursor-pointer"
                      >
                        <option value="">Manual / No Portal</option>
                        {sites.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.site_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <SportyDatePicker
                      label="Valid From (Begin Date)"
                      value={formValidFrom}
                      onChange={setFormValidFrom}
                      allowClear
                      compact
                    />
                    <SportyDatePicker
                      label="Valid To (End Date)"
                      value={formValidTo}
                      onChange={setFormValidTo}
                      allowClear
                      compact
                      align="right"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Active Status Rule
                    </label>
                    <select
                      value={formStatusOverride}
                      onChange={(e) => setFormStatusOverride(e.target.value as any)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white cursor-pointer"
                    >
                      <option value="auto">Auto (Active within Valid From → To)</option>
                      <option value="force_active">Force Active</option>
                      <option value="force_inactive">Force Inactive (Archived)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Total Target Beneficiaries (HH)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formTargetTotal}
                      onChange={(e) => setFormTargetTotal(parseInt(e.target.value || '0', 10) || 0)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>

                  <div className="md:col-span-2 p-3 rounded-xl bg-teal-50/60 border border-teal-200 space-y-1">
                    <label className="block font-extrabold text-teal-950">
                      Manifest Total HH Calculation Rule (Optional Override)
                    </label>
                    <select
                      value={formHhCalcMode}
                      onChange={(e) => setFormHhCalcMode(e.target.value as 'inherit' | HhCalcMode)}
                      className="w-full px-3 py-2 border border-teal-300 rounded-xl bg-white font-bold text-slate-900 cursor-pointer"
                    >
                      <option value="inherit">
                        Inherit from Manifest Type ({HH_CALC_MODE_META[inheritedFormHhMode].short} —{' '}
                        {HH_CALC_MODE_META[inheritedFormHhMode].label})
                      </option>
                      {(Object.keys(HH_CALC_MODE_META) as HhCalcMode[]).map((modeKey) => (
                        <option key={modeKey} value={modeKey}>
                          Override → {HH_CALC_MODE_META[modeKey].label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-teal-800">
                      {formHhCalcMode === 'inherit'
                        ? `বর্তমানে Manifest Type অনুযায়ী "${HH_CALC_MODE_META[inheritedFormHhMode].short}" ফলো করছে। সাবান বা ব্যতিক্রমী ম্যানিফেস্ট হলে এখান থেকে Override সিলেক্ট করুন।`
                        : HH_CALC_MODE_META[formHhCalcMode].desc}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-extrabold uppercase text-slate-500 border-b border-slate-200 pb-1">
                  2. Auto-Reporting Category &amp; Source Daily Report
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(Object.keys(CATEGORY_LABELS) as MasterManifest['report_category'][]).map(
                    (catKey) => {
                      const info = CATEGORY_LABELS[catKey];
                      const selected = formReportCategory === catKey;
                      return (
                        <button
                          key={catKey}
                          type="button"
                          onClick={() => setFormReportCategory(catKey)}
                          className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                            selected
                              ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{info.label}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{info.desc}</div>
                        </button>
                      );
                    }
                  )}
                </div>

                {formReportCategory !== 'manual_only' && (
                  <div className="text-xs">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Source Daily Report Name
                    </label>
                    <input
                      list="dp-daily-reports-list"
                      type="text"
                      value={formSourceDailyReport}
                      onChange={(e) => setFormSourceDailyReport(e.target.value)}
                      placeholder="Select or type daily report name..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                    <datalist id="dp-daily-reports-list">
                      {dailyReportsForFormPortal.map((r) => (
                        <option key={r.id} value={r.report_name} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1">
                  <h4 className="text-xs font-extrabold uppercase text-slate-500">
                    3. Connected Warehouse Products ({formProductRules.length})
                  </h4>
                  <div className="flex flex-wrap items-center gap-2">
                    {matchedFormTypeRow && matchedFormTypeDefaults.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          applySelectedTypeDefaultsToForm(matchedFormTypeRow.name, true)
                        }
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                      >
                        Load &ldquo;{matchedFormTypeRow.name}&rdquo; Defaults (
                        {matchedFormTypeDefaults.length})
                      </button>
                    )}
                    <input
                      type="text"
                      value={productSearchFilter}
                      onChange={(e) => setProductSearchFilter(e.target.value)}
                      placeholder="Filter products..."
                      className="text-[11px] px-2.5 py-1 border border-slate-300 rounded-lg w-36"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormProductRules((prev) => [
                          ...prev,
                          {
                            product_id: '',
                            qty_per_hh: 1,
                            report_column_header: '',
                            target_qty: 0,
                          },
                        ])
                      }
                      className="text-xs font-bold px-3 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                    >
                      + Add Product
                    </button>
                  </div>
                </div>

                {formProductRules.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    No warehouse products connected yet. Select a Manifest Type with defaults or
                    click &ldquo;+ Add Product&rdquo;.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {formProductRules.map((row, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-end text-xs"
                      >
                        <div
                          className={
                            formReportCategory === 'column_mapped'
                              ? 'md:col-span-6'
                              : 'md:col-span-10'
                          }
                        >
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            Warehouse Product *
                          </label>
                          <select
                            value={row.product_id}
                            onChange={(e) =>
                              setFormProductRules((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, product_id: e.target.value } : r
                                )
                              )
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs cursor-pointer"
                          >
                            <option value="">-- Select Product --</option>
                            {filteredProductsForManifestModal.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} {p.code ? `[${p.code}]` : ''}
                              </option>
                            ))}
                            {row.product_id &&
                              !filteredProductsForManifestModal.some(
                                (p) => p.id === row.product_id
                              ) &&
                              productById(row.product_id) && (
                                <option value={row.product_id}>
                                  {productById(row.product_id)!.name}
                                </option>
                              )}
                          </select>
                        </div>

                        {formReportCategory === 'column_mapped' && (
                          <div className="md:col-span-4">
                            <label className="block text-[10px] font-bold text-purple-700 mb-1">
                              Report Column Header *
                            </label>
                            <input
                              type="text"
                              value={row.report_column_header}
                              onChange={(e) =>
                                setFormProductRules((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, report_column_header: e.target.value } : r
                                  )
                                )
                              }
                              placeholder="e.g., 4.5L, 5L, 6L"
                              className="w-full px-2.5 py-1.5 border border-purple-300 rounded-lg bg-white"
                            />
                          </div>
                        )}

                        <div className="md:col-span-2 flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setFormProductRules((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="px-2.5 py-1.5 rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                disabled={savingManifest}
                className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveManifest('pending_review')}
                  disabled={savingManifest}
                  className="text-xs font-semibold px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 cursor-pointer"
                >
                  Save as Pending
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveManifest('approved')}
                  disabled={savingManifest}
                  className="text-xs font-bold px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingManifest ? 'Saving...' : 'Save & Approve'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Bulk Approve */}
      {bulkApproveIds && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setBulkApproveIds(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-100">
              <h3 className="text-sm font-bold text-emerald-950">
                Approve {bulkApproveIds.length} Pending Manifest(s)?
              </h3>
              <p className="text-xs text-emerald-800 mt-1">
                Confirm approval for all currently visible pending manifests. You can still edit
                products or rules anytime later.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkApproveIds(null)}
                className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleQuickApprove(bulkApproveIds)}
                className="text-xs font-bold px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
              >
                Confirm &amp; Approve All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Common Master Password Protected Delete (Soft Trash / Permanent Delete) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !deleteSubmitting && setDeleteTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-100 flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                  {deleteStep === 1
                    ? 'Step 1: Common Master Password'
                    : isSoftManifestDelete
                    ? 'Step 2: Confirm Move to Recycle Bin'
                    : 'Step 2: Final Confirmation'}
                </span>
                <h3 className="text-base font-bold text-rose-950 mt-1">
                  {isSoftManifestDelete
                    ? 'Move Manifest to Recycle Bin'
                    : deleteTarget.kind === 'permanent_manifest'
                    ? 'Delete Manifest Permanently'
                    : deleteTarget.kind === 'camp'
                    ? 'Delete Camp Permanently'
                    : deleteTarget.kind === 'manifest_type'
                    ? 'Delete Manifest Type Permanently'
                    : 'Delete Product Keyword Rule Permanently'}
                </h3>
                <p className="text-xs text-rose-800 mt-0.5 [overflow-wrap:anywhere]">
                  {deleteTarget.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !deleteSubmitting && setDeleteTarget(null)}
                className="text-rose-700 font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {deleteStep === 1 ? (
              <form onSubmit={handleVerifyDeletePass} className="p-5 space-y-3">
                {isSoftManifestDelete && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold">
                    🔒 Safe Soft-Delete: This manifest will move to{' '}
                    <strong>Tab 5 (Recycle Bin)</strong>.
                    {Number(deleteTarget.submittedReportCount || 0) > 0 && (
                      <span>
                        {' '}
                        All <strong>{deleteTarget.submittedReportCount}</strong> submitted report
                        line(s) stay 100% intact and you can restore anytime.
                      </span>
                    )}
                  </div>
                )}
                <input
                  type="password"
                  value={deletePassInput}
                  onChange={(e) => setDeletePassInput(e.target.value)}
                  placeholder="Enter Common Master Password..."
                  autoFocus
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
                {deleteError && <p className="text-xs text-rose-600 font-semibold">{deleteError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteSubmitting}
                    className="text-xs font-bold px-4 py-2 rounded-xl bg-slate-900 text-white disabled:opacity-50 cursor-pointer"
                  >
                    {deleteSubmitting ? 'Verifying...' : 'Verify & Continue ->'}
                  </button>
                </div>
              </form>
            ) : isSoftManifestDelete ? (
              <div className="p-5 space-y-3">
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                  <p className="font-bold">
                    Are you sure you want to move this manifest to the Recycle Bin?
                  </p>
                  <p>
                    It will be hidden from active lists and daily report entry, while all previously
                    submitted reports ({deleteTarget.submittedReportCount || 0} line(s)) stay safe
                    and intact. You can restore it with 1 click from{' '}
                    <strong>Tab 5: Recycle Bin</strong>.
                  </p>
                </div>
                {deleteError && <p className="text-xs text-rose-600 font-semibold">{deleteError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    disabled={deleteSubmitting}
                    className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleteSubmitting}
                    className="text-xs font-bold px-4 py-2 rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                  >
                    {deleteSubmitting ? 'Moving...' : 'Move to Recycle Bin'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-3">
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2">
                  <p>
                    Type{' '}
                    <code className="px-1.5 py-0.5 rounded bg-white border border-rose-300">
                      DELETE
                    </code>{' '}
                    below to confirm permanent deletion:
                  </p>
                  <input
                    type="text"
                    value={deleteTypedConfirm}
                    onChange={(e) => setDeleteTypedConfirm(e.target.value)}
                    placeholder="Type DELETE..."
                    autoFocus
                    className="w-full px-3 py-1.5 text-sm border border-rose-300 rounded-xl bg-white"
                  />
                </div>
                {deleteError && <p className="text-xs text-rose-600 font-semibold">{deleteError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    disabled={deleteSubmitting}
                    className="text-xs font-semibold px-4 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={
                      deleteSubmitting || deleteTypedConfirm.trim().toUpperCase() !== 'DELETE'
                    }
                    className="text-xs font-bold px-4 py-2 rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                  >
                    {deleteSubmitting ? 'Deleting...' : 'Delete Permanently'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}