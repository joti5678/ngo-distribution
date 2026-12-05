'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import InteractiveDateCalendar, { getTodayGmt6 } from '../components/InteractiveDateCalendar';
import DistributionHistorySection, {
  HistoryDistributionRecord,
  formatDisplayDate,
  formatStoredWallTime,
  getDisplayUserName,
  getStreamBadgeClass,
} from '../../automation/dp-daily-report/components/DistributionHistorySection';
import ReportSubmitModals, {
  ActionSuccessInfo,
  PendingSaveGroup,
  StockShortageItem,
} from '../../automation/dp-daily-report/components/ReportSubmitModals';

const supabaseClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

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
  status?: string | null;
  review_status: string | null;
  report_category: 'manual_only' | 'single_product' | 'kit_multiplier' | 'column_mapped';
  source_daily_report_name: string | null;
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
  valid_from: string | null;
  valid_to: string | null;
  effective_active: boolean;
  total_hh: string;
  prefilled_from_portal: boolean;
  last_synced_at: string | null;
  products: DraftProductLine[];
}

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

function generateClientRequestId(prefix = 'dist'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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
  const statusLow = String(m.status || '').trim().toLowerCase();
  if (statusLow === 'hold') return false;
  if (m.valid_from && m.valid_to) {
    const vf = String(m.valid_from).split('T')[0];
    const vt = String(m.valid_to).split('T')[0];
    return targetDate >= vf && targetDate <= vt;
  }
  if (m.valid_to) return targetDate <= String(m.valid_to).split('T')[0];
  if (m.valid_from) return targetDate >= String(m.valid_from).split('T')[0];
  if (statusLow === 'inactive') return false;
  return Boolean(m.is_active ?? statusLow === 'active');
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
  hasData: boolean;
} {
  const headers = Array.isArray(liveRes.headers) ? liveRes.headers : [];
  const rows = Array.isArray(liveRes.rows) ? liveRes.rows : [];

  if (headers.length === 0 || rows.length === 0) {
    return { productQuantities: {}, hasData: false };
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
    return low === 'total' || low === 'grand total' || low === 'total hh' || low === 'beneficiaries';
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

      productQuantities[rule.product_id] = {
        qty: colIdx >= 0 ? Math.round(colValues[colIdx] || 0) : 0,
      };
    }
    return { productQuantities, hasData: true };
  }

  for (const rule of rules) {
    const mult = Number(rule.qty_per_hh) > 0 ? Number(rule.qty_per_hh) : 1;
    productQuantities[rule.product_id] = { qty: Math.round(extractedTotalCount * mult) };
  }

  return { productQuantities, hasData: true };
}

function parseAssignedDpIds(rawIds: any): string[] {
  let dpIds: string[] = [];
  if (typeof rawIds === 'string') {
    try {
      const parsed = JSON.parse(rawIds);
      if (Array.isArray(parsed)) dpIds = parsed;
      else if (parsed) dpIds = [String(parsed)];
    } catch {
      dpIds = rawIds.includes(',') ? rawIds.split(',') : [rawIds];
    }
  } else if (Array.isArray(rawIds)) {
    dpIds = rawIds;
  } else if (rawIds && typeof rawIds === 'object') {
    dpIds = Object.values(rawIds);
  }
  return Array.from(new Set(dpIds.map((id) => String(id).trim()).filter(Boolean)));
}

