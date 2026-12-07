'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import DistributionHistorySection, {
  HistoryDistributionRecord,
  formatDisplayDate,
  formatStoredWallTime,
  getDisplayUserName,
  getStreamBadgeClass,
} from './components/DistributionHistorySection';
import ReportSubmitModals, {
  ActionSuccessInfo,
  PendingSaveGroup,
  StockShortageItem,
} from './components/ReportSubmitModals';
import { Loader2, RotateCcw, Save, Trash2 } from 'lucide-react';

type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

interface PortalItem {
  id: string;
  site_name: string;
  site_code: string;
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

interface ProductItem {
  id: string;
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type: string | null;
  status: string | null;
  is_open_stock?: boolean | null;
}

interface ManifestTypeItem {
  id: string;
  name: string;
  hh_calc_mode?: HhCalcMode | null;
}

interface MasterManifest {
  id: string;
  title: string;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  camp_id: string | null;
  distribution_point_id: string | null;
  manifest_type: string | null;
  valid_from: string | null;
  valid_to: string | null;
  is_active: boolean;
  effective_active: boolean;
  status_override: string | null;
  review_status: string | null;
  report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  source_daily_report_name: string | null;
  hh_calc_mode?: HhCalcMode | null;
  effective_hh_calc_mode?: HhCalcMode;
  target_total: number;
  delivered_count: number;
  pending_count: number;
  litigation_count: number;
  sort_order: number;
}

interface ManifestItemRule {
  id: string;
  manifest_id: string;
  product_id: string;
  qty_per_hh: number;
  report_column_header: string | null;
  target_qty: number;
  distributed_qty: number;
  sort_order: number;
}

interface InventoryRow {
  id: string;
  warehouse_id: string;
  product_id: string;
  quantity: number;
  last_updated: string | null;
}

interface LiveResultRow {
  id: string;
  job_id: string | null;
  site_id: string | null;
  report_name: string;
  manifest_name: string;
  begin_date: string;
  headers: string[];
  rows: string[][];
  total_rows: number;
  pdf_saved_path: string | null;
  created_at: string;
  updated_at?: string | null;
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
  status: string;
  target_worker_id?: string | null;
  claimed_by_worker?: string | null;
  logs: { time: string; message: string }[];
  error_message: string | null;
}

interface SavedManifestDraftOverlay {
  manifest_id: string;
  total_hh: string;
  total_hh_manually_edited: boolean;
  products: {
    product_id: string;
    quantity: number;
    item_hh: number;
    hh_manually_edited: boolean;
  }[];
}

interface SavedDraftPayload {
  version: 1;
  saved_at_ms: number;
  manifests: Record<string, SavedManifestDraftOverlay>;
}

interface SavedDraftRow {
  id: string;
  distribution_point_id: string;
  report_date: string;
  remarks: string | null;
  draft_data: SavedDraftPayload | null;
  updated_by_id: string | null;
  updated_by_name: string | null;
  updated_by_email: string | null;
  updated_at_gmt6: string | null;
  updated_at: string;
}

interface LocalDraftRecord {
  distribution_point_id: string;
  report_date: string;
  remarks: string;
  draft_data: SavedDraftPayload;
  saved_at_ms: number;
  saved_by_name: string;
}

interface DraftProductLine {
  key: string;
  product_id: string;
  qty_per_hh: number;
  report_column_header: string;
  quantity: number;
  item_hh: number;
  hh_manually_edited: boolean;
}

interface DraftManifestBlock {
  manifest_id: string;
  distribution_point_id: string;
  stream_type: 'LPG' | 'NFI';
  title: string;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  manifest_type: string | null;
  report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  source_daily_report_name: string | null;
  hh_calc_mode: HhCalcMode;
  valid_from: string | null;
  valid_to: string | null;
  effective_active: boolean;
  total_hh: string;
  total_hh_manually_edited: boolean;
  entry_mode: 'auto' | 'manual' | 'hybrid';
  fetch_status: 'not_fetched' | 'matched' | 'no_rows' | 'manual_only';
  restored_from_draft: boolean;
  last_fetched_at: string | null;
  pdf_saved_path: string | null;
  raw_preview: string;
  products: DraftProductLine[];
}

const ALL_DPS_VALUE = 'ALL_DPS';
const LOCAL_DRAFT_PREFIX = 'dp_daily_draft_v1::';

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

function isValidHhCalcMode(val: any): val is HhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

function getHhModeBadgeMeta(mode: HhCalcMode): { label: string; cls: string } {
  if (mode === 'max_item_hh') {
    return { label: 'Auto: MAX HH', cls: 'bg-teal-50 text-teal-800 border-teal-200' };
  }
  if (mode === 'manual_required') {
    return { label: 'Manual HH Required', cls: 'bg-orange-50 text-orange-800 border-orange-300' };
  }
  return { label: 'Auto: SUM HH', cls: 'bg-blue-50 text-blue-800 border-blue-200' };
}

function computeAutoManifestHh(mode: HhCalcMode, lines: DraftProductLine[]): string {
  const activeLines = lines.filter((pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0));
  if (activeLines.length === 0) return '';
  if (mode === 'manual_required') return '';
  if (mode === 'max_item_hh') {
    const maxVal = activeLines.reduce((mx, pl) => Math.max(mx, Number(pl.item_hh) || 0), 0);
    return maxVal > 0 ? String(maxVal) : '';
  }
  const sumVal = activeLines.reduce((sum, pl) => sum + (Number(pl.item_hh) || 0), 0);
  return sumVal > 0 ? String(sumVal) : '';
}

function getLocalDraftKey(dpId: string, reportDate: string): string {
  return `${LOCAL_DRAFT_PREFIX}${dpId}::${reportDate}`;
}

function readLocalDraft(dpId: string, reportDate: string): LocalDraftRecord | null {
  if (typeof window === 'undefined' || !dpId || !reportDate) return null;
  try {
    const raw = window.localStorage.getItem(getLocalDraftKey(dpId, reportDate));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.draft_data && typeof parsed.draft_data === 'object') {
      return parsed as LocalDraftRecord;
    }
    return null;
  } catch {
    return null;
  }
}

function writeLocalDraft(record: LocalDraftRecord) {
  if (typeof window === 'undefined' || !record.distribution_point_id || !record.report_date) return;
  try {
    window.localStorage.setItem(
      getLocalDraftKey(record.distribution_point_id, record.report_date),
      JSON.stringify(record)
    );
  } catch {
    // ignore storage quota errors
  }
}

function removeLocalDraft(dpId: string, reportDate: string) {
  if (typeof window === 'undefined' || !dpId || !reportDate) return;
  try {
    window.localStorage.removeItem(getLocalDraftKey(dpId, reportDate));
  } catch {
    // ignore
  }
}

