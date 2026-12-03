'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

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

interface SavedDistribution {
  id: string;
  distribution_point_id: string;
  warehouse_id: string | null;
  distribution_date: string;
  distribution_type: string;
  remarks: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
  updated_by_name: string | null;
  updated_by_email: string | null;
  submitted_at_gmt6: string | null;
  last_edited_at_gmt6: string | null;
  edit_count: number | null;
  created_at: string;
}

interface SavedDistItem {
  id: string;
  distribution_id: string;
  manifest_id: string | null;
  product_id: string;
  quantity: number;
  total_hh: number;
  manifest_total_hh?: number | null;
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
  total_hh: string; // Optional manual-only field (blank by default, never summed, never changes qty/item_hh)
  entry_mode: 'auto' | 'manual' | 'hybrid';
  fetch_status: 'not_fetched' | 'matched' | 'no_rows' | 'manual_only';
  last_fetched_at: string | null;
  pdf_saved_path: string | null;
  raw_preview: string;
  products: DraftProductLine[];
}

const ALL_DPS_VALUE = 'ALL_DPS';

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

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

// Detect Total / Grand Total rows even when the portal table has an empty leading column (r[0] === '')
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

// Always pick the newest fetched live result for a given date + manifest (+ optional report name)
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

// Parse a live portal HTML result table according to the manifest's configured report_category
function extractAutoQuantitiesFromLiveResult(
  liveRes: LiveResultRow,
  manifest: MasterManifest,
  rules: ManifestItemRule[]
): {
  productQuantities: Record<string, { qty: number }>;
  rawPreview: string;
  hasData: boolean;
} {
  const headers = Array.isArray(liveRes.headers) ? liveRes.headers : [];
  const rows = Array.isArray(liveRes.rows) ? liveRes.rows : [];

  if (headers.length === 0 || rows.length === 0) {
    return {
      productQuantities: {},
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
    rawPreview: `${headers[totalColIdx] || 'Total'}: ${extractedTotalCount}`,
    hasData: true,
  };
}

export default function DpDailyReportGeneratorPage() {
  const defaultWorkerInitialized = useRef(false);

  const [loading, setLoading] = useState(true);
  const [todayDhaka, setTodayDhaka] = useState<string>('');
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [onlineWorkerCount, setOnlineWorkerCount] = useState<number>(0);
  const [workers, setWorkers] = useState<WorkerPcItem[]>([]);
  const [targetWorkerId, setTargetWorkerId] = useState<string>('AUTO');

  // Master data
  const [sites, setSites] = useState<PortalItem[]>([]);
  const [dps, setDps] = useState<DpItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [manifests, setManifests] = useState<MasterManifest[]>([]);
  const [manifestItems, setManifestItems] = useState<ManifestItemRule[]>([]);
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([]);
  const [savedDistributions, setSavedDistributions] = useState<SavedDistribution[]>([]);
  const [savedDistItems, setSavedDistItems] = useState<SavedDistItem[]>([]);
  const [liveResults, setLiveResults] = useState<LiveResultRow[]>([]);

  // Workspace Selection (Unified ALL LPG + NFI by default, plus ALL_DPS mode)
  const [reportDate, setReportDate] = useState<string>('');
  const [selectedDpId, setSelectedDpId] = useState<string>('');
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [includePendingManifests, setIncludePendingManifests] = useState<boolean>(true);
  const [includeInactiveManifests, setIncludeInactiveManifests] = useState<boolean>(false);

  // Operator & Audit info
  const [operatorName, setOperatorName] = useState<string>('Joti Golder');
  const [operatorEmail, setOperatorEmail] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');

  // Auto-Fetch Options & Polling
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);
  const [activeJobs, setActiveJobs] = useState<JobStatusItem[]>([]);
  const [triggeringFetch, setTriggeringFetch] = useState<boolean>(false);

  // Unified Auto + Manual Draft State
  const [draftBlocks, setDraftBlocks] = useState<DraftManifestBlock[]>([]);
  const [draftInitializedKey, setDraftInitializedKey] = useState<string>('');
  const [manualAddManifestId, setManualAddManifestId] = useState<string>('');

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Pre-Save Confirmation & Stock Mismatch Warning Modal
  const [saveModalOpen, setSaveModalOpen] = useState<boolean>(false);
  const [adjustInventoryOnSave, setAdjustInventoryOnSave] = useState<boolean>(false);
  const [savingReport, setSavingReport] = useState<boolean>(false);

  // Master-Password Protected Delete Modal for Saved Distributions
  const [deletePassSession, setDeletePassSession] = useState<string>('');
  const [deleteUnlocked, setDeleteUnlocked] = useState<boolean>(false);
  const [deleteDistTarget, setDeleteDistTarget] = useState<SavedDistribution | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deletePassInput, setDeletePassInput] = useState<string>('');
  const [deleteTyped, setDeleteTyped] = useState<string>('');
  const [deleteRestoreInv, setDeleteRestoreInv] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string>('');
  const [deleteSubmitting, setDeleteSubmitting] = useState<boolean>(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  };

  // Initialize Dhaka date on client mount (Next.js 16 Cache Components safe)
  useEffect(() => {
    const today = getTodayDhaka();
    setTodayDhaka(today);
    setReportDate((prev) => prev || today);
  }, []);

  const fetchData = async (dateOverride?: string, jobIdsOverride?: string[]) => {
    const targetDate = dateOverride || reportDate;
    if (!targetDate) return;

    try {
      const targetJobs = jobIdsOverride !== undefined ? jobIdsOverride : activeJobIds;
      const params = new URLSearchParams({ date: targetDate });
      if (targetJobs.length > 0) params.set('jobIds', targetJobs.join(','));

      const res = await fetch(`/api/dp/daily-report?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load daily report data');

      if (data.today_dhaka) setTodayDhaka(data.today_dhaka);
      setSites(data.sites || []);
      setDps(data.distribution_points || []);
      setProducts(data.products || []);
      setManifests(data.manifests || []);
      setManifestItems(data.manifest_items || []);
      setInventoryRows(data.inventory || []);
      setSavedDistributions(data.distributions || []);
      setSavedDistItems(data.distribution_items || []);
      setLiveResults(data.live_results || []);
      setWorkers(data.workers || []);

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
          if (hasErr) {
            showNotice('err', 'Auto-fetch finished with warnings. Check worker console below.');
          } else {
            showNotice(
              'ok',
              'Portal data fetched (LPG → NFI)! Product quantities and Item HH updated below.'
            );
          }
          applyLiveResultsToDraft(
            data.live_results || [],
            data.manifests || [],
            data.manifest_items || []
          );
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
    fetchData(reportDate, activeJobIds);
  }, [reportDate]);

  useEffect(() => {
    if (!reportDate) return;
    const intervalMs = activeJobIds.length > 0 ? 2500 : 15000;
    const timer = setInterval(() => {
      fetchData(reportDate, activeJobIds);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [reportDate, activeJobIds, selectedDpId]);

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/dp/daily-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  // Helpers
  const isAllDpsMode = selectedDpId === ALL_DPS_VALUE;
  const selectedDp = !isAllDpsMode ? dps.find((d) => d.id === selectedDpId) || null : null;

  const siteById = (id: string | null) => sites.find((s) => s.id === id) || null;
  const dpById = (id: string | null) => dps.find((d) => d.id === id) || null;
  const productById = (id: string) => products.find((p) => p.id === id) || null;
  const dpNameById = (id: string | null) => dpById(id)?.name || 'Unknown DP';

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

  const findSavedDist = (dpId: string, stream: 'LPG' | 'NFI'): SavedDistribution | null => {
    return (
      savedDistributions.find(
        (d) =>
          d.distribution_point_id === dpId &&
          d.distribution_date === reportDate &&
          d.distribution_type.toUpperCase() === stream
      ) || null
    );
  };

  const buildDraftBlocks = (overrideLiveResults?: LiveResultRow[]) => {
    if (!selectedDpId || !reportDate) {
      setDraftBlocks([]);
      return;
    }

    const lrSource = overrideLiveResults || liveResults;
    const targetDpIds = isAllDpsMode ? dps.map((d) => d.id) : [selectedDpId];
    const targetDpSet = new Set(targetDpIds);

    // Load remarks from single DP if editing an existing report
    if (!isAllDpsMode) {
      const existingRemark =
        findSavedDist(selectedDpId, 'LPG')?.remarks ||
        findSavedDist(selectedDpId, 'NFI')?.remarks ||
        '';
      setRemarks(existingRemark);
    } else {
      setRemarks('');
    }

    const eligibleManifests = manifests.filter((m) => {
      if (!m.distribution_point_id || !targetDpSet.has(m.distribution_point_id)) return false;
      const stream = detectManifestStream(m);
      if (streamFilter !== 'ALL' && stream !== streamFilter) return false;
      if (!includeInactiveManifests && !m.effective_active) return false;
      if (!includePendingManifests && m.review_status === 'pending_review') return false;
      return true;
    });

    // Include any manifests that already have saved items today for the target DP(s)
    const includedIds = new Set(eligibleManifests.map((m) => m.id));
    for (const dist of savedDistributions) {
      if (dist.distribution_date !== reportDate) continue;
      if (!targetDpSet.has(dist.distribution_point_id)) continue;
      const dStream: 'LPG' | 'NFI' =
        dist.distribution_type.toUpperCase() === 'NFI' ? 'NFI' : 'LPG';
      if (streamFilter !== 'ALL' && dStream !== streamFilter) continue;

      const itemsForThisDist = savedDistItems.filter((si) => si.distribution_id === dist.id);
      for (const si of itemsForThisDist) {
        if (si.manifest_id && !includedIds.has(si.manifest_id)) {
          const extraM = manifests.find((m) => m.id === si.manifest_id);
          if (extraM) {
            eligibleManifests.push(extraM);
            includedIds.add(extraM.id);
          }
        }
      }
    }

    // Sort: DP sort_order -> LPG first, then NFI -> Manifest sort_order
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
      const dpId = m.distribution_point_id || selectedDpId;
      const stream = detectManifestStream(m);
      const rules = manifestItems.filter((it) => it.manifest_id === m.id);
      const savedDist = findSavedDist(dpId, stream);
      const savedForThisManifest = savedDist
        ? savedDistItems.filter(
            (si) => si.distribution_id === savedDist.id && si.manifest_id === m.id
          )
        : [];

      const matchedLive = findLatestLiveResult(
        lrSource,
        reportDate,
        m.portal_manifest_name,
        m.source_daily_report_name
      );

      if (savedForThisManifest.length > 0) {
        const savedManifestHhRow = savedForThisManifest.find(
          (r) => typeof r.manifest_total_hh === 'number' && r.manifest_total_hh !== null
        );
        const savedOptionalTotalHh = savedManifestHhRow
          ? String(savedManifestHhRow.manifest_total_hh)
          : '';

        const prodLines: DraftProductLine[] = savedForThisManifest.map((si, idx) => {
          const matchedRule = rules.find((r) => r.product_id === si.product_id);
          const qty = si.quantity || 0;
          const itemHh = si.total_hh ?? qty;
          return {
            key: `${m.id}_${si.product_id}_${idx}`,
            product_id: si.product_id,
            qty_per_hh: matchedRule?.qty_per_hh || 1,
            report_column_header: matchedRule?.report_column_header || '',
            quantity: qty,
            item_hh: itemHh,
            hh_manually_edited: itemHh !== qty,
          };
        });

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
          valid_from: m.valid_from,
          valid_to: m.valid_to,
          effective_active: m.effective_active,
          total_hh: savedOptionalTotalHh,
          entry_mode: 'hybrid',
          fetch_status: matchedLive ? 'matched' : 'not_fetched',
          last_fetched_at: matchedLive?.updated_at || matchedLive?.created_at || null,
          pdf_saved_path: matchedLive?.pdf_saved_path || null,
          raw_preview: '',
          products: prodLines,
        };
      }

      if (matchedLive && m.report_category !== 'manual_only') {
        const parsed = extractAutoQuantitiesFromLiveResult(matchedLive, m, rules);
        const prodLines: DraftProductLine[] = rules.map((r, idx) => {
          const qty = parsed.productQuantities[r.product_id]?.qty ?? 0;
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
          distribution_point_id: dpId,
          stream_type: stream,
          title: m.title,
          portal_site_id: m.portal_site_id,
          portal_manifest_name: m.portal_manifest_name,
          manifest_type: m.manifest_type,
          report_category: m.report_category,
          source_daily_report_name: m.source_daily_report_name,
          valid_from: m.valid_from,
          valid_to: m.valid_to,
          effective_active: m.effective_active,
          total_hh: '', // Optional — stays blank by default
          entry_mode: 'auto',
          fetch_status: parsed.hasData ? 'matched' : 'no_rows',
          last_fetched_at: matchedLive.updated_at || matchedLive.created_at,
          pdf_saved_path: matchedLive.pdf_saved_path || null,
          raw_preview: parsed.rawPreview,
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
        distribution_point_id: dpId,
        stream_type: stream,
        title: m.title,
        portal_site_id: m.portal_site_id,
        portal_manifest_name: m.portal_manifest_name,
        manifest_type: m.manifest_type,
        report_category: m.report_category,
        source_daily_report_name: m.source_daily_report_name,
        valid_from: m.valid_from,
        valid_to: m.valid_to,
        effective_active: m.effective_active,
        total_hh: '', // Optional — stays blank by default
        entry_mode: m.report_category === 'manual_only' ? 'manual' : 'auto',
        fetch_status: m.report_category === 'manual_only' ? 'manual_only' : 'not_fetched',
        last_fetched_at: null,
        pdf_saved_path: null,
        raw_preview: '',
        products: prodLines,
      };
    });

    setDraftBlocks(blocks);
  };

  const currentContextKey = `${selectedDpId}|${reportDate}|${streamFilter}|${includePendingManifests}|${includeInactiveManifests}|${savedDistributions.length}`;
  useEffect(() => {
    if (!loading && selectedDpId && reportDate && currentContextKey !== draftInitializedKey) {
      buildDraftBlocks();
      setDraftInitializedKey(currentContextKey);
    }
  }, [loading, currentContextKey]);

  const applyLiveResultsToDraft = (
    latestLiveResults: LiveResultRow[],
    allManifests: MasterManifest[],
    allRules: ManifestItemRule[]
  ) => {
    setDraftBlocks((prev) =>
      prev.map((block) => {
        if (block.report_category === 'manual_only' || !block.portal_manifest_name) {
          return block;
        }
        const mObj = allManifests.find((m) => m.id === block.manifest_id);
        if (!mObj) return block;

        const rules = allRules.filter((r) => r.manifest_id === block.manifest_id);
        const matchedLive = findLatestLiveResult(
          latestLiveResults,
          reportDate,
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

        return {
          ...block,
          // Do NOT overwrite optional total_hh — keep whatever user typed (or blank)
          entry_mode: 'auto',
          fetch_status: parsed.hasData ? 'matched' : 'no_rows',
          last_fetched_at: matchedLive.updated_at || matchedLive.created_at,
          pdf_saved_path: matchedLive.pdf_saved_path || null,
          raw_preview: parsed.rawPreview,
          products: nextProducts,
        };
      })
    );
  };

  // Trigger Auto-Fetch (Runs LPG portal(s) FIRST, then NFI portal(s) SECOND)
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

    const fetchableBlocks = draftBlocks.filter(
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

    // Group by portal site, ordering LPG sites strictly BEFORE NFI sites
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

  // Optional Manifest Total HH handler — NEVER modifies Distributed Qty or Item HH
  const updateBlockTotalHh = (manifestId: string, rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    setDraftBlocks((prev) =>
      prev.map((b) => {
        if (b.manifest_id !== manifestId) return b;
        return {
          ...b,
          total_hh: cleaned,
          entry_mode: b.entry_mode === 'auto' ? 'hybrid' : b.entry_mode,
        };
      })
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
        const nextProducts = b.products.map((pl) =>
          pl.key === lineKey ? { ...pl, ...patch } : pl
        );
        return {
          ...b,
          entry_mode: b.entry_mode === 'auto' ? 'hybrid' : b.entry_mode,
          products: nextProducts,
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
        valid_from: m.valid_from,
        valid_to: m.valid_to,
        effective_active: m.effective_active,
        total_hh: '',
        entry_mode: 'manual',
        fetch_status: 'manual_only',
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
  };

  // --- PER-WAREHOUSE STOCK LOOKUP (Supports Both LPG & NFI + All DPs at once) ---
  const stockByWhAndProduct = new Map<string, number>();
  for (const inv of inventoryRows) {
    stockByWhAndProduct.set(`${inv.warehouse_id}::${inv.product_id}`, inv.quantity || 0);
  }

  const prevSavedQtyByDistAndProduct = new Map<string, number>();
  for (const dist of savedDistributions) {
    if (dist.distribution_date !== reportDate) continue;
    const stream = dist.distribution_type.toUpperCase() === 'NFI' ? 'NFI' : 'LPG';
    const itemsForDist = savedDistItems.filter((si) => si.distribution_id === dist.id);
    for (const si of itemsForDist) {
      const k = `${dist.distribution_point_id}::${stream}::${si.product_id}`;
      prevSavedQtyByDistAndProduct.set(
        k,
        (prevSavedQtyByDistAndProduct.get(k) || 0) + (si.quantity || 0)
      );
    }
  }

  const getAvailableStockFor = (
    dpId: string,
    stream: 'LPG' | 'NFI',
    productId: string
  ): { whId: string | null; available: number } => {
    const whId = getWarehouseIdFor(dpId, stream);
    if (!whId || !productId) return { whId, available: 0 };
    const currentStock = stockByWhAndProduct.get(`${whId}::${productId}`) ?? 0;
    const prevSaved = prevSavedQtyByDistAndProduct.get(`${dpId}::${stream}::${productId}`) || 0;
    return { whId, available: currentStock + prevSaved };
  };

  // Product summary grouped by (DP + Stream + Product)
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
      const { whId, available } = getAvailableStockFor(val.dp_id, val.stream, val.product_id);
      const remainingAfter = available - val.qty;
      return {
        key,
        dp_id: val.dp_id,
        dp_name: dpNameById(val.dp_id),
        stream: val.stream,
        product_id: val.product_id,
        product_name: prod?.name || 'Unknown Product',
        unit_type: prod?.unit_type || 'pcs',
        draft_qty: val.qty,
        draft_hh: val.itemHh,
        warehouse_id: whId,
        effective_available: available,
        remaining_after: remainingAfter,
        is_shortage: Boolean(whId) && remainingAfter < 0,
      };
    });
  })();

  const totalItemHh = productSummaryList.reduce((acc, p) => acc + p.draft_hh, 0);
  const totalDraftQty = productSummaryList.reduce((acc, p) => acc + p.draft_qty, 0);
  const stockShortages = productSummaryList.filter((p) => p.is_shortage);

  // Build Save Groups: grouped by (distribution_point_id, stream_type)
  const saveGroups = (() => {
    const groupMap = new Map<
      string,
      {
        distribution_id: string | null;
        distribution_point_id: string;
        dp_name: string;
        warehouse_id: string | null;
        distribution_type: 'LPG' | 'NFI';
        items: {
          manifest_id: string;
          product_id: string;
          quantity: number;
          total_hh: number;
          manifest_total_hh: number | null;
        }[];
      }
    >();

    for (const b of draftBlocks) {
      const nonZeroLines = b.products.filter(
        (pl) => pl.product_id && (pl.quantity > 0 || pl.item_hh > 0)
      );
      if (nonZeroLines.length === 0) continue;

      const gk = `${b.distribution_point_id}::${b.stream_type}`;
      if (!groupMap.has(gk)) {
        const existing = findSavedDist(b.distribution_point_id, b.stream_type);
        groupMap.set(gk, {
          distribution_id: existing?.id || null,
          distribution_point_id: b.distribution_point_id,
          dp_name: dpNameById(b.distribution_point_id),
          warehouse_id: getWarehouseIdFor(b.distribution_point_id, b.stream_type),
          distribution_type: b.stream_type,
          items: [],
        });
      }

      const parsedManifestHh = b.total_hh.trim() !== '' ? parseInt(b.total_hh.trim(), 10) : null;
      const grp = groupMap.get(gk)!;
      for (const pl of nonZeroLines) {
        grp.items.push({
          manifest_id: b.manifest_id,
          product_id: pl.product_id,
          quantity: pl.quantity,
          total_hh: pl.item_hh, // Saved to existing `total_hh` column
          manifest_total_hh: Number.isFinite(parsedManifestHh as number)
            ? parsedManifestHh
            : null, // Optional new `manifest_total_hh` column
        });
      }
    }

    return Array.from(groupMap.values());
  })();

  const totalLinesToSave = saveGroups.reduce((acc, g) => acc + g.items.length, 0);
  const anyGroupHasWarehouse = saveGroups.some((g) => Boolean(g.warehouse_id));

  // Group Draft Blocks by DP for clean UI rendering
  const blocksByDp = (() => {
    const map = new Map<string, DraftManifestBlock[]>();
    for (const b of draftBlocks) {
      const list = map.get(b.distribution_point_id) || [];
      list.push(b);
      map.set(b.distribution_point_id, list);
    }
    return Array.from(map.entries()).map(([dpId, list]) => ({
      dpId,
      dpName: dpNameById(dpId),
      lpgCount: list.filter((x) => x.stream_type === 'LPG').length,
      nfiCount: list.filter((x) => x.stream_type === 'NFI').length,
      lpgSaved: Boolean(findSavedDist(dpId, 'LPG')),
      nfiSaved: Boolean(findSavedDist(dpId, 'NFI')),
      blocks: list,
    }));
  })();

  const handleConfirmSaveReport = async () => {
    if (saveGroups.length === 0 || !reportDate) return;
    setSavingReport(true);
    try {
      const res = await callApi('save_distribution_batch', {
        distribution_date: reportDate,
        remarks,
        operator_name: operatorName,
        operator_email: operatorEmail,
        adjust_inventory: adjustInventoryOnSave,
        groups: saveGroups,
      });
      setSaveModalOpen(false);
      await fetchData(reportDate);
      setDraftInitializedKey('');
      showNotice('ok', res.message || 'Distribution report(s) saved.');
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSavingReport(false);
    }
  };

  const handleCopyWhatsAppSummary = async () => {
    const headerTitle = isAllDpsMode
      ? 'All Distribution Points'
      : selectedDp?.name || 'Distribution Point';
    const lines: string[] = [
      `*Daily Distribution Report (${streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter})*`,
      `DP: ${headerTitle}`,
      `Date: ${reportDate} (GMT+6)`,
      `Total Items HH: ${totalItemHh} | Total Units: ${totalDraftQty}`,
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

  // Protected Delete Handlers
  const openDeleteDistModal = (dist: SavedDistribution) => {
    setDeleteDistTarget(dist);
    setDeleteError('');
    setDeleteTyped('');
    setDeleteRestoreInv(false);
    setDeletePassInput(deleteUnlocked ? deletePassSession : '');
    setDeleteStep(deleteUnlocked ? 2 : 1);
    setDeleteSubmitting(false);
  };

  const handleVerifyDeletePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    setDeleteSubmitting(true);
    try {
      await callApi('verify_master_password', {}, deletePassInput);
      setDeletePassSession(deletePassInput);
      setDeleteUnlocked(true);
      setDeleteStep(2);
    } catch (err: any) {
      setDeleteError(err.message || 'Invalid master password.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleConfirmDeleteDist = async () => {
    if (!deleteDistTarget) return;
    setDeleteError('');
    setDeleteSubmitting(true);
    try {
      const res = await callApi(
        'delete_distribution',
        { distribution_id: deleteDistTarget.id, restore_inventory: deleteRestoreInv },
        deletePassSession || deletePassInput
      );
      setDeleteDistTarget(null);
      await fetchData(reportDate);
      setDraftInitializedKey('');
      showNotice('ok', res.message);
    } catch (err: any) {
      setDeleteError(err.message || 'Delete failed.');
    } finally {
      setDeleteSubmitting(false);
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
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : workerStatus === 'busy'
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-rose-100 text-rose-800 border-rose-300';

  const lpgInDraftCount = draftBlocks.filter((b) => b.stream_type === 'LPG').length;
  const nfiInDraftCount = draftBlocks.filter((b) => b.stream_type === 'NFI').length;

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-4 md:p-6 text-slate-800">
      <div className="w-full max-w-[1680px] mx-auto space-y-4">
        {/* Top Navigation Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              DP Daily Distribution Report Generator (Auto + Manual)
            </h1>
            <p className="text-xs text-slate-500">
              Unified LPG &amp; NFI daily reporting, All-DP batch fetch (LPG → NFI sequence), stock check &amp; direct save
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${workerStatus === 'busy' ? ' (Fetching)' : ''}`
                : workerStatus === 'online'
                ? 'Worker: Online'
                : workerStatus === 'busy'
                ? 'Worker: Fetching...'
                : 'Workers: Offline'}
            </span>
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Master Manifests &amp; Sync
            </Link>
            <Link
              href="/automation/gdt-live"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              DP Live Reports
            </Link>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
            >
              DP Setup &amp; Vault
            </Link>
          </div>
        </div>

        {notice && (
          <div
            className={`px-4 py-2.5 rounded-lg text-sm font-medium border flex items-center justify-between gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-bold opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* Control & Auto-Fetch Bar */}
        <div className="bg-white border border-indigo-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end text-xs">
            <div className="lg:col-span-3">
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Distribution Point (DP) *</label>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDpId(isAllDpsMode ? dps[0]?.id || '' : ALL_DPS_VALUE)
                  }
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border transition ${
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
                className="w-full px-3 py-2 border-2 border-indigo-300 rounded-lg bg-indigo-50/40 font-bold text-sm text-slate-900"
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

            <div className="lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Stream View</label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setStreamFilter('ALL')}
                  className={`py-1.5 rounded-md font-bold text-xs ${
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
                  className={`py-1.5 rounded-md font-bold text-xs ${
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
                  className={`py-1.5 rounded-md font-bold text-xs ${
                    streamFilter === 'NFI'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  NFI
                </button>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                Report Date (GMT+6)
              </label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Operator Name (Audit)</label>
              <input
                type="text"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="lg:col-span-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleAutoFetchDailyData}
                disabled={triggeringFetch || activeJobIds.length > 0 || draftBlocks.length === 0}
                className="flex-1 py-2 px-3 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50"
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
                  applyLiveResultsToDraft(liveResults, manifests, manifestItems);
                  showNotice('ok', 'Re-applied latest portal results for this date.');
                }}
                title="Re-calculate quantities from live results already fetched today"
                className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold"
              >
                Re-Apply Live
              </button>
            </div>
          </div>

          {/* Secondary options row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-3.5">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">Target PC:</span>
                <select
                  value={targetWorkerId}
                  onChange={(e) => setTargetWorkerId(e.target.value)}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg border border-indigo-300 bg-indigo-50/40 text-slate-900"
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
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                LPG: {lpgInDraftCount}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                NFI: {nfiInDraftCount}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                Date: {reportDate || todayDhaka}
              </span>
            </div>
          </div>

          {/* Live Worker Console */}
          {allConsoleLogs.length > 0 && (
            <div className="bg-slate-900 text-slate-100 rounded-xl p-3.5 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="font-bold text-emerald-400">
                  Live Auto-Fetch Console ({activeJobIds.length > 0 ? 'Running LPG → NFI' : 'Completed'}
                  {claimedWorkerNames ? ` • PC: ${claimedWorkerNames}` : ''})
                </span>
                {activeJobIds.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveJobs([])}
                    className="text-slate-400 hover:text-white"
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

        {/* Main 2-Column Workspace */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Loading Distribution Report Generator...
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT (8 cols): Unified LPG + NFI Manifest Draft Blocks (Single DP or All DPs Grouped) */}
            <div className="xl:col-span-8 space-y-4">
              {/* Add Extra Manual Manifest Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <span className="text-xs font-bold text-slate-800">
                  Manifests in Draft ({draftBlocks.length}) —{' '}
                  {isAllDpsMode ? `All DPs (${blocksByDp.length})` : selectedDp?.name || 'Select DP'}{' '}
                  ({streamFilter === 'ALL' ? 'LPG + NFI' : streamFilter})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={manualAddManifestId}
                    onChange={(e) => setManualAddManifestId(e.target.value)}
                    className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white max-w-xs"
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
                    className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>

              {draftBlocks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2 shadow-sm">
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
                    {/* DP Section Header (Always shown in All-DPs mode, or cleanly shown as summary bar) */}
                    {isAllDpsMode && (
                      <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold">{dpGroup.dpName}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-100 border border-indigo-400/40">
                            {dpGroup.lpgCount} LPG
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/30 text-emerald-100 border border-emerald-400/40">
                            {dpGroup.nfiCount} NFI
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          {dpGroup.lpgSaved && (
                            <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold">
                              LPG Saved
                            </span>
                          )}
                          {dpGroup.nfiSaved && (
                            <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold">
                              NFI Saved
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {dpGroup.blocks.map((block) => {
                      const isLpg = block.stream_type === 'LPG';
                      return (
                        <div
                          key={block.manifest_id}
                          className={`bg-white rounded-xl border overflow-hidden shadow-sm border-l-4 ${
                            isLpg ? 'border-l-indigo-600' : 'border-l-emerald-600'
                          } ${
                            block.fetch_status === 'matched'
                              ? 'border-emerald-300'
                              : 'border-slate-200'
                          }`}
                        >
                          {/* Manifest Header */}
                          <div
                            className={`p-3.5 border-b flex flex-wrap items-start justify-between gap-3 ${
                              block.fetch_status === 'matched'
                                ? 'bg-emerald-50/40 border-emerald-200'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {/* Prominent LPG / NFI Stream Badge */}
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
                                {block.fetch_status === 'matched' && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                    ✓ Auto-Matched ({formatDhakaTime(block.last_fetched_at)})
                                  </span>
                                )}
                                {block.fetch_status === 'no_rows' && (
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

                            {/* Optional Independent Total HH (Blank by default, never changes Qty/Item HH) */}
                            <div
                              className="flex items-center gap-2 shrink-0 bg-white border border-slate-300 rounded-lg px-3 py-1.5"
                              title="Optional manifest-level Total HH (for CRI / unique HH tracking). Does not change product quantities."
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

                          {/* Product Lines Table (No Rule/Source column, No Delete icon) */}
                          <div className="p-3.5 space-y-2">
                            {block.products.length === 0 ? (
                              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  No warehouse products mapped to this manifest yet. Add one manually below or configure default products in Master Manifests.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addManualProductLine(block.manifest_id)}
                                  className="text-xs font-bold px-2.5 py-1 rounded bg-slate-900 text-white"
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
                                        const { whId, available } = getAvailableStockFor(
                                          block.distribution_point_id,
                                          block.stream_type,
                                          pl.product_id
                                        );
                                        const isOver = Boolean(whId) && pl.quantity > available;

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
                                              {whId && pl.product_id ? (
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
                    })}
                  </div>
                ))
              )}

              {/* Remarks Box */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Distribution Remarks / Audit Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Add any field remarks, litigation notes, or manual adjustment explanations..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>

            {/* RIGHT (4 cols): Warehouse Stock Check, Submit Actions & Saved Reports */}
            <div className="xl:col-span-4 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm sticky top-4">
                <div className="p-4 bg-slate-900 text-white space-y-1">
                  <h2 className="text-sm font-bold">Stock Check &amp; Final Report Summary</h2>
                  <p className="text-[11px] text-slate-300">
                    {isAllDpsMode ? 'All Distribution Points' : selectedDp?.name || 'DP'} •{' '}
                    {streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter} • {reportDate}
                  </p>
                </div>

                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-100">
                      <span className="text-[10px] font-bold text-indigo-700 uppercase block">
                        Total Items HH
                      </span>
                      <span className="text-xl font-extrabold text-indigo-950">
                        {totalItemHh}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                        Total Units
                      </span>
                      <span className="text-xl font-extrabold text-emerald-950">
                        {totalDraftQty}
                      </span>
                    </div>
                  </div>

                  {stockShortages.length > 0 && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
                      <p className="font-extrabold">
                        ⚠ Stock Mismatch Warning ({stockShortages.length} product(s))
                      </p>
                      <p className="text-[11px]">
                        Distributed quantity exceeds available warehouse inventory for highlighted items below. Review before saving!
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
                      <div className="border border-slate-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                        <table className="w-full text-[11px] text-left border-collapse">
                          <thead className="bg-slate-100 text-slate-600 sticky top-0">
                            <tr>
                              <th className="px-2.5 py-1.5">Product</th>
                              <th className="px-2 py-1.5 text-right">HH</th>
                              <th className="px-2 py-1.5 text-right">Qty</th>
                              <th className="px-2 py-1.5 text-right">Stock</th>
                              <th className="px-2.5 py-1.5 text-right">Rem.</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {productSummaryList.map((ps) => (
                              <tr
                                key={ps.key}
                                className={ps.is_shortage ? 'bg-rose-50 text-rose-900' : ''}
                              >
                                <td className="px-2.5 py-1.5 font-semibold break-words">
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
                                <td className="px-2 py-1.5 text-right font-bold text-indigo-700">
                                  {ps.draft_hh}
                                </td>
                                <td className="px-2 py-1.5 text-right font-bold">
                                  {ps.draft_qty}
                                </td>
                                <td className="px-2 py-1.5 text-right font-mono">
                                  {ps.warehouse_id ? ps.effective_available : '-'}
                                </td>
                                <td
                                  className={`px-2.5 py-1.5 text-right font-mono font-bold ${
                                    ps.is_shortage ? 'text-rose-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {ps.warehouse_id ? ps.remaining_after : '-'}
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
                      onClick={() => setSaveModalOpen(true)}
                      disabled={saveGroups.length === 0}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 disabled:opacity-40 shadow-sm"
                    >
                      {saveGroups.length > 1
                        ? `Review & Save ${saveGroups.length} Reports (${totalLinesToSave} Lines)`
                        : saveGroups[0]?.distribution_id
                        ? 'Review & Update Saved Report'
                        : 'Review & Save Distribution Report'}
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

              {/* Saved Distribution Reports for Selected Date */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Saved Reports on {reportDate} ({savedDistributions.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchData(reportDate)}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Refresh
                  </button>
                </div>

                {savedDistributions.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">
                    No distribution reports saved yet for {reportDate}.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                    {savedDistributions.map((dist) => {
                      const dItems = savedDistItems.filter(
                        (it) => it.distribution_id === dist.id
                      );
                      const sumQty = dItems.reduce((a, b) => a + (b.quantity || 0), 0);
                      const isLpg = dist.distribution_type.toUpperCase() !== 'NFI';

                      return (
                        <div key={dist.id} className="p-3 space-y-1.5 text-xs hover:bg-slate-50">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded text-white ${
                                    isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                  }`}
                                >
                                  {dist.distribution_type}
                                </span>
                                <span className="font-bold text-slate-900">
                                  {dpNameById(dist.distribution_point_id)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {dItems.length} line(s) • Total Units: <strong>{sumQty}</strong>
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {dist.submitted_at_gmt6 || formatDhakaTime(dist.created_at)}
                                {(dist.edit_count || 0) > 0 && ` • Edits: ${dist.edit_count}`}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDpId(dist.distribution_point_id);
                                  setStreamFilter('ALL');
                                  setDraftInitializedKey('');
                                  showNotice(
                                    'ok',
                                    `Loaded ${dpNameById(dist.distribution_point_id)} into editor.`
                                  );
                                }}
                                className="text-[11px] font-semibold px-2 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                onClick={() => openDeleteDistModal(dist)}
                                className="text-[11px] font-semibold px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                              >
                                Del
                              </button>
                            </div>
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
      </div>

      {/* Interactive Pre-Save Confirmation & Stock Mismatch Warning Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !savingReport && setSaveModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b flex items-start justify-between gap-2 ${
                stockShortages.length > 0
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Confirm Save Daily Distribution Report ({saveGroups.length} Batch
                  {saveGroups.length > 1 ? 'es' : ''})
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isAllDpsMode ? 'All Distribution Points' : selectedDp?.name} • {reportDate}{' '}
                  (GMT+6)
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingReport && setSaveModalOpen(false)}
                className="font-bold text-slate-600 px-2 py-1"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {stockShortages.length > 0 && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 space-y-1.5">
                  <p className="font-extrabold text-sm">⚠ Pre-Save Stock Shortage Warning</p>
                  <p>
                    The following product(s) exceed available warehouse inventory. Verify numbers before proceeding:
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5 font-semibold">
                    {stockShortages.map((s) => (
                      <li key={s.key}>
                        [{s.stream}] {s.product_name} ({s.dp_name}): Draft {s.draft_qty} vs
                        Available {s.effective_available} (Short by {Math.abs(s.remaining_after)})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-slate-500">Operator (Audit):</span>{' '}
                  <strong className="text-slate-900">{operatorName || 'Operator'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Reports to Save:</span>{' '}
                  <strong className="text-slate-900">
                    {saveGroups.length} ({totalLinesToSave} lines)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Total Items HH:</span>{' '}
                  <strong className="text-indigo-700">{totalItemHh}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Total Units:</span>{' '}
                  <strong className="text-emerald-700">{totalDraftQty}</strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-bold text-slate-700">Reports included in this Save:</p>
                <div className="flex flex-wrap gap-1.5">
                  {saveGroups.map((g) => (
                    <span
                      key={`${g.distribution_point_id}_${g.distribution_type}`}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800"
                    >
                      <span
                        className={`mr-1.5 px-1.5 py-0.5 rounded text-[9px] text-white ${
                          g.distribution_type === 'LPG' ? 'bg-indigo-600' : 'bg-emerald-600'
                        }`}
                      >
                        {g.distribution_type}
                      </span>
                      {g.dp_name} ({g.items.length} line{g.items.length > 1 ? 's' : ''})
                      {g.distribution_id ? ' • Update' : ' • New'}
                    </span>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-right">Item HH</th>
                      <th className="px-3 py-2 text-right">Distributed Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {productSummaryList.map((ps) => (
                      <tr key={ps.key}>
                        <td className="px-3 py-1.5 font-semibold">
                          <span
                            className={`inline-block text-[9px] font-extrabold px-1.5 py-0.2 rounded mr-1 text-white ${
                              ps.stream === 'LPG' ? 'bg-indigo-600' : 'bg-emerald-600'
                            }`}
                          >
                            {ps.stream}
                          </span>
                          {ps.product_name}
                          {isAllDpsMode && (
                            <span className="text-[10px] text-slate-400 ml-1">({ps.dp_name})</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-right font-bold text-indigo-700">
                          {ps.draft_hh}
                        </td>
                        <td className="px-3 py-1.5 text-right font-bold">{ps.draft_qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {anyGroupHasWarehouse && (
                <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adjustInventoryOnSave}
                    onChange={(e) => setAdjustInventoryOnSave(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-bold text-amber-950 block">
                      Also deduct/adjust warehouse inventory stock automatically
                    </span>
                    <span className="text-[11px] text-amber-800">
                      Leave unchecked if a database trigger or separate stock workflow already deducts inventory.
                    </span>
                  </div>
                </label>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                disabled={savingReport}
                className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300 bg-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveReport}
                disabled={savingReport}
                className={`text-xs font-bold px-4 py-2 rounded-lg text-white disabled:opacity-50 ${
                  stockShortages.length > 0
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {savingReport
                  ? 'Saving...'
                  : stockShortages.length > 0
                  ? 'Save Anyway (Acknowledge Shortage)'
                  : `Confirm & Save (${saveGroups.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Master-Password Protected Delete Modal for Saved Distribution */}
      {deleteDistTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !deleteSubmitting && setDeleteDistTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-100 flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                  {deleteStep === 1 ? 'Step 1: Master Password' : 'Step 2: Final Confirmation'}
                </span>
                <h3 className="text-base font-bold text-rose-950 mt-1">
                  Delete Saved Distribution Report
                </h3>
                <p className="text-xs text-rose-800 mt-0.5">
                  {dpNameById(deleteDistTarget.distribution_point_id)} (
                  {deleteDistTarget.distribution_type}) • {deleteDistTarget.distribution_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !deleteSubmitting && setDeleteDistTarget(null)}
                className="text-rose-700 font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>

            {deleteStep === 1 ? (
              <form onSubmit={handleVerifyDeletePass} className="p-5 space-y-3">
                <input
                  type="password"
                  value={deletePassInput}
                  onChange={(e) => setDeletePassInput(e.target.value)}
                  placeholder="Enter master password..."
                  autoFocus
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                {deleteError && <p className="text-xs text-rose-600 font-semibold">{deleteError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteDistTarget(null)}
                    className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteSubmitting}
                    className="text-xs font-bold px-4 py-2 rounded-lg bg-slate-900 text-white disabled:opacity-50"
                  >
                    {deleteSubmitting ? 'Verifying...' : 'Verify & Continue ->'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-5 space-y-3 text-xs">
                {deleteDistTarget.warehouse_id && (
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteRestoreInv}
                      onChange={(e) => setDeleteRestoreInv(e.target.checked)}
                    />
                    Also restore deleted quantities back to warehouse inventory
                  </label>
                )}
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
                  <p>
                    Type{' '}
                    <code className="px-1.5 py-0.5 rounded bg-white border border-rose-300">
                      DELETE
                    </code>{' '}
                    below to confirm:
                  </p>
                  <input
                    type="text"
                    value={deleteTyped}
                    onChange={(e) => setDeleteTyped(e.target.value)}
                    placeholder="Type DELETE..."
                    autoFocus
                    className="w-full px-3 py-1.5 text-sm border border-rose-300 rounded-lg bg-white"
                  />
                </div>
                {deleteError && <p className="text-xs text-rose-600 font-semibold">{deleteError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteDistTarget(null)}
                    disabled={deleteSubmitting}
                    className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteDist}
                    disabled={deleteSubmitting || deleteTyped.trim().toUpperCase() !== 'DELETE'}
                    className="text-xs font-bold px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40"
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