export default function UserDailyDistributionReportPage() {
  // User Identity & Assigned DP Scope
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authUserName, setAuthUserName] = useState<string>('Unknown User');
  const [authUserEmail, setAuthUserEmail] = useState<string>('');
  const [scopeReady, setScopeReady] = useState<boolean>(false);
  const [dpScopeParam, setDpScopeParam] = useState<string>('NONE-NO-ACCESS');
  const [noDpAssigned, setNoDpAssigned] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [sites, setSites] = useState<PortalItem[]>([]);
  const [dps, setDps] = useState<DpItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [manifests, setManifests] = useState<MasterManifest[]>([]);
  const [manifestItems, setManifestItems] = useState<ManifestItemRule[]>([]);
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([]);
  const [historyDistributions, setHistoryDistributions] = useState<HistoryDistributionRecord[]>([]);
  const [totalHistoryCount, setTotalHistoryCount] = useState<number>(0);
  const [historyLimit, setHistoryLimit] = useState<number>(25);
  const [isLoadingMoreHistory, setIsLoadingMoreHistory] = useState<boolean>(false);
  const [liveResults, setLiveResults] = useState<LiveResultRow[]>([]);

  // Workspace Selection (GMT+6 date always)
  const [reportDate, setReportDate] = useState<string>('');
  const [selectedDpId, setSelectedDpId] = useState<string>('');
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [remarks, setRemarks] = useState<string>('');

  // Loaded Previous Report Editing Mode
  const [loadedDist, setLoadedDist] = useState<HistoryDistributionRecord | null>(null);

  // Unified Draft State
  const [draftBlocks, setDraftBlocks] = useState<DraftManifestBlock[]>([]);
  const [draftInitializedKey, setDraftInitializedKey] = useState<string>('');
  const [manualAddManifestId, setManualAddManifestId] = useState<string>('');

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Duplicate Warning, Review Modal, Idempotent Retry & Green Tick Success Popup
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

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  };

  // Resolve GMT+6 date + User identity + Assigned DP scope
  useEffect(() => {
    setReportDate((prev) => prev || getTodayGmt6());

    const initUserScope = async () => {
      try {
        const {
          data: { user },
        } = await supabaseClient.auth.getUser();
        const sessionStr =
          typeof window !== 'undefined' ? localStorage.getItem('user_session') : null;
        const sessionUser = sessionStr ? JSON.parse(sessionStr) : null;

        let profile: any = null;
        if (user) {
          setAuthUserId(user.id);
          setAuthUserEmail(user.email || '');
          const { data } = await supabaseClient
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();
          profile = data;
        } else if (sessionUser?.email) {
          setAuthUserEmail(sessionUser.email);
        }

        const resolvedName =
          profile?.full_name ||
          profile?.name ||
          sessionUser?.full_name ||
          sessionUser?.name ||
          user?.user_metadata?.full_name ||
          user?.user_metadata?.name ||
          (user?.email ? user.email.split('@')[0] : sessionUser?.email?.split('@')[0]) ||
          'Unknown User';
        setAuthUserName(String(resolvedName).trim());

        const roleStr = String(profile?.role || sessionUser?.role || '').toUpperCase();
        const isSuperAdmin =
          roleStr === 'SUPER ADMIN' || roleStr === 'ADMIN' || roleStr.includes('WEB ADMIN');

        if (isSuperAdmin) {
          setDpScopeParam('');
          setNoDpAssigned(false);
        } else {
          const cleanDpIds = parseAssignedDpIds(
            profile?.assigned_dp_ids ?? sessionUser?.assigned_dp_ids ?? []
          );
          if (cleanDpIds.length > 0) {
            setDpScopeParam(cleanDpIds.join(','));
            setNoDpAssigned(false);
          } else {
            setDpScopeParam('NONE-NO-ACCESS');
            setNoDpAssigned(true);
          }
        }
      } catch (err) {
        console.error('Error resolving assigned DP scope:', err);
        setDpScopeParam('NONE-NO-ACCESS');
        setNoDpAssigned(true);
      } finally {
        setScopeReady(true);
      }
    };

    initUserScope();
  }, []);

  const fetchData = async (dateOverride?: string, histLimitOverride?: number) => {
    const targetDate = dateOverride || reportDate;
    if (!targetDate || !scopeReady) return;

    try {
      const targetHistLimit = histLimitOverride !== undefined ? histLimitOverride : historyLimit;
      const params = new URLSearchParams({
        date: targetDate,
        historyLimit: String(targetHistLimit),
      });
      if (dpScopeParam) {
        params.set('dpIds', dpScopeParam);
      }

      const res = await fetch(`/api/dp/daily-report?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load daily report data');

      const allowedDps: DpItem[] = data.distribution_points || [];
      setSites(data.sites || []);
      setDps(allowedDps);
      setProducts(data.products || []);
      setManifests(data.manifests || []);
      setManifestItems(data.manifest_items || []);
      setInventoryRows(data.inventory || []);
      setHistoryDistributions(data.history_distributions || []);
      setTotalHistoryCount(data.total_history_count || 0);
      setLiveResults(data.live_results || []);

      if (allowedDps.length === 0) {
        setSelectedDpId('');
      } else if (!selectedDpId || !allowedDps.some((d) => d.id === selectedDpId)) {
        setSelectedDpId(allowedDps[0].id);
      }
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!scopeReady || !reportDate) return;
    fetchData(reportDate, historyLimit);
  }, [scopeReady, dpScopeParam, reportDate]);

  const callApi = async (action: string, payload?: any) => {
    const res = await fetch('/api/dp/daily-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  // Safe Idempotent Auto-Retry helper (2s -> 4s -> 8s)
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

        if (res.ok) return data;

        const isRetryableStatus = res.status >= 500 || res.status === 408 || res.status === 429;
        const err: any = new Error(data.error || `Server error (${res.status})`);
        if (!isRetryableStatus) err.noRetry = true;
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
  const selectedDp = dps.find((d) => d.id === selectedDpId) || null;
  const siteById = (id: string | null) => sites.find((s) => s.id === id) || null;
  const dpById = (id: string | null) => dps.find((d) => d.id === id) || null;
  const productById = (id: string) => products.find((p) => p.id === id) || null;
  const dpNameById = (id: string | null) => dpById(id)?.name || 'Distribution Point';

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

  const computeContextKey = (dpId: string, dt: string, sf: 'ALL' | 'LPG' | 'NFI') =>
    `${dpId}|${dt}|${sf}`;

  // Build fresh draft blocks (silently pre-fills quantities if Admin already fetched portal data)
  const buildFreshDraftBlocks = () => {
    if (!selectedDpId || !reportDate) {
      setDraftBlocks([]);
      return;
    }

    const eligibleManifests = manifests.filter((m) => {
      if (m.distribution_point_id !== selectedDpId) return false;
      const stream = detectManifestStream(m);
      if (streamFilter !== 'ALL' && stream !== streamFilter) return false;
      if (!computeManifestActiveOnDate(m, reportDate)) return false;
      return true;
    });

    eligibleManifests.sort((a, b) => {
      const seqA = Number(a.sort_order) || 0;
      const seqB = Number(b.sort_order) || 0;
      if (seqA !== seqB) {
        if (seqA <= 0) return 1;
        if (seqB <= 0) return -1;
        return seqA - seqB;
      }
      const sA = detectManifestStream(a) === 'LPG' ? 0 : 1;
      const sB = detectManifestStream(b) === 'LPG' ? 0 : 1;
      return sA - sB;
    });

    const blocks: DraftManifestBlock[] = eligibleManifests.map((m) => {
      const stream = detectManifestStream(m);
      const rules = manifestItems
        .filter((it) => it.manifest_id === m.id)
        .sort((a, b) => (Number(a.sort_order) || 999) - (Number(b.sort_order) || 999));

      const matchedLive = findLatestLiveResult(
        liveResults,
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

        return {
          manifest_id: m.id,
          distribution_point_id: selectedDpId,
          stream_type: stream,
          title: m.title,
          portal_site_id: m.portal_site_id,
          portal_manifest_name: m.portal_manifest_name,
          manifest_type: m.manifest_type,
          report_category: m.report_category,
          source_daily_report_name: m.source_daily_report_name,
          valid_from: m.valid_from,
          valid_to: m.valid_to,
          effective_active: true,
          total_hh: '',
          prefilled_from_portal: parsed.hasData,
          last_synced_at: matchedLive.updated_at || matchedLive.created_at,
          products: prodLines,
        };
      }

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
        distribution_point_id: selectedDpId,
        stream_type: stream,
        title: m.title,
        portal_site_id: m.portal_site_id,
        portal_manifest_name: m.portal_manifest_name,
        manifest_type: m.manifest_type,
        report_category: m.report_category,
        source_daily_report_name: m.source_daily_report_name,
        valid_from: m.valid_from,
        valid_to: m.valid_to,
        effective_active: true,
        total_hh: '',
        prefilled_from_portal: false,
        last_synced_at: null,
        products: prodLines,
      };
    });

    setDraftBlocks(blocks);
  };

  // Load a saved previous report for Full Manifest Edit
  const handleLoadPreviousReport = (dist: HistoryDistributionRecord) => {
    const dpId = dist.distribution_points?.id || dist.distribution_point_id;
    const distDateStr = String(dist.distribution_date || '').split('T')[0];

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
      return computeManifestActiveOnDate(m, distDateStr);
    });

    dpManifests.sort((a, b) => {
      const seqA = Number(a.sort_order) || 0;
      const seqB = Number(b.sort_order) || 0;
      if (seqA !== seqB) {
        if (seqA <= 0) return 1;
        if (seqB <= 0) return -1;
        return seqA - seqB;
      }
      const sA = detectManifestStream(a) === 'LPG' ? 0 : 1;
      const sB = detectManifestStream(b) === 'LPG' ? 0 : 1;
      return sA - sB;
    });

    const loadedBlocks: DraftManifestBlock[] = [];
    const handledManifestIds = new Set<string>();

    for (const masterM of dpManifests) {
      handledManifestIds.add(masterM.id);
      const stream = detectManifestStream(masterM);
      const rules = manifestItems
        .filter((r) => r.manifest_id === masterM.id)
        .sort((a, b) => (Number(a.sort_order) || 999) - (Number(b.sort_order) || 999));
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
        valid_from: masterM.valid_from,
        valid_to: masterM.valid_to,
        effective_active: computeManifestActiveOnDate(masterM, distDateStr),
        total_hh: savedManifestHhRow ? String(savedManifestHhRow.manifest_total_hh) : '',
        prefilled_from_portal: false,
        last_synced_at: null,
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
        valid_from: null,
        valid_to: null,
        effective_active: true,
        total_hh: savedManifestHhRow ? String(savedManifestHhRow.manifest_total_hh) : '',
        prefilled_from_portal: false,
        last_synced_at: null,
        products: items.map((si, idx) => {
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
        }),
      });
    }

    const nextKey = computeContextKey(dpId, distDateStr, 'ALL');
    activeRequestIdRef.current = null;
    setSubmitStatusText('');
    setSubmitErrorText('');
    setDuplicateWarningOpen(false);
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
      )}). Add or adjust items and submit to update this transaction.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitLoadedEditMode = () => {
    activeRequestIdRef.current = null;
    setSubmitStatusText('');
    setSubmitErrorText('');
    setLoadedDist(null);
    setRemarks('');
    setDraftInitializedKey('');
    showNotice('ok', 'Switched back to New Report Draft mode.');
  };

  const currentContextKey = computeContextKey(selectedDpId, reportDate, streamFilter);

  useEffect(() => {
    if (!loading && selectedDpId && reportDate && currentContextKey !== draftInitializedKey) {
      setLoadedDist(null);
      setRemarks('');
      buildFreshDraftBlocks();
      setDraftInitializedKey(currentContextKey);
    }
  }, [loading, currentContextKey, manifests, liveResults]);

  // Input Handlers
  const updateBlockTotalHh = (manifestId: string, rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    setDraftBlocks((prev) =>
      prev.map((b) => (b.manifest_id === manifestId ? { ...b, total_hh: cleaned } : b))
    );
  };

  const updateProductLine = (
    manifestId: string,
    lineKey: string,
    patch: Partial<DraftProductLine>
  ) => {
    setDraftBlocks((prev) =>
      prev.map((b) => {
        if (b.manifest_id !== manifestId) return b;
        return {
          ...b,
          products: b.products.map((pl) => (pl.key === lineKey ? { ...pl, ...patch } : pl)),
        };
      })
    );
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
  };

  const handleAddManualManifestBlock = () => {
    if (!manualAddManifestId || !selectedDpId) return;
    if (draftBlocks.some((b) => b.manifest_id === manualAddManifestId)) {
      showNotice('err', 'This manifest is already in your current draft.');
      return;
    }
    const m = manifests.find((x) => x.id === manualAddManifestId);
    if (!m) return;
    const rules = manifestItems
      .filter((it) => it.manifest_id === m.id)
      .sort((a, b) => (Number(a.sort_order) || 999) - (Number(b.sort_order) || 999));

    setDraftBlocks((prev) => [
      ...prev,
      {
        manifest_id: m.id,
        distribution_point_id: m.distribution_point_id || selectedDpId,
        stream_type: detectManifestStream(m),
        title: m.title,
        portal_site_id: m.portal_site_id,
        portal_manifest_name: m.portal_manifest_name,
        manifest_type: m.manifest_type,
        report_category: m.report_category,
        source_daily_report_name: m.source_daily_report_name,
        valid_from: m.valid_from,
        valid_to: m.valid_to,
        effective_active: computeManifestActiveOnDate(m, reportDate),
        total_hh: '',
        prefilled_from_portal: false,
        last_synced_at: null,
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

  // Product Totals vs Warehouse Stock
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

  // Combined 1 Transaction per DP (LPG + NFI together)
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

  // Same-date reports for this assigned DP
  const reportsOnSelectedDate = historyDistributions.filter(
    (h) => String(h.distribution_date || '').split('T')[0] === reportDate
  );
  const sameDateReportsForSelectedDp = reportsOnSelectedDate.filter((h) => {
    const dpId = h.distribution_points?.id || h.distribution_point_id;
    return dpId === selectedDpId;
  });

  const prefilledCount = draftBlocks.filter((b) => b.prefilled_from_portal).length;

  // Step 1 on Submit: Duplicate Check -> Duplicate Warning OR Review Popup
  const handleInitiateSubmit = async () => {
    if (saveGroups.length === 0 || !reportDate) {
      showNotice('err', 'Enter at least one product quantity or HH before submitting.');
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

  // Step 2: Confirm & Submit via Atomic RPC + Auto-Retry + Big Green Tick Popup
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

      activeRequestIdRef.current = null;
      setSubmitStatusText('');
      setSubmitErrorText('');
      setReviewModalOpen(false);
      setDuplicateWarningOpen(false);
      setDuplicateExistingReports([]);
      setIsAdditionalConfirmed(false);
      setLoadedDist(null);
      setRemarks('');

      await fetchData(reportDate, historyLimit);
      setDraftInitializedKey('');

      const savedTxns = Array.isArray(res.saved_transactions) ? res.saved_transactions : [];
      setSuccessPopup({
        kind: wasUpdatingLoaded ? 'updated' : 'submitted',
        title: wasUpdatingLoaded
          ? 'Report Updated Successfully!'
          : 'Report Submitted Successfully!',
        subtitle:
          res.message ||
          'All items, warehouse stocks, and inventory ledger records have been saved atomically.',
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

  // History Handlers
  const handleLoadMoreHistory = async () => {
    setIsLoadingMoreHistory(true);
    const nextLimit = historyLimit + 25;
    setHistoryLimit(nextLimit);
    await fetchData(reportDate, nextLimit);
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
      await fetchData(reportDate, historyLimit);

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
      await fetchData(reportDate, historyLimit);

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
    const lines: string[] = [
      `*Daily Distribution Report (${streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter})*`,
      `DP: ${selectedDp?.name || 'Distribution Point'}`,
      `Date: ${formatDisplayDate(reportDate)} (GMT+6)`,
      '',
    ];

    for (const b of draftBlocks) {
      const nonZero = b.products.filter((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0));
      if (nonZero.length === 0) continue;
      const optHh = b.total_hh.trim() ? ` | Manifest HH: ${b.total_hh.trim()}` : '';
      lines.push(`• [${b.stream_type}] *${b.title}*${optHh}`);
      for (const p of nonZero) {
        const prod = productById(p.product_id);
        const hhLabel = p.item_hh !== p.quantity ? ` (${p.item_hh} HH)` : '';
        lines.push(`   - ${prod?.name || 'Item'}: ${p.quantity}${hhLabel}`);
      }
    }

    if (remarks.trim()) {
      lines.push('');
      lines.push(`Remarks: ${remarks.trim()}`);
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n').trim());
      showNotice('ok', 'Formatted WhatsApp EOD summary copied to clipboard.');
    } catch {
      showNotice('err', 'Could not access clipboard.');
    }
  };

  const lpgInDraftCount = draftBlocks.filter((b) => b.stream_type === 'LPG').length;
  const nfiInDraftCount = draftBlocks.filter((b) => b.stream_type === 'NFI').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Custom Keyframes for Animated Multi-Color Gradient Circle Button */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes spinConicRing {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
            @keyframes hueShiftGlow {
              0% { background-position: 0% 50%; }
              50% { background-position: 100% 50%; }
              100% { background-position: 0% 50%; }
            }
            .animate-conic-ring {
              background: conic-gradient(from 0deg, #fde047, #34d399, #38bdf8, #a78bfa, #f472b6, #fde047);
              animation: spinConicRing 2.6s linear infinite;
            }
            .animate-gradient-pill {
              background: linear-gradient(90deg, #f59e0b, #10b981, #0ea5e9, #8b5cf6, #ec4899, #f59e0b);
              background-size: 300% 300%;
              animation: hueShiftGlow 4s ease infinite;
            }
          `,
        }}
      />

      {/* Clean Header Bar (Extra right padding avoids overlap with floating profile avatar) */}
      <header className="bg-white border-b border-slate-200 px-4 md:px-6 pr-16 md:pr-20 py-3.5 sticky top-0 z-30 shadow-xs">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full hover:bg-slate-100 text-slate-700 transition-colors shrink-0"
              title="Go Back"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M10 19l-7-7m0 0l7-7m-7 7h18"
                />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-black text-slate-900 leading-tight truncate">
                Daily Distribution Report
              </h1>
              <p className="text-[11px] text-slate-500 font-semibold truncate">
                Submit combined LPG &amp; NFI daily distribution quantities for your assigned DP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-block text-xs font-bold px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              👤 {authUserName}
            </span>
            <Link
              href="/distribution/manifests"
              className="text-xs font-bold px-3.5 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition-colors whitespace-nowrap"
            >
              📋 Manage Manifests
            </Link>
          </div>
        </div>
      </header>

      <div className="w-full max-w-[1680px] mx-auto p-3 sm:p-4 md:p-6 space-y-5 pb-12">
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* Top Control Bar: Unified Assigned DP (Also Filters Last Transactions) + Highlighted Calendar + Stream Filter */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                Assigned Distribution Point (DP) *
              </label>
              <select
                value={selectedDpId}
                onChange={(e) => setSelectedDpId(e.target.value)}
                disabled={dps.length === 0}
                className="w-full px-3.5 py-2.5 border-2 border-indigo-300 rounded-xl bg-indigo-50/40 font-extrabold text-sm text-slate-900 outline-none focus:border-indigo-600 disabled:opacity-50 cursor-pointer"
              >
                {dps.length === 0 ? (
                  <option value="">No Assigned Distribution Points</option>
                ) : (
                  dps.map((dp) => (
                    <option key={dp.id} value={dp.id}>
                      {dp.name} {dp.code ? `(${dp.code})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="md:col-span-4">
              <InteractiveDateCalendar
                label="Report Date (Select Carefully)"
                value={reportDate}
                onChange={(nextDate) => setReportDate(nextDate)}
                highlighted={true}
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                View Filter ({lpgInDraftCount} LPG • {nfiInDraftCount} NFI)
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setStreamFilter('ALL')}
                  className={`py-2 rounded-lg font-extrabold text-xs transition ${
                    streamFilter === 'ALL'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setStreamFilter('LPG')}
                  className={`py-2 rounded-lg font-extrabold text-xs transition ${
                    streamFilter === 'LPG'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  LPG
                </button>
                <button
                  type="button"
                  onClick={() => setStreamFilter('NFI')}
                  className={`py-2 rounded-lg font-extrabold text-xs transition ${
                    streamFilter === 'NFI'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  NFI
                </button>
              </div>
            </div>
          </div>

          {prefilledCount > 0 && !loadedDist && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                <span>✓</span> Pre-filled data available from system database for{' '}
                <strong>{prefilledCount}</strong> manifest(s) on{' '}
                <strong>{formatDisplayDate(reportDate)}</strong> — verify quantities before
                submitting.
              </span>
              <button
                type="button"
                onClick={() => fetchData(reportDate, historyLimit)}
                className="text-[11px] font-bold text-indigo-600 hover:underline"
              >
                ↻ Refresh Data
              </button>
            </div>
          )}
        </div>

        {/* No Assigned DP Guard */}
        {!loading && noDpAssigned ? (
          <div className="bg-white border-2 border-dashed border-rose-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
            <p className="text-3xl">🔒</p>
            <h2 className="text-base font-black text-slate-900">
              No Distribution Point Assigned to Your Account
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Please contact your administrator to assign your Distribution Point(s) in your user
              profile before submitting daily reports.
            </p>
          </div>
        ) : (
          <>
            {/* Editing Loaded Report Banner OR High-Visibility SOLID RED Duplicate Report Alert Banner */}
            {loadedDist ? (
              <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white rounded-2xl px-5 py-4 shadow-lg border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-xl shrink-0">
                    ✏️
                  </div>
                  <div className="text-xs sm:text-sm leading-snug">
                    <p className="font-black tracking-wide uppercase text-[11px] text-amber-100">
                      Full Manifest Edit Mode Active
                    </p>
                    <p className="font-bold mt-0.5">
                      Updating{' '}
                      <span className="px-2 py-0.5 rounded bg-white text-amber-950 font-mono font-black mx-0.5">
                        DIST-{loadedDist.id.split('-')[0].toUpperCase()}
                      </span>{' '}
                      ({dpNameById(loadedDist.distribution_point_id)} •{' '}
                      {formatDisplayDate(loadedDist.distribution_date)}). Any new items added will
                      save into this same transaction.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExitLoadedEditMode}
                  className="px-4 py-2 rounded-xl bg-white text-amber-950 font-extrabold text-xs hover:bg-amber-50 shadow-md shrink-0 transition-transform active:scale-95"
                >
                  ✕ Cancel Edit Mode
                </button>
              </div>
            ) : (
              sameDateReportsForSelectedDp.length > 0 && (
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-red-700 via-rose-600 to-red-700 text-white p-4 sm:p-5 shadow-xl border-2 border-red-400">
                  <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      {/* Pulsing Alert Circle */}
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
                            {sameDateReportsForSelectedDp.length} existing report
                            {sameDateReportsForSelectedDp.length > 1 ? 's' : ''} found
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-bold leading-relaxed text-white">
                          A report is already submitted for{' '}
                          <span className="px-1.5 py-0.5 rounded bg-white text-red-800 font-black">
                            {formatDisplayDate(reportDate)}
                          </span>{' '}
                          at{' '}
                          <span className="underline decoration-yellow-300 decoration-2 underline-offset-2 font-black text-yellow-100">
                            {selectedDp?.name}
                          </span>
                          . Click <strong className="text-yellow-200">Load to Edit / Add Items</strong>{' '}
                          to update the existing transaction, or proceed with double confirmation
                          for an urgent separate report.
                        </p>
                      </div>
                    </div>

                    {/* Interactive Multi-Color Spinning Gradient Circle Ring Button */}
                    <div className="shrink-0 flex justify-start lg:justify-end">
                      <button
                        type="button"
                        onClick={() => handleLoadPreviousReport(sameDateReportsForSelectedDp[0])}
                        className="relative inline-flex items-center justify-center p-[3px] rounded-full overflow-hidden group shadow-2xl hover:scale-[1.04] active:scale-[0.98] transition-all cursor-pointer"
                      >
                        {/* Rotating multi-color gradient ring */}
                        <span className="animate-conic-ring absolute inset-[-120%] opacity-95 group-hover:opacity-100" />

                        {/* Inner dark high-contrast pill with animated gradient circle indicator */}
                        <span className="relative inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-slate-950 group-hover:bg-slate-900 text-white font-black text-xs sm:text-sm tracking-wide transition-colors">
                          <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-300 opacity-75" />
                            <span className="animate-gradient-pill relative inline-flex rounded-full h-3.5 w-3.5 border border-white/70" />
                          </span>
                          <span>Load to Edit / Add Items</span>
                          <span className="transition-transform duration-200 group-hover:translate-x-1 text-yellow-300 font-black">
                            →
                          </span>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )
            )}

            {/* Main 2-Column Workspace */}
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500 font-semibold">
                Loading your assigned Distribution Point &amp; manifests...
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* LEFT (8 cols): Active Manifests Input Blocks */}
                <div className="xl:col-span-8 space-y-4">
                  {/* Active Manifests Header + Manual Selector + Interactive "+ Create Manifest" Prompt */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                        Active Manifests ({draftBlocks.length}) — {selectedDp?.name || 'Select DP'}{' '}
                        <span className="text-slate-500 font-bold">
                          ({streamFilter === 'ALL' ? 'LPG + NFI Combined' : streamFilter})
                        </span>
                      </span>

                      {/* Interactive "Not found all Manifest?" + Create Manifest CTA */}
                      <div className="flex flex-wrap items-center gap-2 bg-indigo-50/80 border border-indigo-200 rounded-xl px-2.5 py-1.5">
                        <span className="text-[11px] font-bold text-indigo-900">
                          Not found all manifests?
                        </span>
                        <Link
                          href="/distribution/manifests"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold shadow-xs hover:scale-[1.03] active:scale-[0.98] transition-all whitespace-nowrap"
                        >
                          <span>+</span>
                          <span>Create Manifest</span>
                        </Link>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={manualAddManifestId}
                        onChange={(e) => setManualAddManifestId(e.target.value)}
                        className="flex-1 min-w-[220px] text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold outline-none focus:border-indigo-500"
                      >
                        <option value="">+ Add another existing manifest manually...</option>
                        {manifests
                          .filter(
                            (m) =>
                              m.distribution_point_id === selectedDpId &&
                              !draftBlocks.some((b) => b.manifest_id === m.id)
                          )
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              [{detectManifestStream(m)}] {m.title}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAddManualManifestBlock}
                        disabled={!manualAddManifestId}
                        className="text-xs font-bold px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
                      >
                        Add to Draft
                      </button>
                    </div>
                  </div>

                  {draftBlocks.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3 shadow-sm">
                      <p className="text-sm font-bold text-slate-700">
                        No active manifests found for {selectedDp?.name || 'this DP'} on{' '}
                        {formatDisplayDate(reportDate)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Check the selected date above or create a new manifest for this DP.
                      </p>
                      <div>
                        <Link
                          href="/distribution/manifests"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm transition-colors"
                        >
                          + Create New Manifest
                        </Link>
                      </div>
                    </div>
                  ) : (
                    draftBlocks.map((block, idx) => {
                      const isLpg = block.stream_type === 'LPG';
                      return (
                        <div
                          key={block.manifest_id}
                          className={`bg-white rounded-xl border overflow-hidden shadow-sm border-l-4 ${
                            isLpg ? 'border-l-indigo-600' : 'border-l-emerald-600'
                          } ${
                            block.prefilled_from_portal
                              ? 'border-emerald-300'
                              : 'border-slate-200'
                          }`}
                        >
                          {/* Manifest Header */}
                          <div
                            className={`p-3.5 border-b flex flex-wrap items-start justify-between gap-3 ${
                              block.prefilled_from_portal
                                ? 'bg-emerald-50/40 border-emerald-200'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full text-white ${
                                    isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                  }`}
                                >
                                  {block.stream_type}
                                </span>
                                {block.manifest_type && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                    {block.manifest_type}
                                  </span>
                                )}
                                {block.prefilled_from_portal && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                    ✓ Data Synced ({formatDhakaTime(block.last_synced_at)})
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">
                                {block.title}
                              </h3>
                            </div>

                            {/* Optional Independent Total HH */}
                            <div
                              className="flex items-center gap-2 shrink-0 bg-white border border-slate-300 rounded-lg px-3 py-1.5"
                              title="Optional manifest-level Total HH. Does not change product quantities."
                            >
                              <label className="text-xs font-bold text-slate-600">
                                Total HH:
                              </label>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={block.total_hh}
                                placeholder="Optional"
                                onWheel={(e) => e.currentTarget.blur()}
                                onKeyDown={preventArrowKeyStep}
                                onChange={(e) =>
                                  updateBlockTotalHh(block.manifest_id, e.target.value)
                                }
                                className={`w-20 text-right font-extrabold text-sm text-indigo-700 placeholder:text-slate-300 placeholder:font-normal focus:outline-none ${NO_SPINNER_CLS}`}
                              />
                            </div>
                          </div>

                          {/* Product Lines Table */}
                          <div className="p-3.5 space-y-2">
                            {block.products.length === 0 ? (
                              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  No warehouse products assigned to this manifest yet. Add a product
                                  row below.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addManualProductLine(block.manifest_id)}
                                  className="text-xs font-bold px-2.5 py-1 rounded bg-slate-900 text-white"
                                >
                                  + Add Product Row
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
                                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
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
                                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                                  >
                                    + Add Manual Product Row
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* Remarks Box */}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Distribution Remarks / Daily Summary Note (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Add any field remarks or notes..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* RIGHT (4 cols): STATIC Stock Check Summary + STATIC Load Previous Report */}
                <div className="xl:col-span-4 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    <div className="p-4 bg-slate-900 text-white space-y-1">
                      <h2 className="text-sm font-bold">Stock Check &amp; Final Report Summary</h2>
                      <p className="text-[11px] text-slate-300">
                        {selectedDp?.name || 'DP'} •{' '}
                        {streamFilter === 'ALL' ? 'LPG & NFI Combined' : streamFilter} •{' '}
                        <span className="text-amber-300 font-bold">
                          {formatDisplayDate(reportDate)}
                        </span>
                      </p>
                    </div>

                    <div className="p-4 space-y-4">
                      {stockShortages.length > 0 && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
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
                            No non-zero product quantities entered yet.
                          </p>
                        ) : (
                          <div className="border border-slate-200 rounded-lg overflow-x-auto">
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
                          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 disabled:opacity-40 shadow-sm"
                        >
                          {checkingDuplicate
                            ? 'Checking Same-Day Reports...'
                            : loadedDist
                            ? `Review & Update DIST-${loadedDist.id.split('-')[0].toUpperCase()}`
                            : `Review & Submit Combined Report (${totalLinesToSave} Lines)`}
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyWhatsAppSummary}
                          disabled={saveGroups.length === 0}
                          className="w-full py-2 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 disabled:opacity-40"
                        >
                          Copy WhatsApp EOD Summary
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* STATIC Load Previous Report Card */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Load Previous Report ({formatDisplayDate(reportDate)}) •{' '}
                        {sameDateReportsForSelectedDp.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => fetchData(reportDate, historyLimit)}
                        className="text-[11px] font-semibold text-indigo-600 hover:underline shrink-0"
                      >
                        Refresh
                      </button>
                    </div>

                    {sameDateReportsForSelectedDp.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-400">
                        No reports submitted yet for {formatDisplayDate(reportDate)}.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {sameDateReportsForSelectedDp.map((dist) => {
                          const dItems = dist.distribution_items || [];
                          const sumQty = dItems.reduce((a, b) => a + (Number(b.quantity) || 0), 0);
                          const streamLbl = (dist.distribution_type || '').trim().toUpperCase();
                          const isLoaded = loadedDist?.id === dist.id;
                          const dpLabel =
                            dist.distribution_points?.name ||
                            dpNameById(dist.distribution_point_id);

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
                                  <span className="font-bold text-slate-900 truncate">
                                    {dpLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  <span className="font-mono font-bold text-indigo-600">
                                    DIST-{dist.id.split('-')[0].toUpperCase()}
                                  </span>{' '}
                                  • {dItems.length} line(s) • Qty: <strong>{sumQty}</strong>
                                </p>
                                <p className="text-[10px] text-slate-400">
                                  By{' '}
                                  {getDisplayUserName(
                                    dist.created_by_name,
                                    dist.created_by_email
                                  )}{' '}
                                  •{' '}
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
                                    className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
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

            {/* FULL-WIDTH BOTTOM SECTION: LAST TRANSACTIONS (AUTO-FILTERED BY TOP SELECTED DP) */}
            <DistributionHistorySection
              historyItems={historyDistributions}
              totalDbCount={totalHistoryCount}
              distributionPoints={dps}
              inventoryRows={inventoryRows}
              isLoading={loading}
              isLoadingMore={isLoadingMoreHistory}
              lockedDpId={selectedDpId}
              onLoadMore={handleLoadMoreHistory}
              onRefresh={() => fetchData(reportDate, historyLimit)}
              onLoadForFullEdit={handleLoadPreviousReport}
              onEditSave={handleHistoryEditSave}
              onDeleteConfirm={handleHistoryDeleteConfirm}
            />
          </>
        )}
      </div>

      {/* DUPLICATE WARNING + AT-A-GLANCE REVIEW + BIG GREEN TICK SUCCESS POPUP */}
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