function serializeBlocksForDp(blocks: DraftManifestBlock[], dpId: string): SavedDraftPayload {
  const manifestsMap: Record<string, SavedManifestDraftOverlay> = {};
  for (const b of blocks) {
    if (b.distribution_point_id !== dpId) continue;
    const hasProducts = b.products.some(
      (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
    );
    const hasHh = b.total_hh.trim() !== '';
    if (!hasProducts && !hasHh) continue;

    manifestsMap[b.manifest_id] = {
      manifest_id: b.manifest_id,
      total_hh: b.total_hh,
      total_hh_manually_edited: b.total_hh_manually_edited,
      products: b.products
        .filter((pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0))
        .map((pl) => ({
          product_id: pl.product_id,
          quantity: pl.quantity,
          item_hh: pl.item_hh,
          hh_manually_edited: pl.hh_manually_edited,
        })),
    };
  }

  return {
    version: 1,
    saved_at_ms: Date.now(),
    manifests: manifestsMap,
  };
}

function generateClientRequestId(prefix = 'dist'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function getTodayDhaka(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatDhakaTime(iso: string | null): string {
  if (!iso) return '-';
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

function computeManifestActiveOnDate(m: MasterManifest, targetDate: string): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  if (m.valid_from && m.valid_to) return targetDate >= m.valid_from && targetDate <= m.valid_to;
  if (m.valid_to) return targetDate <= m.valid_to;
  if (m.valid_from) return targetDate >= m.valid_from;
  return Boolean(m.is_active);
}

function parseNumberCell(val: string | undefined | null): number | null {
  if (val === undefined || val === null) return null;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function normalizeHeader(h: string): string {
  return (h || '').toLowerCase().replace(/[^a-z0-9.]+/g, '');
}

function isTotalSummaryRow(row: string[]): boolean {
  if (!Array.isArray(row)) return false;
  const firstNonEmpty = row
    .slice(0, 3)
    .map((c) => String(c || '').trim().toLowerCase())
    .find((c) => c.length > 0);
  if (!firstNonEmpty) return false;
  return (
    firstNonEmpty === 'total' ||
    firstNonEmpty === 'grand total' ||
    firstNonEmpty === 'sub total' ||
    firstNonEmpty === 'subtotal' ||
    firstNonEmpty.startsWith('total ') ||
    firstNonEmpty.startsWith('total:') ||
    firstNonEmpty.startsWith('grand total')
  );
}

function findLatestLiveResult(
  lrSource: LiveResultRow[],
  reportDate: string,
  portalManifestName: string | null,
  sourceReportName: string | null
): LiveResultRow | undefined {
  if (!portalManifestName) return undefined;
  const targetManifest = portalManifestName.trim().toLowerCase();
  const targetReport = (sourceReportName || '').trim().toLowerCase();

  const matches = lrSource.filter((r) => {
    if (r.begin_date !== reportDate) return false;
    if ((r.manifest_name || '').trim().toLowerCase() !== targetManifest) return false;
    if (targetReport && (r.report_name || '').trim().toLowerCase() !== targetReport) return false;
    return true;
  });

  if (matches.length === 0) return undefined;
  matches.sort((a, b) => {
    const tA = new Date(a.updated_at || a.created_at || 0).getTime();
    const tB = new Date(b.updated_at || b.created_at || 0).getTime();
    return tB - tA;
  });
  return matches[0];
}

function extractAutoQuantitiesFromLiveResult(
  liveRes: LiveResultRow,
  manifest: MasterManifest,
  rules: ManifestItemRule[]
): {
  productQuantities: Record<string, { qty: number }>;
  extractedTotalCount: number;
  rawPreview: string;
  hasData: boolean;
} {
  const headers = Array.isArray(liveRes.headers) ? liveRes.headers : [];
  const rows = Array.isArray(liveRes.rows) ? liveRes.rows : [];

  if (headers.length === 0 || rows.length === 0) {
    return {
      productQuantities: {},
      extractedTotalCount: 0,
      rawPreview: 'Portal returned 0 rows for this date.',
      hasData: false,
    };
  }

  const totalRows = rows.filter(isTotalSummaryRow);
  const totalRow =
    totalRows.find((r) =>
      r.slice(0, 3).some((c) => String(c || '').trim().toLowerCase().includes('grand total'))
    ) || (totalRows.length > 0 ? totalRows[totalRows.length - 1] : undefined);

  const dataRowsOnly = rows.filter((r) => !isTotalSummaryRow(r));

  const colValues: number[] = headers.map((_, colIdx) => {
    if (totalRow) {
      const v = parseNumberCell(totalRow[colIdx]);
      return v !== null ? v : 0;
    }
    let sum = 0;
    for (const r of dataRowsOnly) {
      const v = parseNumberCell(r[colIdx]);
      if (v !== null) sum += v;
    }
    return sum;
  });

  let totalColIdx = headers.findIndex((h) => {
    const low = String(h || '').trim().toLowerCase();
    return (
      low === 'total' || low === 'grand total' || low === 'total hh' || low === 'beneficiaries'
    );
  });

  if (totalColIdx < 0) {
    for (let c = headers.length - 1; c >= 1; c--) {
      if (totalRow ? parseNumberCell(totalRow[c]) !== null : colValues[c] > 0) {
        totalColIdx = c;
        break;
      }
    }
  }

  const extractedTotalCount = totalColIdx >= 0 ? Math.round(colValues[totalColIdx] || 0) : 0;
  const productQuantities: Record<string, { qty: number }> = {};

  if (manifest.report_category === 'column_mapped') {
    for (const rule of rules) {
      const targetColName = (rule.report_column_header || '').trim();
      if (!targetColName) {
        productQuantities[rule.product_id] = { qty: 0 };
        continue;
      }

      const normTarget = normalizeHeader(targetColName);
      let colIdx = headers.findIndex((h) => normalizeHeader(h) === normTarget);
      if (colIdx < 0) {
        colIdx = headers.findIndex((h) => normalizeHeader(h).includes(normTarget));
      }

      if (colIdx >= 0) {
        productQuantities[rule.product_id] = { qty: Math.round(colValues[colIdx] || 0) };
      } else {
        productQuantities[rule.product_id] = { qty: 0 };
      }
    }

    const previewParts = headers
      .map((h, i) => {
        const cleanH = String(h || '').trim();
        if (!cleanH || cleanH.toLowerCase() === 'date') return null;
        return `${cleanH}: ${colValues[i]}`;
      })
      .filter(Boolean);

    return {
      productQuantities,
      extractedTotalCount,
      rawPreview: previewParts.join(' | '),
      hasData: true,
    };
  }

  for (const rule of rules) {
    const mult = Number(rule.qty_per_hh) > 0 ? Number(rule.qty_per_hh) : 1;
    const calcQty = Math.round(extractedTotalCount * mult);
    productQuantities[rule.product_id] = { qty: calcQty };
  }

  return {
    productQuantities,
    extractedTotalCount,
    rawPreview: `${headers[totalColIdx] || 'Total'}: ${extractedTotalCount}`,
    hasData: true,
  };
}

export default function DpDailyReportGeneratorPage() {
  const defaultWorkerInitialized = useRef(false);

  // Auto-detected logged-in user via secure /api/auth/me
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authUserName, setAuthUserName] = useState<string>('Unknown User');
  const [authUserEmail, setAuthUserEmail] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [fetchedForDate, setFetchedForDate] = useState<string>('');
  const [todayDhaka, setTodayDhaka] = useState<string>('');
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [onlineWorkerCount, setOnlineWorkerCount] = useState<number>(0);
  const [workers, setWorkers] = useState<WorkerPcItem[]>([]);
  const [targetWorkerId, setTargetWorkerId] = useState<string>('AUTO');

  // Master data, Saved Drafts & History
  const [sites, setSites] = useState<PortalItem[]>([]);
  const [dps, setDps] = useState<DpItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [manifestTypes, setManifestTypes] = useState<ManifestTypeItem[]>([]);
  const [manifests, setManifests] = useState<MasterManifest[]>([]);
  const [manifestItems, setManifestItems] = useState<ManifestItemRule[]>([]);
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([]);
  const [historyDistributions, setHistoryDistributions] = useState<HistoryDistributionRecord[]>([]);
  const [totalHistoryCount, setTotalHistoryCount] = useState<number>(0);
  const [historyLimit, setHistoryLimit] = useState<number>(25);
  const [isLoadingMoreHistory, setIsLoadingMoreHistory] = useState<boolean>(false);
  const [liveResults, setLiveResults] = useState<LiveResultRow[]>([]);
  const [savedDrafts, setSavedDrafts] = useState<SavedDraftRow[]>([]);

  // Workspace Selection
  const [reportDate, setReportDate] = useState<string>('');
  const [selectedDpId, setSelectedDpId] = useState<string>('');
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [includePendingManifests, setIncludePendingManifests] = useState<boolean>(true);
  const [includeInactiveManifests, setIncludeInactiveManifests] = useState<boolean>(false);
  const [remarks, setRemarks] = useState<string>('');

  // Loaded Previous Report Editing Mode (null = New Report Mode)
  const [loadedDist, setLoadedDist] = useState<HistoryDistributionRecord | null>(null);

  // Auto-Fetch Options & Polling
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);
  const [activeJobs, setActiveJobs] = useState<JobStatusItem[]>([]);
  const [triggeringFetch, setTriggeringFetch] = useState<boolean>(false);

  // Unified Draft State + Ref for deterministic Auto-Fetch & Auto-Save
  const [draftBlocks, setDraftBlocks] = useState<DraftManifestBlock[]>([]);
  const draftBlocksRef = useRef<DraftManifestBlock[]>([]);
  const latestRemarksRef = useRef<string>('');
  const [draftInitializedKey, setDraftInitializedKey] = useState<string>('');
  const [manualAddManifestId, setManualAddManifestId] = useState<string>('');

  // Hybrid Shared Draft (Cloud + LocalStorage) States
  const [isUserDirty, setIsUserDirty] = useState<boolean>(false);
  const [draftSaveState, setDraftSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const [activeDraftMeta, setActiveDraftMeta] = useState<{
    source: 'cloud' | 'local';
    savedAtText: string;
    savedByName: string;
    dpIds: string[];
  } | null>(null);
  const [discardingDraft, setDiscardingDraft] = useState<boolean>(false);

  const contextVersionRef = useRef<number>(0);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    draftBlocksRef.current = draftBlocks;
  }, [draftBlocks]);

  useEffect(() => {
    latestRemarksRef.current = remarks;
  }, [remarks]);

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Duplicate Warning, Review Modal, Safe Idempotent Retry & Big Green Tick Success Popup States
  const [checkingDuplicate, setCheckingDuplicate] = useState<boolean>(false);
  const [duplicateExistingReports, setDuplicateExistingReports] = useState<
    HistoryDistributionRecord[]
  >([]);
  const [duplicateWarningOpen, setDuplicateWarningOpen] = useState<boolean>(false);
  const [reviewModalOpen, setReviewModalOpen] = useState<boolean>(false);
  const [isAdditionalConfirmed, setIsAdditionalConfirmed] = useState<boolean>(false);
  const [savingReport, setSavingReport] = useState<boolean>(false);
  const [submitStatusText, setSubmitStatusText] = useState<string>('');
  const [submitErrorText, setSubmitErrorText] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<ActionSuccessInfo | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  }, []);

  // Detect logged-in user securely from /api/auth/me
  useEffect(() => {
    const loadLoggedInUser = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (res.ok && data?.ok) {
          setAuthUserId(data.user_id || null);
          setAuthUserName(String(data.name || 'Admin').trim());
          setAuthUserEmail(String(data.email || '').trim());
          return;
        }
      } catch {
        // fallback to cached display session if available
      }
      try {
        const sessionStr =
          typeof window !== 'undefined' ? localStorage.getItem('user_session') : null;
        const sessionUser = sessionStr ? JSON.parse(sessionStr) : null;
        if (sessionUser?.id) setAuthUserId(String(sessionUser.id));
        if (sessionUser?.email) setAuthUserEmail(String(sessionUser.email));
        const fallbackName =
          sessionUser?.full_name ||
          sessionUser?.name ||
          (sessionUser?.email ? sessionUser.email.split('@')[0] : 'Unknown User');
        setAuthUserName(String(fallbackName).trim());
      } catch {
        // keep default
      }
    };

    const today = getTodayDhaka();
    setTodayDhaka(today);
    setReportDate((prev) => prev || today);
    loadLoggedInUser();
  }, []);

  const fetchData = async (
    dateOverride?: string,
    jobIdsOverride?: string[],
    histLimitOverride?: number
  ) => {
    const targetDate = dateOverride || reportDate;
    if (!targetDate) return;

    try {
      const targetJobs = jobIdsOverride !== undefined ? jobIdsOverride : activeJobIds;
      const targetHistLimit = histLimitOverride !== undefined ? histLimitOverride : historyLimit;
      const params = new URLSearchParams({
        date: targetDate,
        historyLimit: String(targetHistLimit),
      });
      if (targetJobs.length > 0) params.set('jobIds', targetJobs.join(','));

      const res = await fetch(`/api/dp/daily-report?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load daily report data');

      if (data.today_dhaka) setTodayDhaka(data.today_dhaka);
      setSites(data.sites || []);
      setDps(data.distribution_points || []);
      setProducts(data.products || []);
      setManifestTypes(data.manifest_types || []);
      setManifests(data.manifests || []);
      setManifestItems(data.manifest_items || []);
      setInventoryRows(data.inventory || []);
      setHistoryDistributions(data.history_distributions || []);
      setTotalHistoryCount(data.total_history_count || 0);
      setLiveResults(data.live_results || []);
      setSavedDrafts(data.saved_drafts || []);
      setWorkers(data.workers || []);
      setFetchedForDate(targetDate);

      if (data.worker?.status) setWorkerStatus(data.worker.status);
      if (typeof data.worker?.online_count === 'number') {
        setOnlineWorkerCount(data.worker.online_count);
      }

      if (!defaultWorkerInitialized.current && data.default_target_worker) {
        defaultWorkerInitialized.current = true;
        setTargetWorkerId(data.default_target_worker);
      }

      if (!selectedDpId && data.distribution_points && data.distribution_points.length > 0) {
        setSelectedDpId(data.distribution_points[0].id);
      }

      if (Array.isArray(data.jobs) && targetJobs.length > 0) {
        setActiveJobs(data.jobs);
        const allFinished =
          data.jobs.length === targetJobs.length &&
          data.jobs.every((j: JobStatusItem) => j.status === 'done' || j.status === 'error');

        if (allFinished) {
          setActiveJobIds([]);
          const hasErr = data.jobs.some((j: JobStatusItem) => j.status === 'error');
          const summary = applyLiveResultsToDraft(
            data.live_results || [],
            data.manifests || [],
            data.manifest_items || [],
            targetDate
          );

          if (hasErr) {
            showNotice('err', 'Auto-fetch finished with warnings. Check worker console below.');
          } else {
            setSuccessPopup({
              kind: 'fetched',
              title: 'Portal Data Extracted Successfully!',
              subtitle:
                summary.matchedManifests > 0
                  ? `Auto-populated ${summary.matchedManifests} manifest(s) from LPG & NFI portals. Review quantities below before submitting.`
                  : 'Portal fetch completed. No distribution rows were found for this date on the portal.',
              reportDate: targetDate,
              fetchSummary: summary,
            });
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
    if (!reportDate) return;
    fetchData(reportDate, activeJobIds, historyLimit);
  }, [reportDate]);

  useEffect(() => {
    if (!reportDate) return;
    const intervalMs = activeJobIds.length > 0 ? 2500 : 15000;
    const timer = setInterval(() => {
      fetchData(reportDate, activeJobIds, historyLimit);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [reportDate, activeJobIds, selectedDpId, historyLimit]);

  const callApi = useCallback(async (action: string, payload?: any) => {
    const res = await fetch('/api/dp/daily-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  }, []);

  const callApiWithRetry = async (
    action: string,
    payload: any,
    onStatus?: (text: string) => void,
    maxAttempts = 3
  ) => {
    const delaysMs = [2000, 4000, 8000];
    let lastError: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (attempt === 1) {
          onStatus?.('Submitting securely to database (Atomic Transaction)...');
        } else {
          onStatus?.(`Retrying safely (Attempt ${attempt} of ${maxAttempts})...`);
        }

        const res = await fetch('/api/dp/daily-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ action, payload }),
        });

        let data: any = {};
        try {
          data = await res.json();
        } catch {
          data = {};
        }

        if (res.ok) {
          return data;
        }

        const isRetryableStatus = res.status >= 500 || res.status === 408 || res.status === 429;
        const err: any = new Error(data.error || `Server error (${res.status})`);
        if (!isRetryableStatus) {
          err.noRetry = true;
        }
        throw err;
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || '');
        const isValidationErr =
          Boolean(err?.noRetry) ||
          msg.includes('required') ||
          msg.includes('Enter at least one') ||
          msg.includes('not found');
        if (isValidationErr || attempt === maxAttempts) {
          throw err;
        }
      }

      const waitMs = delaysMs[attempt - 1] || 4000;
      onStatus?.(
        `Connection or server busy. Waiting ${waitMs / 1000}s before safe retry (${
          attempt + 1
        }/${maxAttempts})...`
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    throw lastError || new Error('Submission failed after multiple attempts.');
  };

  // Helpers
  const isAllDpsMode = selectedDpId === ALL_DPS_VALUE;
  const selectedDp = !isAllDpsMode ? dps.find((d) => d.id === selectedDpId) || null : null;

  const siteById = (id: string | null) => sites.find((s) => s.id === id) || null;
  const dpById = (id: string | null) => dps.find((d) => d.id === id) || null;
  const productById = (id: string) => products.find((p) => p.id === id) || null;
  const dpNameById = (id: string | null) => dpById(id)?.name || 'Unknown DP';

  const resolveManifestHhMode = (m: MasterManifest): HhCalcMode => {
    if (isValidHhCalcMode(m.effective_hh_calc_mode)) return m.effective_hh_calc_mode;
    if (isValidHhCalcMode(m.hh_calc_mode)) return m.hh_calc_mode;
    const typeKey = String(m.manifest_type || '').trim().toLowerCase();
    const matchedType = manifestTypes.find(
      (t) => String(t.name || '').trim().toLowerCase() === typeKey
    );
    if (isValidHhCalcMode(matchedType?.hh_calc_mode)) return matchedType!.hh_calc_mode;
    return 'sum_item_hh';
  };

  const getWarehouseIdFor = (dpId: string, stream: 'LPG' | 'NFI'): string | null => {
    const dp = dpById(dpId);
    if (!dp) return null;
    return stream === 'LPG' ? dp.lpg_warehouse_id || null : dp.nfi_warehouse_id || null;
  };

  const detectManifestStream = (m: MasterManifest): 'LPG' | 'NFI' => {
    const portal = siteById(m.portal_site_id);
    if (portal) {
      const name = `${portal.site_name} ${portal.site_code || ''}`.toLowerCase();
      if (name.includes('lpg')) return 'LPG';
      if (name.includes('nfi')) return 'NFI';
    }
    const txt = `${m.manifest_type || ''} ${m.title || ''}`.toLowerCase();
    const looksLpg =
      txt.includes('lpg') ||
      txt.includes('refill') ||
      txt.includes('pressure cooker') ||
      txt.includes('pcrep');
    return looksLpg ? 'LPG' : 'NFI';
  };

  // streamFilter বাদ রাখা হয়েছে যাতে All / LPG / NFI ট্যাবে ক্লিক করলে ড্রাফট না হারায়
  const computeContextKey = (dpId: string, dt: string, incPend: boolean, incInact: boolean) =>
    `${dpId}|${dt}|${incPend}|${incInact}`;

  // Build blocks with strict per-DP priority: Saved Draft (Cloud/Local) > GDT Live Pre-fill > Blank
  const buildDraftBlocksForContext = (
    ignoreSavedDraft = false,
    overrideLiveResults?: LiveResultRow[]
  ) => {
    if (!selectedDpId || !reportDate) {
      setDraftBlocks([]);
      setActiveDraftMeta(null);
      setIsUserDirty(false);
      return;
    }

    contextVersionRef.current += 1;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const lrSource = overrideLiveResults || liveResults;
    const targetDpIds = isAllDpsMode ? dps.map((d) => d.id) : [selectedDpId];
    const targetDpSet = new Set(targetDpIds);

    // প্রতি DP-র জন্য সর্বশেষ ড্রাফট (Cloud বনাম LocalStorage) খুঁজে বের করা
    const draftByDp = new Map<
      string,
      {
        payload: SavedDraftPayload;
        remarks: string;
        source: 'cloud' | 'local';
        savedAtText: string;
        savedByName: string;
        savedAtMs: number;
      }
    >();
    let needsCloudSyncFromLocal = false;

    if (!ignoreSavedDraft) {
      for (const dpId of targetDpIds) {
        const cloudRow =
          savedDrafts.find(
            (d) =>
              d.distribution_point_id === dpId &&
              String(d.report_date || '').split('T')[0] === reportDate
          ) || null;
        const localRow = readLocalDraft(dpId, reportDate);

        const cloudTimeMs = cloudRow?.updated_at ? new Date(cloudRow.updated_at).getTime() : 0;
        const localTimeMs = localRow?.saved_at_ms || 0;

        if (localRow && localTimeMs > cloudTimeMs + 2000) {
          draftByDp.set(dpId, {
            payload: localRow.draft_data,
            remarks: localRow.remarks || '',
            source: 'local',
            savedAtText: formatDhakaTime(new Date(localTimeMs).toISOString()),
            savedByName: localRow.saved_by_name || authUserName,
            savedAtMs: localTimeMs,
          });
          needsCloudSyncFromLocal = true;
        } else if (cloudRow && cloudRow.draft_data) {
          draftByDp.set(dpId, {
            payload: cloudRow.draft_data,
            remarks: cloudRow.remarks || '',
            source: 'cloud',
            savedAtText: cloudRow.updated_at_gmt6 || formatDhakaTime(cloudRow.updated_at),
            savedByName: cloudRow.updated_by_name || 'Officer',
            savedAtMs: cloudTimeMs,
          });
        } else if (localRow) {
          draftByDp.set(dpId, {
            payload: localRow.draft_data,
            remarks: localRow.remarks || '',
            source: 'local',
            savedAtText: formatDhakaTime(new Date(localTimeMs).toISOString()),
            savedByName: localRow.saved_by_name || authUserName,
            savedAtMs: localTimeMs,
          });
          needsCloudSyncFromLocal = true;
        }
      }
    }

    const draftManifestIds = new Set<string>();
    for (const dInfo of draftByDp.values()) {
      for (const mId of Object.keys(dInfo.payload.manifests || {})) {
        draftManifestIds.add(mId);
      }
    }

    const eligibleManifests = manifests.filter((m) => {
      if (draftManifestIds.has(m.id) && m.distribution_point_id && targetDpSet.has(m.distribution_point_id)) {
        return true;
      }
      if (!m.distribution_point_id || !targetDpSet.has(m.distribution_point_id)) return false;
      if (!includeInactiveManifests && !m.effective_active) return false;
      if (!includePendingManifests && m.review_status === 'pending_review') return false;
      return true;
    });

    const dpOrderMap = new Map<string, number>();
    dps.forEach((d, idx) => dpOrderMap.set(d.id, idx));

    eligibleManifests.sort((a, b) => {
      const dpDiff =
        (dpOrderMap.get(a.distribution_point_id || '') ?? 999) -
        (dpOrderMap.get(b.distribution_point_id || '') ?? 999);
      if (dpDiff !== 0) return dpDiff;
      const streamA = detectManifestStream(a) === 'LPG' ? 0 : 1;
      const streamB = detectManifestStream(b) === 'LPG' ? 0 : 1;
      if (streamA !== streamB) return streamA - streamB;
      return (a.sort_order ?? 999) - (b.sort_order ?? 999);
    });

    const blocks: DraftManifestBlock[] = eligibleManifests.map((m) => {
      const dpId = m.distribution_point_id || (!isAllDpsMode ? selectedDpId : dps[0]?.id || '');
      const stream = detectManifestStream(m);
      const hhMode = resolveManifestHhMode(m);
      const rules = manifestItems
        .filter((it) => it.manifest_id === m.id)
        .sort((a, b) => (Number(a.sort_order) || 999) - (Number(b.sort_order) || 999));

      const dpDraft = draftByDp.get(dpId);

      // অগ্রাধিকার ১: ওই DP-র সেভ করা ড্রাফট থাকলে সেটিই লোড হবে (GDT ওভাররাইট করবে না)
      if (dpDraft) {
        const savedM = dpDraft.payload.manifests?.[m.id];
        const savedProds = savedM?.products || [];
        const savedByProdId = new Map<string, SavedManifestDraftOverlay['products'][number]>();
        for (const sp of savedProds) {
          if (sp.product_id) savedByProdId.set(sp.product_id, sp);
        }

        const usedProdIds = new Set<string>();
        const prodLines: DraftProductLine[] = rules.map((r, idx) => {
          usedProdIds.add(r.product_id);
          const sp = savedByProdId.get(r.product_id);
          return {
            key: `${m.id}_${r.product_id}_${idx}`,
            product_id: r.product_id,
            qty_per_hh: Number(r.qty_per_hh) || 1,
            report_column_header: r.report_column_header || '',
            quantity: sp ? Number(sp.quantity) || 0 : 0,
            item_hh: sp ? Number(sp.item_hh) || 0 : 0,
            hh_manually_edited: sp ? Boolean(sp.hh_manually_edited) : false,
          };
        });

        savedProds.forEach((sp, idx) => {
          if (sp.product_id && !usedProdIds.has(sp.product_id)) {
            prodLines.push({
              key: `${m.id}_draft_${sp.product_id}_${idx}`,
              product_id: sp.product_id,
              qty_per_hh: 1,
              report_column_header: '',
              quantity: Number(sp.quantity) || 0,
              item_hh: Number(sp.item_hh) || 0,
              hh_manually_edited: Boolean(sp.hh_manually_edited),
            });
          }
        });

        const savedManuallyEdited = Boolean(savedM?.total_hh_manually_edited);
        const restoredTotalHh = savedM
          ? savedManuallyEdited || hhMode === 'manual_required'
            ? String(savedM.total_hh || '')
            : savedM.total_hh || computeAutoManifestHh(hhMode, prodLines)
          : '';

        return {
          manifest_id: m.id,
          distribution_point_id: dpId,
          stream_type: stream,
          title: m.title,
          portal_site_id: m.portal_site_id,
          portal_manifest_name: m.portal_manifest_name,
          manifest_type: m.manifest_type,
          report_category: m.report_category,
          source_daily_report_name: m.source_daily_report_name,
          hh_calc_mode: hhMode,
          valid_from: m.valid_from,
          valid_to: m.valid_to,
          effective_active: m.effective_active,
          total_hh: restoredTotalHh,
          total_hh_manually_edited: savedManuallyEdited,
          entry_mode: savedM ? 'hybrid' : m.report_category === 'manual_only' ? 'manual' : 'auto',
          fetch_status: m.report_category === 'manual_only' ? 'manual_only' : 'not_fetched',
          restored_from_draft: Boolean(savedM),
          last_fetched_at: null,
          pdf_saved_path: null,
          raw_preview: '',
          products: prodLines,
        };
      }

      // অগ্রাধিকার ২: ওই DP-তে ড্রাফট না থাকলে GDT লাইভ ডেটা প্রি-ফিল (কিন্তু অটো-ড্রাফট সেভ হবে না)
      const matchedLive = findLatestLiveResult(
        lrSource,
        reportDate,
        m.portal_manifest_name,
        m.source_daily_report_name
      );

      if (matchedLive && m.report_category !== 'manual_only') {
        const parsed = extractAutoQuantitiesFromLiveResult(matchedLive, m, rules);
        const prodLines: DraftProductLine[] = rules.map((r, idx) => {
          const qty = parsed.hasData ? parsed.productQuantities[r.product_id]?.qty ?? 0 : 0;
          return {
            key: `${m.id}_${r.product_id}_${idx}`,
            product_id: r.product_id,
            qty_per_hh: Number(r.qty_per_hh) || 1,
            report_column_header: r.report_column_header || '',
            quantity: qty,
            item_hh: qty,
            hh_manually_edited: false,
          };
        });

        const autoHh = parsed.hasData
          ? hhMode === 'manual_required'
            ? parsed.extractedTotalCount > 0
              ? String(parsed.extractedTotalCount)
              : ''
            : computeAutoManifestHh(hhMode, prodLines)
          : '';

        return {
          manifest_id: m.id,
          distribution_point_id: dpId,
          stream_type: stream,
          title: m.title,
          portal_site_id: m.portal_site_id,
          portal_manifest_name: m.portal_manifest_name,
          manifest_type: m.manifest_type,
          report_category: m.report_category,
          source_daily_report_name: m.source_daily_report_name,
          hh_calc_mode: hhMode,
          valid_from: m.valid_from,
          valid_to: m.valid_to,
          effective_active: m.effective_active,
          total_hh: autoHh,
          total_hh_manually_edited: false,
          entry_mode: 'auto',
          fetch_status: parsed.hasData ? 'matched' : 'no_rows',
          restored_from_draft: false,
          last_fetched_at: matchedLive.updated_at || matchedLive.created_at,
          pdf_saved_path: matchedLive.pdf_saved_path || null,
          raw_preview: parsed.rawPreview,
          products: prodLines,
        };
      }

      // অগ্রাধিকার ৩: খালি ড্রাফট
      const prodLines: DraftProductLine[] = rules.map((r, idx) => ({
        key: `${m.id}_${r.product_id}_${idx}`,
        product_id: r.product_id,
        qty_per_hh: Number(r.qty_per_hh) || 1,
        report_column_header: r.report_column_header || '',
        quantity: 0,
        item_hh: 0,
        hh_manually_edited: false,
      }));

      return {
        manifest_id: m.id,
        distribution_point_id: dpId,
        stream_type: stream,
        title: m.title,
        portal_site_id: m.portal_site_id,
        portal_manifest_name: m.portal_manifest_name,
        manifest_type: m.manifest_type,
        report_category: m.report_category,
        source_daily_report_name: m.source_daily_report_name,
        hh_calc_mode: hhMode,
        valid_from: m.valid_from,
        valid_to: m.valid_to,
        effective_active: m.effective_active,
        total_hh: '',
        total_hh_manually_edited: false,
        entry_mode: m.report_category === 'manual_only' ? 'manual' : 'auto',
        fetch_status: m.report_category === 'manual_only' ? 'manual_only' : 'not_fetched',
        restored_from_draft: false,
        last_fetched_at: null,
        pdf_saved_path: null,
        raw_preview: '',
        products: prodLines,
      };
    });

    // সর্বশেষ ড্রাফট মেটাডাটা প্রস্তুত করা
    const draftEntries = Array.from(draftByDp.entries());
    let summaryMeta: {
      source: 'cloud' | 'local';
      savedAtText: string;
      savedByName: string;
      dpIds: string[];
    } | null = null;
    let restoredRemarks = '';

    if (draftEntries.length > 0) {
      draftEntries.sort((a, b) => b[1].savedAtMs - a[1].savedAtMs);
      const newest = draftEntries[0][1];
      summaryMeta = {
        source: newest.source,
        savedAtText: newest.savedAtText,
        savedByName: newest.savedByName,
        dpIds: draftEntries.map(([id]) => id),
      };
      restoredRemarks = newest.remarks || '';
    }

    setDraftBlocks(blocks);
    setRemarks(restoredRemarks);
    setActiveDraftMeta(summaryMeta);
    setDraftSaveState(summaryMeta ? 'saved' : 'idle');
    setIsUserDirty(needsCloudSyncFromLocal);
  };

  // Save Draft(s) to Cloud DB + LocalStorage (supports both Single DP and ALL_DPS mode)
  const persistDraftNow = useCallback(
    async (manualTrigger = false) => {
      if (loadedDist || !selectedDpId || !reportDate) return;
      const versionAtStart = contextVersionRef.current;
      const currentBlocks = draftBlocksRef.current;
      const currentRemarks = latestRemarksRef.current;

      const dpIdsToSave: string[] = [];
      if (selectedDpId === ALL_DPS_VALUE) {
        const dpSet = new Set<string>(activeDraftMeta?.dpIds || []);
        for (const b of currentBlocks) {
          const hasData =
            b.total_hh.trim() !== '' ||
            b.products.some((pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0));
          if (hasData && b.distribution_point_id) dpSet.add(b.distribution_point_id);
        }
        dpIdsToSave.push(...Array.from(dpSet));
      } else {
        dpIdsToSave.push(selectedDpId);
      }

      if (dpIdsToSave.length === 0) {
        if (manualTrigger) showNotice('err', 'No draft input to save yet.');
        return;
      }

      const draftsPayload = dpIdsToSave.map((dpId) => {
        const data = serializeBlocksForDp(currentBlocks, dpId);
        writeLocalDraft({
          distribution_point_id: dpId,
          report_date: reportDate,
          remarks: currentRemarks,
          draft_data: data,
          saved_at_ms: data.saved_at_ms,
          saved_by_name: authUserName,
        });
        return {
          distribution_point_id: dpId,
          remarks: currentRemarks,
          draft_data: data,
        };
      });

      setDraftSaveState('saving');
      try {
        const res = await callApi('save_draft', {
          report_date: reportDate,
          drafts: draftsPayload,
        });

        if (versionAtStart !== contextVersionRef.current) return;

        const savedAtText = res.saved_at_gmt6 || formatDhakaTime(new Date().toISOString());
        const savedByName = res.saved_by_name || authUserName;

        setActiveDraftMeta({
          source: 'cloud',
          savedAtText,
          savedByName,
          dpIds: dpIdsToSave,
        });
        setDraftSaveState('saved');
        setIsUserDirty(false);

        if (Array.isArray(res.saved_drafts) && res.saved_drafts.length > 0) {
          setSavedDrafts((prev) => {
            const incoming = res.saved_drafts as SavedDraftRow[];
            const incomingKeys = new Set(
              incoming.map(
                (r) => `${r.distribution_point_id}::${String(r.report_date).split('T')[0]}`
              )
            );
            const kept = prev.filter(
              (d) =>
                !incomingKeys.has(
                  `${d.distribution_point_id}::${String(d.report_date).split('T')[0]}`
                )
            );
            return [...kept, ...incoming];
          });
        }

        if (manualTrigger) {
          showNotice(
            'ok',
            `Draft saved to cloud (${savedAtText})${
              dpIdsToSave.length > 1 ? ` for ${dpIdsToSave.length} DPs` : ''
            }.`
          );
        }
      } catch (err: any) {
        if (versionAtStart !== contextVersionRef.current) return;
        setDraftSaveState('error');
        setActiveDraftMeta({
          source: 'local',
          savedAtText: formatDhakaTime(new Date().toISOString()),
          savedByName: authUserName,
          dpIds: dpIdsToSave,
        });
        if (manualTrigger) {
          showNotice(
            'err',
            `Cloud draft save failed (saved locally in browser): ${err?.message || 'Network error'}`
          );
        }
      }
    },
    [loadedDist, selectedDpId, reportDate, activeDraftMeta, authUserName, callApi, showNotice]
  );

  // Debounced Auto-Save (কেবল ইউজার নিজে টাইপ/পরিবর্তন করলে — GDT প্রি-ফিল থেকে নয়)
  useEffect(() => {
    if (!isUserDirty || loadedDist || !selectedDpId || !reportDate) return;

    // তাৎক্ষণিক লোকাল ব্যাকআপ
    if (selectedDpId !== ALL_DPS_VALUE) {
      const data = serializeBlocksForDp(draftBlocks, selectedDpId);
      writeLocalDraft({
        distribution_point_id: selectedDpId,
        report_date: reportDate,
        remarks,
        draft_data: data,
        saved_at_ms: data.saved_at_ms,
        saved_by_name: authUserName,
      });
    } else {
      const activeDpSet = new Set<string>();
      for (const b of draftBlocks) {
        const hasData =
          b.total_hh.trim() !== '' ||
          b.products.some((pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0));
        if (hasData && b.distribution_point_id) activeDpSet.add(b.distribution_point_id);
      }
      for (const dpId of activeDpSet) {
        const data = serializeBlocksForDp(draftBlocks, dpId);
        writeLocalDraft({
          distribution_point_id: dpId,
          report_date: reportDate,
          remarks,
          draft_data: data,
          saved_at_ms: data.saved_at_ms,
          saved_by_name: authUserName,
        });
      }
    }

    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      persistDraftNow(false);
    }, 2500);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [draftBlocks, remarks, isUserDirty, loadedDist, selectedDpId, reportDate, authUserName, persistDraftNow]);

  // Discard Saved Draft (Cloud + Local) & Restore Fresh / GDT Pre-fill
  const handleDiscardDraft = async () => {
    if (!selectedDpId || !reportDate) return;
    const dpIdsToDelete =
      selectedDpId === ALL_DPS_VALUE
        ? activeDraftMeta?.dpIds || dps.map((d) => d.id)
        : [selectedDpId];
    if (dpIdsToDelete.length === 0) return;

    setDiscardingDraft(true);
    try {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      for (const dpId of dpIdsToDelete) {
        removeLocalDraft(dpId, reportDate);
      }
      await callApi('delete_draft', {
        report_date: reportDate,
        distribution_point_ids: dpIdsToDelete,
      });

      const delSet = new Set(dpIdsToDelete);
      setSavedDrafts((prev) =>
        prev.filter(
          (d) =>
            !(delSet.has(d.distribution_point_id) && String(d.report_date).split('T')[0] === reportDate)
        )
      );
      buildDraftBlocksForContext(true);
      showNotice('ok', 'Saved draft discarded. Restored fresh / synced portal inputs.');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to discard draft.');
    } finally {
      setDiscardingDraft(false);
    }
  };

  const handleLoadPreviousReport = (dist: HistoryDistributionRecord) => {
    const dpId = dist.distribution_points?.id || dist.distribution_point_id;
    const distDateStr = String(dist.distribution_date || '').split('T')[0];

    contextVersionRef.current += 1;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const savedItemsByManifest = new Map<string, typeof dist.distribution_items>();
    for (const it of dist.distribution_items || []) {
      const mId = it.manifest_id || `unlinked_${it.id}`;
      const list = savedItemsByManifest.get(mId) || [];
      list.push(it);
      savedItemsByManifest.set(mId, list);
    }

    const dpManifests = manifests.filter((m) => {
      if (savedItemsByManifest.has(m.id)) return true;
      if (m.distribution_point_id !== dpId) return false;
      const activeOnThatDate = computeManifestActiveOnDate(m, distDateStr);
      if (!includeInactiveManifests && !activeOnThatDate) return false;
      if (!includePendingManifests && m.review_status === 'pending_review') return false;
      return true;
    });

    dpManifests.sort((a, b) => {
      const sA = detectManifestStream(a) === 'LPG' ? 0 : 1;
      const sB = detectManifestStream(b) === 'LPG' ? 0 : 1;
      if (sA !== sB) return sA - sB;
      return (a.sort_order ?? 999) - (b.sort_order ?? 999);
    });

    const loadedBlocks: DraftManifestBlock[] = [];
    const handledManifestIds = new Set<string>();

    for (const masterM of dpManifests) {
      handledManifestIds.add(masterM.id);
      const stream = detectManifestStream(masterM);
      const hhMode = resolveManifestHhMode(masterM);
      const rules = manifestItems.filter((r) => r.manifest_id === masterM.id);
      const savedLines = savedItemsByManifest.get(masterM.id) || [];

      const savedByProdId = new Map<string, (typeof savedLines)[number]>();
      for (const sl of savedLines) {
        savedByProdId.set(sl.product_id, sl);
      }

      const savedManifestHhRow = savedLines.find(
        (x) => typeof x.manifest_total_hh === 'number' && x.manifest_total_hh !== null
      );

      const usedProdIds = new Set<string>();
      const prodLines: DraftProductLine[] = rules.map((r, idx) => {
        usedProdIds.add(r.product_id);
        const saved = savedByProdId.get(r.product_id);
        const qty = saved ? Number(saved.quantity) || 0 : 0;
        const itemHh = saved ? Number(saved.total_hh) || 0 : 0;
        return {
          key: `${masterM.id}_${r.product_id}_${idx}`,
          product_id: r.product_id,
          qty_per_hh: Number(r.qty_per_hh) || 1,
          report_column_header: r.report_column_header || '',
          quantity: qty,
          item_hh: itemHh,
          hh_manually_edited: saved ? itemHh !== qty : false,
        };
      });

      savedLines.forEach((sl, idx) => {
        if (!usedProdIds.has(sl.product_id)) {
          const qty = Number(sl.quantity) || 0;
          const itemHh = Number(sl.total_hh) || 0;
          prodLines.push({
            key: `${masterM.id}_saved_${sl.product_id}_${idx}`,
            product_id: sl.product_id,
            qty_per_hh: 1,
            report_column_header: '',
            quantity: qty,
            item_hh: itemHh,
            hh_manually_edited: itemHh !== qty,
          });
        }
      });

      const autoFromLoaded = computeAutoManifestHh(hhMode, prodLines);
      const savedHhStr = savedManifestHhRow
        ? String(savedManifestHhRow.manifest_total_hh)
        : autoFromLoaded;

      loadedBlocks.push({
        manifest_id: masterM.id,
        distribution_point_id: dpId,
        stream_type: stream,
        title: masterM.title,
        portal_site_id: masterM.portal_site_id,
        portal_manifest_name: masterM.portal_manifest_name,
        manifest_type: masterM.manifest_type,
        report_category: masterM.report_category,
        source_daily_report_name: masterM.source_daily_report_name,
        hh_calc_mode: hhMode,
        valid_from: masterM.valid_from,
        valid_to: masterM.valid_to,
        effective_active: computeManifestActiveOnDate(masterM, distDateStr),
        total_hh: savedHhStr,
        total_hh_manually_edited: Boolean(savedManifestHhRow && savedHhStr !== autoFromLoaded),
        entry_mode: savedLines.length > 0 ? 'hybrid' : 'manual',
        fetch_status: 'not_fetched',
        restored_from_draft: false,
        last_fetched_at: null,
        pdf_saved_path: null,
        raw_preview: '',
        products: prodLines,
      });
    }

    for (const [mId, items] of savedItemsByManifest.entries()) {
      if (handledManifestIds.has(mId)) continue;
      const savedManifestHhRow = items.find(
        (x) => typeof x.manifest_total_hh === 'number' && x.manifest_total_hh !== null
      );
      const firstProdType = String(items[0]?.products?.product_type || '').toLowerCase();
      const stream: 'LPG' | 'NFI' = firstProdType.includes('lpg') ? 'LPG' : 'NFI';
      const prodLines: DraftProductLine[] = items.map((si, idx) => {
        const qty = Number(si.quantity) || 0;
        const itemHh = Number(si.total_hh) || 0;
        return {
          key: `${mId}_${si.product_id}_${idx}`,
          product_id: si.product_id,
          qty_per_hh: 1,
          report_column_header: '',
          quantity: qty,
          item_hh: itemHh,
          hh_manually_edited: itemHh !== qty,
        };
      });

      loadedBlocks.push({
        manifest_id: mId,
        distribution_point_id: dpId,
        stream_type: stream,
        title: items[0]?.manifests?.title || 'Saved Manifest',
        portal_site_id: null,
        portal_manifest_name: null,
        manifest_type: null,
        report_category: 'manual_only',
        source_daily_report_name: null,
        hh_calc_mode: 'sum_item_hh',
        valid_from: null,
        valid_to: null,
        effective_active: true,
        total_hh: savedManifestHhRow
          ? String(savedManifestHhRow.manifest_total_hh)
          : computeAutoManifestHh('sum_item_hh', prodLines),
        total_hh_manually_edited: Boolean(savedManifestHhRow),
        entry_mode: 'hybrid',
        fetch_status: 'not_fetched',
        restored_from_draft: false,
        last_fetched_at: null,
        pdf_saved_path: null,
        raw_preview: '',
        products: prodLines,
      });
    }

    const nextKey = computeContextKey(
      dpId,
      distDateStr,
      includePendingManifests,
      includeInactiveManifests
    );
    activeRequestIdRef.current = null;
    setSubmitStatusText('');
    setSubmitErrorText('');
    setDuplicateWarningOpen(false);
    setIsUserDirty(false);
    setActiveDraftMeta(null);
    setDraftSaveState('idle');
    setSelectedDpId(dpId);
    setReportDate(distDateStr);
    setStreamFilter('ALL');
    setLoadedDist(dist);
    setRemarks(dist.remarks || '');
    setDraftBlocks(loadedBlocks);
    setDraftInitializedKey(nextKey);

    showNotice(
      'ok',
      `Full Manifest Edit Mode: Loaded DIST-${dist.id.split('-')[0].toUpperCase()} (${dpNameById(
        dpId
      )}) with all active LPG & NFI manifests. Add or adjust items and submit to update this transaction.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitLoadedEditMode = () => {
    activeRequestIdRef.current = null;
    setSubmitStatusText('');
    setSubmitErrorText('');
    setLoadedDist(null);
    setRemarks('');
    setIsUserDirty(false);
    setDraftInitializedKey('');
    showNotice('ok', 'Switched back to New Report Draft mode.');
  };

  const currentContextKey = computeContextKey(
    selectedDpId,
    reportDate,
    includePendingManifests,
    includeInactiveManifests
  );

  useEffect(() => {
    if (
      !loading &&
      selectedDpId &&
      reportDate &&
      fetchedForDate === reportDate &&
      currentContextKey !== draftInitializedKey
    ) {
      setLoadedDist(null);
      buildDraftBlocksForContext(false);
      setDraftInitializedKey(currentContextKey);
    }
  }, [loading, currentContextKey, fetchedForDate, manifests, liveResults, savedDrafts]);

  // Apply Live GDT Results (does NOT auto-save draft — only fills screen inputs)
  const applyLiveResultsToDraft = (
    latestLiveResults: LiveResultRow[],
    allManifests: MasterManifest[],
    allRules: ManifestItemRule[],
    targetDateOverride?: string
  ) => {
    const activeDate = targetDateOverride || reportDate;
    let matchedManifests = 0;
    let zeroRowManifests = 0;
    let totalProductsPopulated = 0;
    let totalQtyExtracted = 0;
    const details: { title: string; stream: 'LPG' | 'NFI'; preview: string }[] = [];

    const nextBlocks = draftBlocksRef.current.map((block) => {
      if (block.report_category === 'manual_only' || !block.portal_manifest_name) {
        return block;
      }
      const mObj = allManifests.find((m) => m.id === block.manifest_id);
      if (!mObj) return block;

      const rules = allRules.filter((r) => r.manifest_id === block.manifest_id);
      const matchedLive = findLatestLiveResult(
        latestLiveResults,
        activeDate,
        block.portal_manifest_name,
        block.source_daily_report_name
      );

      if (!matchedLive) return block;

      const parsed = extractAutoQuantitiesFromLiveResult(matchedLive, mObj, rules);

      const nextProducts: DraftProductLine[] =
        block.products.length > 0
          ? block.products.map((pl) => {
              const nextQty = parsed.productQuantities[pl.product_id]?.qty ?? pl.quantity;
              return {
                ...pl,
                quantity: nextQty,
                item_hh: pl.hh_manually_edited ? pl.item_hh : nextQty,
              };
            })
          : rules.map((r, idx) => {
              const qty = parsed.productQuantities[r.product_id]?.qty ?? 0;
              return {
                key: `${block.manifest_id}_${r.product_id}_${idx}`,
                product_id: r.product_id,
                qty_per_hh: Number(r.qty_per_hh) || 1,
                report_column_header: r.report_column_header || '',
                quantity: qty,
                item_hh: qty,
                hh_manually_edited: false,
              };
            });

      let nextTotalHh = block.total_hh;
      if (!block.total_hh_manually_edited) {
        if (parsed.hasData) {
          nextTotalHh =
            block.hh_calc_mode === 'manual_required'
              ? parsed.extractedTotalCount > 0
                ? String(parsed.extractedTotalCount)
                : block.total_hh
              : computeAutoManifestHh(block.hh_calc_mode, nextProducts);
        }
      }

      if (parsed.hasData) {
        matchedManifests += 1;
        const blockQty = nextProducts.reduce((s, p) => s + (p.quantity || 0), 0);
        totalQtyExtracted += blockQty;
        totalProductsPopulated += nextProducts.filter((p) => p.quantity > 0).length;
        details.push({
          title: block.title,
          stream: block.stream_type,
          preview: parsed.rawPreview || `Qty: ${blockQty}`,
        });
      } else {
        zeroRowManifests += 1;
      }

      return {
        ...block,
        total_hh: nextTotalHh,
        entry_mode: 'auto' as const,
        fetch_status: (parsed.hasData ? 'matched' : 'no_rows') as 'matched' | 'no_rows',
        restored_from_draft: false,
        last_fetched_at: matchedLive.updated_at || matchedLive.created_at,
        pdf_saved_path: matchedLive.pdf_saved_path || null,
        raw_preview: parsed.rawPreview,
        products: nextProducts,
      };
    });

    setDraftBlocks(nextBlocks);
    return {
      matchedManifests,
      zeroRowManifests,
      totalProductsPopulated,
      totalQtyExtracted,
      details,
    };
  };

  const handleAutoFetchDailyData = async () => {
    if (workerStatus === 'offline') {
      showNotice(
        'err',
        'No online Daily Helper worker PC detected. Make sure Daily Helper is running on an office PC.'
      );
      return;
    }

    if (targetWorkerId !== 'AUTO') {
      const targetPc = workers.find((w) => w.worker_id === targetWorkerId);
      if (targetPc && (targetPc.status === 'offline' || targetPc.status === 'paused')) {
        showNotice(
          'err',
          `Selected PC "${targetPc.worker_name}" is currently ${targetPc.status.toUpperCase()}. Switch Target PC to Auto or resume it.`
        );
        return;
      }
    }

    const fetchableBlocks = visibleDraftBlocks.filter(
      (b) =>
        b.report_category !== 'manual_only' &&
        b.portal_site_id &&
        b.portal_manifest_name &&
        b.source_daily_report_name
    );

    if (fetchableBlocks.length === 0) {
      showNotice(
        'err',
        'No auto-fetchable manifests found in current view. Ensure Manifests have a Source Daily Report configured in Master Manifests.'
      );
      return;
    }

    const sortedFetchables = [...fetchableBlocks].sort((a, b) => {
      const pA = a.stream_type === 'LPG' ? 0 : 1;
      const pB = b.stream_type === 'LPG' ? 0 : 1;
      return pA - pB;
    });

    const bySite = new Map<string, any[]>();
    for (const b of sortedFetchables) {
      const list = bySite.get(b.portal_site_id!) || [];
      list.push({
        report_name: b.source_daily_report_name!,
        manifest_name: b.portal_manifest_name!,
        date_mode: 'single',
        read_mode: 'html',
      });
      bySite.set(b.portal_site_id!, list);
    }

    const site_batches = Array.from(bySite.entries()).map(([site_id, items]) => ({
      site_id,
      items,
    }));

    setTriggeringFetch(true);
    try {
      setActiveJobs([]);
      const res = await callApi('trigger_auto_fetch', {
        date: reportDate,
        site_batches,
        download_pdf: downloadPdf,
        show_browser: showBrowser,
        target_worker_id: targetWorkerId,
      });
      setActiveJobIds(res.job_ids || []);
      showNotice(
        'ok',
        `Auto-fetching ${fetchableBlocks.length} active manifest(s) for ${reportDate} (LPG first, then NFI)...`
      );
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setTriggeringFetch(false);
    }
  };

  // Input Handlers (সব ইউজার এডিটে isUserDirty = true ও ডায়নামিক HH রিক্যালকুলেট)
  const updateBlockTotalHh = (manifestId: string, rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    setDraftBlocks((prev) =>
      prev.map((b) => {
        if (b.manifest_id !== manifestId) return b;
        return {
          ...b,
          total_hh: cleaned,
          total_hh_manually_edited: true,
          entry_mode: b.entry_mode === 'auto' ? 'hybrid' : b.entry_mode,
        };
      })
    );
    if (!loadedDist) setIsUserDirty(true);
  };

  const resetBlockTotalHhToAuto = (manifestId: string) => {
    setDraftBlocks((prev) =>
      prev.map((b) => {
        if (b.manifest_id !== manifestId) return b;
        return {
          ...b,
          total_hh: computeAutoManifestHh(b.hh_calc_mode, b.products),
          total_hh_manually_edited: false,
        };
      })
    );
    if (!loadedDist) setIsUserDirty(true);
  };

  const updateProductLine = (
    manifestId: string,
    lineKey: string,
    patch: Partial<DraftProductLine>
  ) => {
    setDraftBlocks((prev) =>
      prev.map((b) => {
        if (b.manifest_id !== manifestId) return b;
        const nextProducts = b.products.map((pl) =>
          pl.key === lineKey ? { ...pl, ...patch } : pl
        );
        const hasAnyActive = nextProducts.some(
          (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
        );
        let nextTotalHh = b.total_hh;
        let nextManualFlag = b.total_hh_manually_edited;

        if (!hasAnyActive) {
          nextTotalHh = '';
          nextManualFlag = false;
        } else if (!b.total_hh_manually_edited && b.hh_calc_mode !== 'manual_required') {
          nextTotalHh = computeAutoManifestHh(b.hh_calc_mode, nextProducts);
        }

        return {
          ...b,
          total_hh: nextTotalHh,
          total_hh_manually_edited: nextManualFlag,
          entry_mode: b.entry_mode === 'auto' ? 'hybrid' : b.entry_mode,
          products: nextProducts,
        };
      })
    );
    if (!loadedDist) setIsUserDirty(true);
  };

  const handleProductQtyChange = (manifestId: string, pl: DraftProductLine, rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    const nextQty = cleaned ? parseInt(cleaned, 10) : 0;
    const shouldSyncHh = !pl.hh_manually_edited || pl.item_hh === pl.quantity;
    updateProductLine(manifestId, pl.key, {
      quantity: nextQty,
      ...(shouldSyncHh ? { item_hh: nextQty, hh_manually_edited: false } : {}),
    });
  };

  const handleProductHhChange = (manifestId: string, pl: DraftProductLine, rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    const nextHh = cleaned ? parseInt(cleaned, 10) : 0;
    updateProductLine(manifestId, pl.key, {
      item_hh: nextHh,
      hh_manually_edited: nextHh !== pl.quantity,
    });
  };

  const addManualProductLine = (manifestId: string) => {
    setDraftBlocks((prev) =>
      prev.map((b) => {
        if (b.manifest_id !== manifestId) return b;
        return {
          ...b,
          entry_mode: b.entry_mode === 'auto' ? 'hybrid' : b.entry_mode,
          products: [
            ...b.products,
            {
              key: `${manifestId}_manual_${Date.now()}_${Math.random()}`,
              product_id: '',
              qty_per_hh: 1,
              report_column_header: '',
              quantity: 0,
              item_hh: 0,
              hh_manually_edited: false,
            },
          ],
        };
      })
    );
    if (!loadedDist) setIsUserDirty(true);
  };

  const handleAddManualManifestBlock = () => {
    if (!manualAddManifestId) return;
    if (draftBlocks.some((b) => b.manifest_id === manualAddManifestId)) {
      showNotice('err', 'This manifest is already in your current draft.');
      return;
    }
    const m = manifests.find((x) => x.id === manualAddManifestId);
    if (!m) return;
    const rules = manifestItems.filter((it) => it.manifest_id === m.id);
    const dpId = m.distribution_point_id || (!isAllDpsMode ? selectedDpId : dps[0]?.id || '');

    setDraftBlocks((prev) => [
      ...prev,
      {
        manifest_id: m.id,
        distribution_point_id: dpId,
        stream_type: detectManifestStream(m),
        title: m.title,
        portal_site_id: m.portal_site_id,
        portal_manifest_name: m.portal_manifest_name,
        manifest_type: m.manifest_type,
        report_category: m.report_category,
        source_daily_report_name: m.source_daily_report_name,
        hh_calc_mode: resolveManifestHhMode(m),
        valid_from: m.valid_from,
        valid_to: m.valid_to,
        effective_active: m.effective_active,
        total_hh: '',
        total_hh_manually_edited: false,
        entry_mode: 'manual',
        fetch_status: 'manual_only',
        restored_from_draft: false,
        last_fetched_at: null,
        pdf_saved_path: null,
        raw_preview: '',
        products: rules.map((r, idx) => ({
          key: `${m.id}_${r.product_id}_${idx}`,
          product_id: r.product_id,
          qty_per_hh: Number(r.qty_per_hh) || 1,
          report_column_header: r.report_column_header || '',
          quantity: 0,
          item_hh: 0,
          hh_manually_edited: false,
        })),
      },
    ]);
    setManualAddManifestId('');
    if (!loadedDist) setIsUserDirty(true);
  };

  // --- LIVE WAREHOUSE STOCK LOOKUP ---
  const stockByWhAndProduct = new Map<string, number>();
  for (const inv of inventoryRows) {
    stockByWhAndProduct.set(`${inv.warehouse_id}::${inv.product_id}`, Number(inv.quantity) || 0);
  }

  const loadedPrevQtyByProduct = new Map<string, number>();
  if (loadedDist) {
    for (const si of loadedDist.distribution_items || []) {
      loadedPrevQtyByProduct.set(
        si.product_id,
        (loadedPrevQtyByProduct.get(si.product_id) || 0) + (Number(si.quantity) || 0)
      );
    }
  }

  const getAvailableStockFor = (
    dpId: string,
    stream: 'LPG' | 'NFI',
    productId: string
  ): { whId: string | null; available: number; isOpenStock: boolean } => {
    const prod = productById(productId);
    if (prod?.is_open_stock) {
      return { whId: null, available: 999999, isOpenStock: true };
    }
    const whId = getWarehouseIdFor(dpId, stream);
    if (!whId || !productId) return { whId, available: 0, isOpenStock: false };
    const currentStock = stockByWhAndProduct.get(`${whId}::${productId}`) ?? 0;
    const prevAddedBack =
      loadedDist && loadedDist.distribution_point_id === dpId
        ? loadedPrevQtyByProduct.get(productId) || 0
        : 0;
    return { whId, available: currentStock + prevAddedBack, isOpenStock: false };
  };

  const visibleDraftBlocks = useMemo(() => {
    if (streamFilter === 'ALL') return draftBlocks;
    return draftBlocks.filter((b) => b.stream_type === streamFilter);
  }, [draftBlocks, streamFilter]);

  const missingHhBlocks = useMemo(() => {
    return draftBlocks.filter((b) => {
      const hasActiveLine = b.products.some(
        (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
      );
      if (!hasActiveLine) return false;
      const parsed = parseInt(b.total_hh.trim(), 10);
      return !Number.isFinite(parsed) || parsed <= 0;
    });
  }, [draftBlocks]);

  const productSummaryList = (() => {
    const totals = new Map<
      string,
      {
        dp_id: string;
        stream: 'LPG' | 'NFI';
        product_id: string;
        qty: number;
        itemHh: number;
      }
    >();

    for (const b of draftBlocks) {
      for (const pl of b.products) {
        if (!pl.product_id || (pl.quantity <= 0 && pl.item_hh <= 0)) continue;
        const k = `${b.distribution_point_id}::${b.stream_type}::${pl.product_id}`;
        const cur = totals.get(k) || {
          dp_id: b.distribution_point_id,
          stream: b.stream_type,
          product_id: pl.product_id,
          qty: 0,
          itemHh: 0,
        };
        cur.qty += pl.quantity || 0;
        cur.itemHh += pl.item_hh || 0;
        totals.set(k, cur);
      }
    }

    return Array.from(totals.entries()).map(([key, val]) => {
      const prod = productById(val.product_id);
      const { whId, available, isOpenStock } = getAvailableStockFor(
        val.dp_id,
        val.stream,
        val.product_id
      );
      const remainingAfter = available - val.qty;
      return {
        key,
        dp_id: val.dp_id,
        dp_name: dpNameById(val.dp_id),
        stream: val.stream,
        product_id: val.product_id,
        product_name: prod?.name || 'Unknown Product',
        unit_type: prod?.unit_type || 'pcs',
        is_open_stock: isOpenStock,
        draft_qty: val.qty,
        draft_hh: val.itemHh,
        warehouse_id: whId,
        effective_available: available,
        remaining_after: remainingAfter,
        is_shortage: !isOpenStock && Boolean(whId) && remainingAfter < 0,
      };
    });
  })();

  const stockShortages: StockShortageItem[] = productSummaryList
    .filter((p) => p.is_shortage)
    .map((p) => ({
      key: p.key,
      dp_name: p.dp_name,
      stream: p.stream,
      product_name: p.product_name,
      draft_qty: p.draft_qty,
      effective_available: p.effective_available,
      remaining_after: p.remaining_after,
    }));

  const saveGroups: PendingSaveGroup[] = (() => {
    const groupMap = new Map<
      string,
      {
        distribution_id: string | null;
        distribution_point_id: string;
        dp_name: string;
        warehouse_id: string | null;
        hasLpg: boolean;
        hasNfi: boolean;
        items: PendingSaveGroup['items'];
      }
    >();

    for (const b of draftBlocks) {
      const nonZeroLines = b.products.filter(
        (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
      );
      if (nonZeroLines.length === 0) continue;

      const gk = b.distribution_point_id;
      if (!groupMap.has(gk)) {
        const dpObj = dpById(b.distribution_point_id);
        const matchesLoaded =
          loadedDist && loadedDist.distribution_point_id === b.distribution_point_id;

        groupMap.set(gk, {
          distribution_id: matchesLoaded ? loadedDist.id : null,
          distribution_point_id: b.distribution_point_id,
          dp_name: dpNameById(b.distribution_point_id),
          warehouse_id: dpObj?.nfi_warehouse_id || dpObj?.lpg_warehouse_id || null,
          hasLpg: false,
          hasNfi: false,
          items: [],
        });
      }

      const parsedManifestHh = b.total_hh.trim() !== '' ? parseInt(b.total_hh.trim(), 10) : null;
      const grp = groupMap.get(gk)!;
      if (b.stream_type === 'LPG') grp.hasLpg = true;
      else grp.hasNfi = true;

      for (const pl of nonZeroLines) {
        const prod = productById(pl.product_id);
        grp.items.push({
          manifest_id: b.manifest_id,
          manifest_title: b.title,
          stream_type: b.stream_type,
          manifest_total_hh: Number.isFinite(parsedManifestHh as number)
            ? parsedManifestHh
            : null,
          product_id: pl.product_id,
          product_name: prod?.name || 'Unknown Product',
          product_code: prod?.code || undefined,
          unit_type: prod?.unit_type || 'pcs',
          quantity: pl.quantity,
          total_hh: pl.item_hh,
        });
      }
    }

    return Array.from(groupMap.values()).map((g) => ({
      distribution_id: g.distribution_id,
      distribution_point_id: g.distribution_point_id,
      dp_name: g.dp_name,
      warehouse_id: g.warehouse_id,
      distribution_type: g.hasLpg && g.hasNfi ? 'LPG & NFI' : g.hasLpg ? 'LPG' : 'NFI',
      items: g.items,
    }));
  })();

  const totalLinesToSave = saveGroups.reduce((acc, g) => acc + g.items.length, 0);

  const reportsOnSelectedDate = historyDistributions.filter(
    (h) => String(h.distribution_date || '').split('T')[0] === reportDate
  );

  const sameDateReportsForActiveDp = reportsOnSelectedDate.filter((h) => {
    const dpId = h.distribution_points?.id || h.distribution_point_id;
    return isAllDpsMode ? true : dpId === selectedDpId;
  });

  const blocksByDp = (() => {
    const map = new Map<string, DraftManifestBlock[]>();
    for (const b of visibleDraftBlocks) {
      const list = map.get(b.distribution_point_id) || [];
      list.push(b);
      map.set(b.distribution_point_id, list);
    }
    return Array.from(map.entries()).map(([dpId, list]) => ({
      dpId,
      dpName: dpNameById(dpId),
      lpgCount: list.filter((x) => x.stream_type === 'LPG').length,
      nfiCount: list.filter((x) => x.stream_type === 'NFI').length,
      blocks: list,
    }));
  })();

  const handleInitiateSubmit = async () => {
    if (saveGroups.length === 0 || !reportDate) {
      showNotice('err', 'Enter at least one product quantity or HH before submitting.');
      return;
    }

    if (missingHhBlocks.length > 0) {
      const firstMissing = missingHhBlocks[0];
      if (streamFilter !== 'ALL' && firstMissing.stream_type !== streamFilter) {
        setStreamFilter('ALL');
      }
      showNotice(
        'err',
        `Manifest Total HH is required for ${missingHhBlocks.length} manifest(s): ${missingHhBlocks
          .map((m) => m.title)
          .slice(0, 2)
          .join(', ')}${missingHhBlocks.length > 2 ? '...' : ''}`
      );
      setTimeout(() => {
        document
          .getElementById(`manifest-block-${firstMissing.manifest_id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return;
    }

    setIsAdditionalConfirmed(false);
    activeRequestIdRef.current = null;
    setSubmitStatusText('');
    setSubmitErrorText('');
    setCheckingDuplicate(true);

    try {
      const dpIds = Array.from(new Set(saveGroups.map((g) => g.distribution_point_id)));
      const res = await callApi('check_same_day_duplicates', {
        distribution_date: reportDate,
        dp_ids: dpIds,
        exclude_distribution_id: loadedDist?.id || null,
      });

      const existingList: HistoryDistributionRecord[] = res.existing_reports || [];
      if (existingList.length > 0 && !loadedDist) {
        setDuplicateExistingReports(existingList);
        setDuplicateWarningOpen(true);
      } else {
        setDuplicateExistingReports([]);
        setReviewModalOpen(true);
      }
    } catch {
      setReviewModalOpen(true);
    } finally {
      setCheckingDuplicate(false);
    }
  };

  const handleProceedFromDuplicateWarning = () => {
    setDuplicateWarningOpen(false);
    setIsAdditionalConfirmed(true);
    setReviewModalOpen(true);
  };

  const handleConfirmSubmitReport = async () => {
    if (saveGroups.length === 0 || !reportDate) return;
    setSavingReport(true);
    setSubmitErrorText('');
    setSubmitStatusText('Submitting securely to database (Atomic Transaction)...');

    if (!activeRequestIdRef.current) {
      activeRequestIdRef.current = generateClientRequestId('batch');
    }
    const reqId = activeRequestIdRef.current;
    const wasUpdatingLoaded = saveGroups.some((g) => Boolean(g.distribution_id));
    const submittedDateCopy = reportDate;
    const submittedDpIdsCopy = Array.from(new Set(saveGroups.map((g) => g.distribution_point_id)));

    try {
      const res = await callApiWithRetry(
        'save_distribution_batch',
        {
          distribution_date: reportDate,
          remarks,
          operator_id: authUserId,
          operator_name: authUserName,
          operator_email: authUserEmail,
          client_request_id: reqId,
          groups: saveGroups.map((g) => ({
            distribution_id: g.distribution_id,
            distribution_point_id: g.distribution_point_id,
            warehouse_id: g.warehouse_id,
            distribution_type: g.distribution_type,
            items: g.items.map((it) => ({
              manifest_id: it.manifest_id,
              product_id: it.product_id,
              quantity: it.quantity,
              total_hh: it.total_hh,
              manifest_total_hh: it.manifest_total_hh,
            })),
          })),
        },
        (statusMsg) => setSubmitStatusText(statusMsg)
      );

      // সাবমিশন সফল -> সংশ্লিষ্ট সব DP-র লোকাল ড্রাফট ক্লিয়ার
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      for (const dpId of submittedDpIdsCopy) {
        removeLocalDraft(dpId, submittedDateCopy);
      }

      activeRequestIdRef.current = null;
      setSubmitStatusText('');
      setSubmitErrorText('');
      setReviewModalOpen(false);
      setDuplicateWarningOpen(false);
      setDuplicateExistingReports([]);
      setIsAdditionalConfirmed(false);
      setLoadedDist(null);
      setIsUserDirty(false);
      setActiveDraftMeta(null);
      setDraftSaveState('idle');
      setRemarks('');

      await fetchData(reportDate, activeJobIds, historyLimit);
      setDraftInitializedKey('');

      const savedTxns = Array.isArray(res.saved_transactions) ? res.saved_transactions : [];
      setSuccessPopup({
        kind: wasUpdatingLoaded ? 'updated' : 'submitted',
        title: wasUpdatingLoaded
          ? 'Report Updated Successfully!'
          : 'Report Submitted Successfully!',
        subtitle:
          res.message ||
          'All LPG & NFI items, warehouse stocks, and inventory ledger records have been saved atomically.',
        reportDate: submittedDateCopy,
        transactions: savedTxns,
      });
    } catch (err: any) {
      const errMsg = err?.message || 'Network or database error.';
      setSubmitStatusText('');
      setSubmitErrorText(errMsg);
      showNotice('err', `Submit failed safely (no broken data saved): ${errMsg}`);
    } finally {
      setSavingReport(false);
    }
  };

  const handleLoadMoreHistory = async () => {
    setIsLoadingMoreHistory(true);
    const nextLimit = historyLimit + 25;
    setHistoryLimit(nextLimit);
    await fetchData(reportDate, activeJobIds, nextLimit);
    setIsLoadingMoreHistory(false);
  };

  const handleHistoryEditSave = async (payload: {
    distribution_id: string;
    distribution_date: string;
    remarks: string;
    items: {
      id: string;
      manifest_id: string | null;
      product_id: string;
      quantity: number;
      total_hh: number;
    }[];
  }) => {
    try {
      const res = await callApiWithRetry('edit_distribution', {
        ...payload,
        operator_id: authUserId,
        operator_name: authUserName,
        operator_email: authUserEmail,
        client_request_id: generateClientRequestId('edit'),
      });
      await fetchData(reportDate, activeJobIds, historyLimit);

      const totalQty = payload.items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
      setSuccessPopup({
        kind: 'updated',
        title: 'Transaction Updated Successfully!',
        subtitle:
          res.message ||
          'Changes saved and warehouse stock & inventory ledger balances adjusted atomically.',
        reportDate: res.distribution_date || payload.distribution_date,
        transactions: [
          {
            txn_code:
              res.txn_code || `DIST-${payload.distribution_id.split('-')[0].toUpperCase()}`,
            dp_name: res.dp_name || 'Distribution Point',
            item_count: payload.items.length,
            total_qty: totalQty,
          },
        ],
      });
    } catch (err: any) {
      showNotice('err', err.message || 'Edit failed safely.');
      throw err;
    }
  };

  const handleHistoryDeleteConfirm = async (distributionId: string) => {
    try {
      const res = await callApiWithRetry('delete_distribution', {
        distribution_id: distributionId,
      });
      if (loadedDist?.id === distributionId) {
        setLoadedDist(null);
        setDraftInitializedKey('');
      }
      await fetchData(reportDate, activeJobIds, historyLimit);

      setSuccessPopup({
        kind: 'deleted',
        title: 'Transaction Deleted Successfully!',
        subtitle:
          res.message ||
          'The transaction has been permanently removed and all deducted stock has been restored to warehouse inventory.',
        reportDate: res.distribution_date || undefined,
        transactions: [
          {
            txn_code: res.txn_code || `DIST-${distributionId.split('-')[0].toUpperCase()}`,
            dp_name: res.dp_name || 'Distribution Point',
          },
        ],
      });
    } catch (err: any) {
      showNotice('err', err.message || 'Delete failed safely.');
      throw err;
    }
  };

  const handleCopyWhatsAppSummary = async () => {
    const headerTitle = isAllDpsMode
      ? 'All Distribution Points'
      : selectedDp?.name || 'Distribution Point';
    const lines: string[] = [
      `*Daily Distribution Report (${streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter})*`,
      `DP: ${headerTitle}`,
      `Date: ${formatDisplayDate(reportDate)} (GMT+6)`,
      '',
    ];

    for (const dpGroup of blocksByDp) {
      const activeInDp = dpGroup.blocks.filter((b) =>
        b.products.some((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0))
      );
      if (activeInDp.length === 0) continue;

      if (isAllDpsMode) {
        lines.push(`*--- ${dpGroup.dpName} ---*`);
      }

      for (const b of activeInDp) {
        const nonZero = b.products.filter((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0));
        const optHh = b.total_hh.trim() ? ` | Manifest HH: ${b.total_hh.trim()}` : '';
        lines.push(`• [${b.stream_type}] *${b.title}*${optHh}`);
        for (const p of nonZero) {
          const prod = productById(p.product_id);
          const hhLabel = p.item_hh !== p.quantity ? ` (${p.item_hh} HH)` : '';
          lines.push(`   - ${prod?.name || 'Item'}: ${p.quantity}${hhLabel}`);
        }
      }
      lines.push('');
    }

    if (remarks.trim()) {
      lines.push(`Remarks: ${remarks.trim()}`);
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n').trim());
      showNotice('ok', 'Formatted WhatsApp EOD summary copied to clipboard.');
    } catch {
      showNotice('err', 'Could not access clipboard.');
    }
  };

  const allConsoleLogs = activeJobs.flatMap((j) =>
    (j.logs || []).map((l) => ({
      jobId: j.id,
      status: j.status,
      time: l.time,
      message: l.message,
    }))
  );
  const claimedWorkerNames = Array.from(
    new Set(activeJobs.map((j) => j.claimed_by_worker).filter(Boolean))
  ).join(', ');

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
      : workerStatus === 'busy'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/40';

  const lpgInDraftCount = draftBlocks.filter((b) => b.stream_type === 'LPG').length;
  const nfiInDraftCount = draftBlocks.filter((b) => b.stream_type === 'NFI').length;

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-sky-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base md:text-xl font-black tracking-tight truncate">
              DP Daily Distribution Report Generator (Auto + Manual)
            </h1>
            <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
              Combined LPG &amp; NFI single transaction per DP, dynamic Manifest HH, shared cloud
              draft &amp; atomic ledger save
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${
                    workerStatus === 'busy' ? ' (Fetching)' : ''
                  }`
                : workerStatus === 'online'
                ? 'Worker: Online'
                : workerStatus === 'busy'
                ? 'Worker: Fetching...'
                : 'Workers: Offline'}
            </span>
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 transition"
            >
              Master Manifests &amp; Sync
            </Link>
            <Link
              href="/automation/gdt-live"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 transition"
            >
              DP Live Reports
            </Link>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25 transition"
            >
              DP Setup &amp; Vault
            </Link>
          </div>
        </div>
      </header>

      <div className="w-full max-w-[1680px] mx-auto p-3 sm:p-4 md:p-6 space-y-5">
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

        {/* Spacious Control & Auto-Fetch Bar */}
        <div className="bg-white border border-indigo-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          {/* Row 1: Distribution Point + Stream View */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end text-xs">
            <div className="lg:col-span-7">
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-black text-slate-700 uppercase tracking-wider text-[10.5px]">
                  Distribution Point (DP) *
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDpId(isAllDpsMode ? dps[0]?.id || '' : ALL_DPS_VALUE)
                  }
                  className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border transition cursor-pointer ${
                    isAllDpsMode
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  {isAllDpsMode ? '✓ All DPs Active' : 'Switch to All DPs'}
                </button>
              </div>
              <select
                value={selectedDpId}
                onChange={(e) => setSelectedDpId(e.target.value)}
                className="w-full px-3.5 py-2.5 border-2 border-indigo-300 rounded-2xl bg-indigo-50/40 font-black text-sm text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
              >
                <option value={ALL_DPS_VALUE}>
                  ★ All Distribution Points (All Active Manifests)
                </option>
                {dps.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name} {dp.code ? `(${dp.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-5">
              <label className="block font-black text-slate-700 uppercase tracking-wider text-[10.5px] mb-1.5">
                Stream View
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setStreamFilter('ALL')}
                  className={`py-2 rounded-xl font-black text-xs transition cursor-pointer ${
                    streamFilter === 'ALL'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  All ({draftBlocks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStreamFilter('LPG')}
                  className={`py-2 rounded-xl font-black text-xs transition cursor-pointer ${
                    streamFilter === 'LPG'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  LPG ({lpgInDraftCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStreamFilter('NFI')}
                  className={`py-2 rounded-xl font-black text-xs transition cursor-pointer ${
                    streamFilter === 'NFI'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  NFI ({nfiInDraftCount})
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Dedicated Spacious Row for SportyDatePicker + Auto-Fetch Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5">
              <SportyDatePicker
                label="Report Date (GMT+6)"
                value={reportDate}
                onChange={setReportDate}
                required
              />
            </div>

            <div className="lg:col-span-7 flex flex-wrap sm:flex-nowrap gap-2.5">
              <button
                type="button"
                onClick={handleAutoFetchDailyData}
                disabled={
                  triggeringFetch || activeJobIds.length > 0 || visibleDraftBlocks.length === 0
                }
                className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs sm:text-sm font-black shadow-md disabled:opacity-45 transition cursor-pointer"
              >
                {activeJobIds.length > 0
                  ? 'Fetching LPG → NFI...'
                  : isAllDpsMode
                  ? '⚡ Fetch All DPs (LPG → NFI)'
                  : '⚡ Auto-Fetch Daily Data'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const summary = applyLiveResultsToDraft(
                    liveResults,
                    manifests,
                    manifestItems,
                    reportDate
                  );
                  if (summary.matchedManifests > 0) {
                    setSuccessPopup({
                      kind: 'fetched',
                      title: 'Portal Data Applied Successfully!',
                      subtitle: `Applied cached portal results to ${
                        summary.matchedManifests
                      } manifest(s) for ${formatDisplayDate(reportDate)}.`,
                      reportDate,
                      fetchSummary: summary,
                    });
                  } else {
                    showNotice('ok', 'No cached portal rows found for this date.');
                  }
                }}
                title="Re-calculate quantities from live results already fetched today"
                className="py-3 px-4 rounded-2xl border-2 border-slate-300 bg-white hover:bg-slate-100 text-xs font-black text-slate-800 transition cursor-pointer shrink-0"
              >
                Re-Apply Live
              </button>
            </div>
          </div>

          {/* Row 3: Secondary options + Draft Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-3.5">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">Target PC:</span>
                <select
                  value={targetWorkerId}
                  onChange={(e) => setTargetWorkerId(e.target.value)}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg border border-indigo-300 bg-indigo-50/40 text-slate-900 cursor-pointer"
                >
                  <option value="AUTO">Auto (Any Free PC)</option>
                  {workers.map((w) => (
                    <option key={w.worker_id} value={w.worker_id}>
                      {w.worker_name} ({w.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={includePendingManifests}
                  onChange={(e) => setIncludePendingManifests(e.target.checked)}
                />
                Include Pending Review
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={includeInactiveManifests}
                  onChange={(e) => setIncludeInactiveManifests(e.target.checked)}
                />
                Include Inactive
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input
                  type="checkbox"
                  checked={downloadPdf}
                  onChange={(e) => setDownloadPdf(e.target.checked)}
                />
                Save PDF Copies
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input
                  type="checkbox"
                  checked={showBrowser}
                  onChange={(e) => setShowBrowser(e.target.checked)}
                />
                Show Browser
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {!loadedDist && draftSaveState === 'saving' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                  <Loader2 size={11} className="animate-spin" />
                  Saving Draft...
                </span>
              )}
              {!loadedDist && activeDraftMeta && draftSaveState !== 'saving' && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold border ${
                    activeDraftMeta.source === 'cloud'
                      ? 'bg-sky-50 text-sky-900 border-sky-200'
                      : 'bg-amber-50 text-amber-900 border-amber-300'
                  }`}
                >
                  <Save size={11} />
                  {activeDraftMeta.source === 'cloud' ? 'Shared Draft' : 'Local Backup'}:{' '}
                  {activeDraftMeta.savedAtText}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                Date: {formatDisplayDate(reportDate || todayDhaka)}
              </span>
            </div>
          </div>

          {/* Live Worker Console */}
          {allConsoleLogs.length > 0 && (
            <div className="bg-slate-900 text-slate-100 rounded-xl p-3.5 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="font-bold text-emerald-400">
                  Live Auto-Fetch Console (
                  {activeJobIds.length > 0 ? 'Running LPG → NFI' : 'Completed'}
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
              <div className="max-h-36 overflow-y-auto space-y-0.5">
                {allConsoleLogs.map((l, i) => (
                  <div key={i} className="[overflow-wrap:anywhere]">
                    <span className="text-slate-400">[{l.time}]</span> {l.message}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Saved Shared Draft Recovery Banner */}
        {!loadedDist && activeDraftMeta && (
          <div className="bg-sky-50 border-2 border-sky-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-xs">
            <div className="flex items-start sm:items-center gap-2.5 text-sky-950">
              <span className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Save size={15} />
              </span>
              <div>
                <p className="font-black text-sky-950">
                  Shared Draft Active (
                  {isAllDpsMode
                    ? `${activeDraftMeta.dpIds.length} DP(s)`
                    : selectedDp?.name || 'DP'}{' '}
                  • {formatDisplayDate(reportDate)})
                </p>
                <p className="text-sky-800 font-semibold mt-0.5">
                  Last saved by <strong>{activeDraftMeta.savedByName}</strong> at{' '}
                  <strong>{activeDraftMeta.savedAtText}</strong>. Draft takes priority over GDT
                  auto-fill until submitted or discarded.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => persistDraftNow(true)}
                disabled={draftSaveState === 'saving'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs disabled:opacity-50 cursor-pointer"
              >
                <Save size={12} />
                <span>{draftSaveState === 'saving' ? 'Saving...' : 'Save Now'}</span>
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                disabled={discardingDraft}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 font-extrabold text-xs disabled:opacity-50 cursor-pointer"
              >
                <Trash2 size={12} />
                <span>{discardingDraft ? 'Discarding...' : 'Discard Draft'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Editing Loaded Report Banner OR Same-Day Existing Report Warning Banner */}
        {loadedDist ? (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-950 font-bold">
              <span className="text-base">✏️</span>
              <span>
                Full Manifest Edit Mode — Updating{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-amber-300 font-mono">
                  DIST-{loadedDist.id.split('-')[0].toUpperCase()}
                </code>{' '}
                ({dpNameById(loadedDist.distribution_point_id)} •{' '}
                {formatDisplayDate(loadedDist.distribution_date)}). Any newly added products or
                manifests will be saved into this same transaction.
              </span>
            </div>
            <button
              type="button"
              onClick={handleExitLoadedEditMode}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-900 font-bold hover:bg-amber-100 shrink-0 cursor-pointer"
            >
              Cancel Edit / New Report Mode
            </button>
          </div>
        ) : (
          sameDateReportsForActiveDp.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-900 font-bold">
                <span className="text-base">⚠️</span>
                <span>
                  Notice: <strong>{sameDateReportsForActiveDp.length}</strong> report(s) already
                  submitted for <strong>{formatDisplayDate(reportDate)}</strong>
                  {!isAllDpsMode && selectedDp ? ` at ${selectedDp.name}` : ''}. Click{' '}
                  <strong>Load to Edit / Add Items</strong> to add new products into the same
                  transaction, or confirm double warning for an emergency separate report.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleLoadPreviousReport(sameDateReportsForActiveDp[0])}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 shrink-0 cursor-pointer"
              >
                Load to Edit / Add Items
              </button>
            </div>
          )
        )}

        {/* Main 2-Column Workspace */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm font-bold text-slate-500">
            Loading Distribution Report Generator...
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT (8 cols): Unified LPG + NFI Manifest Draft Blocks */}
            <div className="xl:col-span-8 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <span className="text-xs font-black text-slate-800">
                  Manifests in Draft ({visibleDraftBlocks.length}) —{' '}
                  {isAllDpsMode
                    ? `All DPs (${blocksByDp.length})`
                    : selectedDp?.name || 'Select DP'}{' '}
                  ({streamFilter === 'ALL' ? 'LPG + NFI Combined' : streamFilter})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={manualAddManifestId}
                    onChange={(e) => setManualAddManifestId(e.target.value)}
                    className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-xl bg-white max-w-xs cursor-pointer"
                  >
                    <option value="">+ Add another manifest manually...</option>
                    {manifests
                      .filter((m) => !draftBlocks.some((b) => b.manifest_id === m.id))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          [{detectManifestStream(m)}] {m.title} (
                          {dpNameById(m.distribution_point_id)})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddManualManifestBlock}
                    disabled={!manualAddManifestId}
                    className="text-xs font-bold px-3.5 py-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              {visibleDraftBlocks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
                  <p className="text-sm font-bold text-slate-700">
                    No active manifests found for{' '}
                    {isAllDpsMode ? 'any Distribution Point' : selectedDp?.name || 'this DP'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Assign manifests to DPs in{' '}
                    <Link
                      href="/automation/dp-manifests"
                      className="text-indigo-600 font-bold underline"
                    >
                      Master Manifests
                    </Link>
                    , or add a manifest manually from the dropdown above.
                  </p>
                </div>
              ) : (
                blocksByDp.map((dpGroup) => (
                  <div key={dpGroup.dpId} className="space-y-3">
                    {isAllDpsMode && (
                      <div className="bg-slate-900 text-white rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold">{dpGroup.dpName}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-100 border border-indigo-400/40">
                            {dpGroup.lpgCount} LPG
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/30 text-emerald-100 border border-emerald-400/40">
                            {dpGroup.nfiCount} NFI
                          </span>
                        </div>
                      </div>
                    )}

                    {dpGroup.blocks.map((block) => {
                      const isLpg = block.stream_type === 'LPG';
                      const hhBadge = getHhModeBadgeMeta(block.hh_calc_mode);
                      const hasActiveLine = block.products.some(
                        (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
                      );
                      const parsedHh = parseInt(block.total_hh.trim(), 10);
                      const isMissingRequiredHh =
                        hasActiveLine && (!Number.isFinite(parsedHh) || parsedHh <= 0);

                      return (
                        <div
                          id={`manifest-block-${block.manifest_id}`}
                          key={block.manifest_id}
                          className={`bg-white rounded-2xl border overflow-hidden shadow-sm border-l-4 ${
                            isLpg ? 'border-l-indigo-600' : 'border-l-emerald-600'
                          } ${
                            isMissingRequiredHh
                              ? 'border-rose-400 ring-2 ring-rose-100'
                              : block.restored_from_draft
                              ? 'border-sky-300'
                              : block.fetch_status === 'matched'
                              ? 'border-emerald-300'
                              : 'border-slate-200'
                          }`}
                        >
                          <div
                            className={`p-3.5 border-b flex flex-wrap items-start justify-between gap-3 ${
                              isMissingRequiredHh
                                ? 'bg-rose-50/50 border-rose-200'
                                : block.restored_from_draft
                                ? 'bg-sky-50/40 border-sky-200'
                                : block.fetch_status === 'matched'
                                ? 'bg-emerald-50/40 border-emerald-200'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full text-white ${
                                    isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                  }`}
                                >
                                  {block.stream_type}
                                </span>
                                <span
                                  className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                                    block.entry_mode === 'auto'
                                      ? 'bg-slate-800 text-white'
                                      : block.entry_mode === 'hybrid'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-600 text-white'
                                  }`}
                                >
                                  {block.entry_mode}
                                </span>
                                {block.manifest_type && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                    {block.manifest_type}
                                  </span>
                                )}
                                <span
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${hhBadge.cls}`}
                                >
                                  {hhBadge.label}
                                </span>
                                {block.restored_from_draft && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-800">
                                    💾 From Draft
                                  </span>
                                )}
                                {block.fetch_status === 'matched' && !block.restored_from_draft && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                    ✓ Auto-Matched ({formatDhakaTime(block.last_fetched_at)})
                                  </span>
                                )}
                                {block.fetch_status === 'no_rows' && !block.restored_from_draft && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                                    0 rows on portal for {reportDate}
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">
                                {block.title}
                              </h3>
                              {block.source_daily_report_name && (
                                <p className="text-[11px] text-slate-500">
                                  Source Report: <strong>{block.source_daily_report_name}</strong>
                                  {block.raw_preview && (
                                    <span className="ml-2 text-indigo-700 font-mono">
                                      [{block.raw_preview}]
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>

                            {/* Dynamic & Mandatory Manifest Total HH Input */}
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <div
                                className={`flex items-center gap-2 rounded-xl px-3 py-1.5 border-2 transition ${
                                  isMissingRequiredHh
                                    ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-200'
                                    : block.hh_calc_mode === 'manual_required' && !block.total_hh
                                    ? 'bg-amber-50 border-amber-400'
                                    : block.total_hh_manually_edited
                                    ? 'bg-indigo-50 border-indigo-400'
                                    : 'bg-white border-slate-300'
                                }`}
                                title="Manifest-level Total HH (required whenever distributed quantity > 0)"
                              >
                                <label
                                  className={`text-xs font-black ${
                                    isMissingRequiredHh ? 'text-rose-700' : 'text-slate-700'
                                  }`}
                                >
                                  Total HH{hasActiveLine ? ' *' : ''}:
                                </label>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  value={block.total_hh}
                                  placeholder={
                                    hasActiveLine
                                      ? 'Required'
                                      : block.hh_calc_mode === 'manual_required'
                                      ? 'Manual'
                                      : 'Auto'
                                  }
                                  onWheel={(e) => e.currentTarget.blur()}
                                  onKeyDown={preventArrowKeyStep}
                                  onChange={(e) =>
                                    updateBlockTotalHh(block.manifest_id, e.target.value)
                                  }
                                  className={`w-20 text-right font-black text-sm focus:outline-none bg-transparent ${NO_SPINNER_CLS} ${
                                    isMissingRequiredHh
                                      ? 'text-rose-700 placeholder:text-rose-400'
                                      : 'text-indigo-700 placeholder:text-slate-300 placeholder:font-semibold'
                                  }`}
                                />
                                {block.hh_calc_mode !== 'manual_required' &&
                                  block.total_hh_manually_edited && (
                                    <button
                                      type="button"
                                      onClick={() => resetBlockTotalHhToAuto(block.manifest_id)}
                                      className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-0.5 cursor-pointer"
                                      title="Restore automatic HH calculation"
                                    >
                                      <RotateCcw size={10} />
                                      <span>Auto</span>
                                    </button>
                                  )}
                              </div>

                              {isMissingRequiredHh && (
                                <span className="text-[10px] font-black text-rose-600">
                                  ⚠ Enter Manifest Total HH before submit
                                </span>
                              )}
                              {!isMissingRequiredHh && block.total_hh_manually_edited && (
                                <span className="text-[10px] font-bold text-indigo-700">
                                  Manual override active
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-3.5 space-y-2">
                            {block.products.length === 0 ? (
                              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  No warehouse products mapped to this manifest yet. Add one
                                  manually below or configure default products in Master Manifests.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addManualProductLine(block.manifest_id)}
                                  className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white cursor-pointer"
                                >
                                  + Add Product Line
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs text-left border-collapse">
                                    <thead>
                                      <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                        <th className="py-1.5 pr-2">Warehouse Product</th>
                                        <th className="py-1.5 px-2 text-right w-28">
                                          Avail. Stock
                                        </th>
                                        <th className="py-1.5 px-2 text-right w-32">
                                          Distributed Qty
                                        </th>
                                        <th className="py-1.5 pl-2 text-right w-32">Item HH</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {block.products.map((pl) => {
                                        const { whId, available, isOpenStock } =
                                          getAvailableStockFor(
                                            block.distribution_point_id,
                                            block.stream_type,
                                            pl.product_id
                                          );
                                        const isOver =
                                          !isOpenStock && Boolean(whId) && pl.quantity > available;

                                        return (
                                          <tr key={pl.key} className="hover:bg-slate-50/70">
                                            <td className="py-2 pr-2 min-w-[220px]">
                                              <select
                                                value={pl.product_id}
                                                onChange={(e) =>
                                                  updateProductLine(block.manifest_id, pl.key, {
                                                    product_id: e.target.value,
                                                  })
                                                }
                                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold cursor-pointer"
                                              >
                                                <option value="">-- Select Product --</option>
                                                {products.map((p) => (
                                                  <option key={p.id} value={p.id}>
                                                    {p.name} {p.code ? `[${p.code}]` : ''}
                                                  </option>
                                                ))}
                                              </select>
                                            </td>
                                            <td className="py-2 px-2 text-right font-mono">
                                              {isOpenStock ? (
                                                <span className="font-bold text-amber-600">∞</span>
                                              ) : whId && pl.product_id ? (
                                                <span
                                                  className={`font-bold ${
                                                    isOver ? 'text-rose-600' : 'text-slate-700'
                                                  }`}
                                                >
                                                  {available}
                                                </span>
                                              ) : (
                                                <span className="text-slate-400">-</span>
                                              )}
                                            </td>
                                            <td className="py-2 px-2 text-right">
                                              <input
                                                type="number"
                                                inputMode="numeric"
                                                min={0}
                                                value={pl.quantity === 0 ? '' : pl.quantity}
                                                placeholder="0"
                                                onWheel={(e) => e.currentTarget.blur()}
                                                onKeyDown={preventArrowKeyStep}
                                                onChange={(e) =>
                                                  handleProductQtyChange(
                                                    block.manifest_id,
                                                    pl,
                                                    e.target.value
                                                  )
                                                }
                                                className={`w-28 px-2.5 py-1.5 text-right font-bold rounded-lg border ${NO_SPINNER_CLS} ${
                                                  isOver
                                                    ? 'border-rose-400 bg-rose-50 text-rose-800'
                                                    : 'border-slate-300 bg-white text-slate-900'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 pl-2 text-right">
                                              <input
                                                type="number"
                                                inputMode="numeric"
                                                min={0}
                                                value={pl.item_hh === 0 ? '' : pl.item_hh}
                                                placeholder="0"
                                                onWheel={(e) => e.currentTarget.blur()}
                                                onKeyDown={preventArrowKeyStep}
                                                onChange={(e) =>
                                                  handleProductHhChange(
                                                    block.manifest_id,
                                                    pl,
                                                    e.target.value
                                                  )
                                                }
                                                title="Individual product HH (saved to existing total_hh column for Daily Report)"
                                                className={`w-28 px-2.5 py-1.5 text-right font-bold rounded-lg border ${NO_SPINNER_CLS} ${
                                                  pl.hh_manually_edited
                                                    ? 'border-indigo-400 bg-indigo-50/70 text-indigo-900'
                                                    : 'border-slate-300 bg-white text-indigo-700'
                                                }`}
                                              />
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>

                                <div className="pt-1 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => addManualProductLine(block.manifest_id)}
                                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                                  >
                                    + Add Manual Product Row
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}

              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Distribution Remarks / Daily Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => {
                    setRemarks(e.target.value);
                    if (!loadedDist) setIsUserDirty(true);
                  }}
                  placeholder="Add any field remarks, litigation notes, or manual adjustment explanations..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* RIGHT (4 cols): Stock Check & Final Summary + Save Draft + Load Previous Report */}
            <div className="xl:col-span-4 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-4 bg-slate-900 text-white space-y-1">
                  <h2 className="text-sm font-black">Stock Check &amp; Final Report Summary</h2>
                  <p className="text-[11px] text-slate-300">
                    {isAllDpsMode ? 'All Distribution Points' : selectedDp?.name || 'DP'} •{' '}
                    {streamFilter === 'ALL' ? 'LPG & NFI Combined' : streamFilter} •{' '}
                    {formatDisplayDate(reportDate)}
                  </p>
                </div>

                <div className="p-4 space-y-4">
                  {missingHhBlocks.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
                      <p className="font-extrabold">
                        ⚠ Manifest Total HH Missing ({missingHhBlocks.length})
                      </p>
                      <p className="text-[11px]">
                        Enter <strong>Total HH</strong> for:{' '}
                        {missingHhBlocks.map((m) => m.title).join(', ')}
                      </p>
                    </div>
                  )}

                  {stockShortages.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
                      <p className="font-extrabold">
                        ⚠ Stock Mismatch Warning ({stockShortages.length} product(s))
                      </p>
                      <p className="text-[11px]">
                        Distributed quantity exceeds available warehouse inventory for highlighted
                        items below. Review before submitting!
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <h3 className="text-xs font-bold text-slate-700">
                      Product Totals vs Warehouse Stock
                    </h3>
                    {productSummaryList.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">
                        No non-zero product quantities in draft yet.
                      </p>
                    ) : (
                      <div className="border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-[11px] text-left border-collapse">
                          <thead className="bg-slate-100 text-slate-600">
                            <tr>
                              <th className="px-2.5 py-2">Product</th>
                              <th className="px-2 py-2 text-right">Qty</th>
                              <th className="px-2 py-2 text-right">HH</th>
                              <th className="px-2 py-2 text-right">Stock</th>
                              <th className="px-2.5 py-2 text-right">Rem.</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {productSummaryList.map((ps) => (
                              <tr
                                key={ps.key}
                                className={ps.is_shortage ? 'bg-rose-50 text-rose-900' : ''}
                              >
                                <td className="px-2.5 py-2 font-semibold break-words">
                                  <span
                                    className={`inline-block text-[9px] font-extrabold px-1.5 py-0.2 rounded mr-1 text-white ${
                                      ps.stream === 'LPG' ? 'bg-indigo-600' : 'bg-emerald-600'
                                    }`}
                                  >
                                    {ps.stream}
                                  </span>
                                  {ps.product_name}
                                  {isAllDpsMode && (
                                    <span className="block text-[9px] text-slate-400 font-normal">
                                      {ps.dp_name}
                                    </span>
                                  )}
                                </td>
                                <td className="px-2 py-2 text-right font-black text-slate-900">
                                  {ps.draft_qty}
                                </td>
                                <td className="px-2 py-2 text-right font-bold text-indigo-700">
                                  {ps.draft_hh}
                                </td>
                                <td className="px-2 py-2 text-right font-mono">
                                  {ps.is_open_stock
                                    ? '∞'
                                    : ps.warehouse_id
                                    ? ps.effective_available
                                    : '-'}
                                </td>
                                <td
                                  className={`px-2.5 py-2 text-right font-mono font-bold ${
                                    ps.is_shortage ? 'text-rose-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {ps.is_open_stock
                                    ? '∞'
                                    : ps.warehouse_id
                                    ? ps.remaining_after
                                    : '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleInitiateSubmit}
                      disabled={saveGroups.length === 0 || checkingDuplicate || savingReport}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 disabled:opacity-40 shadow-sm cursor-pointer"
                    >
                      {checkingDuplicate
                        ? 'Checking Same-Day Reports...'
                        : loadedDist
                        ? `Review & Update DIST-${loadedDist.id.split('-')[0].toUpperCase()}`
                        : saveGroups.length > 1
                        ? `Review & Submit ${saveGroups.length} DP Reports (${totalLinesToSave} Lines)`
                        : `Review & Submit Combined Report (${totalLinesToSave} Lines)`}
                    </button>

                    {!loadedDist ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => persistDraftNow(true)}
                          disabled={
                            draftSaveState === 'saving' ||
                            (saveGroups.length === 0 && !remarks.trim())
                          }
                          className="py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-900 text-xs font-extrabold disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {draftSaveState === 'saving' ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Save size={13} />
                          )}
                          <span>{draftSaveState === 'saving' ? 'Saving...' : 'Save Draft'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyWhatsAppSummary}
                          disabled={saveGroups.length === 0}
                          className="py-2 px-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          WhatsApp EOD
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCopyWhatsAppSummary}
                        disabled={saveGroups.length === 0}
                        className="w-full py-2 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      >
                        Copy WhatsApp EOD Summary
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* STATIC Load Previous Report Card */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Load Previous Report ({formatDisplayDate(reportDate)}) •{' '}
                    {reportsOnSelectedDate.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchData(reportDate, activeJobIds, historyLimit)}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline shrink-0 cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>

                {reportsOnSelectedDate.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">
                    No distribution reports submitted yet for {formatDisplayDate(reportDate)}.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {reportsOnSelectedDate.map((dist) => {
                      const dItems = dist.distribution_items || [];
                      const sumQty = dItems.reduce((a, b) => a + (Number(b.quantity) || 0), 0);
                      const streamLbl = (dist.distribution_type || '').trim().toUpperCase();
                      const isLoaded = loadedDist?.id === dist.id;
                      const dpLabel =
                        dist.distribution_points?.name || dpNameById(dist.distribution_point_id);

                      return (
                        <div
                          key={dist.id}
                          className={`p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                            isLoaded ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {streamLbl && (
                                <span
                                  className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${getStreamBadgeClass(
                                    streamLbl
                                  )}`}
                                >
                                  {streamLbl}
                                </span>
                              )}
                              <span className="font-bold text-slate-900 truncate">{dpLabel}</span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              <span className="font-mono font-bold text-indigo-600">
                                DIST-{dist.id.split('-')[0].toUpperCase()}
                              </span>{' '}
                              • {dItems.length} line(s) • Qty: <strong>{sumQty}</strong>
                            </p>
                            <p className="text-[10px] text-slate-400">
                              By {getDisplayUserName(dist.created_by_name, dist.created_by_email)} •{' '}
                              {dist.submitted_at_gmt6 || formatStoredWallTime(dist.created_at)}
                            </p>
                          </div>

                          <div className="shrink-0">
                            {isLoaded ? (
                              <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-lg bg-amber-200 text-amber-950">
                                Loaded
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleLoadPreviousReport(dist)}
                                className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                              >
                                Load
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <DistributionHistorySection
          historyItems={historyDistributions}
          totalDbCount={totalHistoryCount}
          distributionPoints={dps}
          inventoryRows={inventoryRows}
          isLoading={loading}
          isLoadingMore={isLoadingMoreHistory}
          onLoadMore={handleLoadMoreHistory}
          onRefresh={() => fetchData(reportDate, activeJobIds, historyLimit)}
          onLoadForFullEdit={handleLoadPreviousReport}
          onEditSave={handleHistoryEditSave}
          onDeleteConfirm={handleHistoryDeleteConfirm}
        />
      </div>

      <ReportSubmitModals
        reportDate={reportDate}
        submitterName={authUserName}
        remarks={remarks}
        saveGroups={saveGroups}
        stockShortages={stockShortages}
        duplicateExistingReports={duplicateExistingReports}
        duplicateWarningOpen={duplicateWarningOpen}
        reviewModalOpen={reviewModalOpen}
        isAdditionalConfirmed={isAdditionalConfirmed}
        isSubmitting={savingReport}
        submitStatusText={submitStatusText}
        submitErrorText={submitErrorText}
        successPopup={successPopup}
        onCloseDuplicateWarning={() => setDuplicateWarningOpen(false)}
        onProceedFromDuplicateWarning={handleProceedFromDuplicateWarning}
        onLoadExistingFromDuplicate={handleLoadPreviousReport}
        onCloseReviewModal={() => {
          setReviewModalOpen(false);
          setSubmitStatusText('');
          setSubmitErrorText('');
          activeRequestIdRef.current = null;
        }}
        onConfirmSubmit={handleConfirmSubmitReport}
        onCloseSuccessPopup={() => setSuccessPopup(null)}
      />
    </div>
  );
}