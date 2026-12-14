import { normalizeManifestKey } from './engine';
import {
  SharedDraftProductLine,
  SharedHhCalcMode,
} from '@/app/automation/dp-daily-report/components/ManifestDraftCard';

export interface V2DailyItemLine {
  raw_column: string;
  normalized_key?: string;
  product_id: string | null;
  product_name: string;
  product_code?: string | null;
  qty: number;
  item_hh: number;
  routing_source: string;
}

export interface V2DailyResultRow {
  id: string;
  record_status: 'FINAL' | 'TEST';
  source_type: 'LIVE_SCAN' | 'FILE_UPLOAD' | 'SUMMARY_SYNC' | string;
  report_category: string;
  manifest_id: string | null;
  manifest_name: string;
  distribution_point_id: string | null;
  report_name: string;
  report_date: string;
  total_hh: number;
  total_qty: number;
  unmapped_count: number;
  total_check_status: string;
  item_lines: V2DailyItemLine[];
  source_file_name: string | null;
  updated_at: string;
  finalized_at: string | null;
}

export interface ManifestMatchInput {
  id: string;
  title: string;
  portal_manifest_name: string | null;
}

export interface ManifestRuleInput {
  product_id: string;
  qty_per_hh: number;
  report_column_header: string | null;
}

function computeAutoHhFromLines(mode: SharedHhCalcMode, lines: SharedDraftProductLine[]): string {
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

/**
 * Find the best matching GDT V2 Daily Store record for a manifest on a given date.
 * Priority: FINAL > TEST, then newest updated_at / finalized_at.
 */
export function findBestV2DailyResult(
  v2Source: V2DailyResultRow[],
  reportDate: string,
  manifest: ManifestMatchInput
): V2DailyResultRow | undefined {
  if (!Array.isArray(v2Source) || v2Source.length === 0 || !reportDate) return undefined;
  const cleanDate = String(reportDate).split('T')[0];

  const targetKeys = new Set<string>();
  const normPortal = normalizeManifestKey(manifest.portal_manifest_name);
  const normTitle = normalizeManifestKey(manifest.title);
  if (normPortal) targetKeys.add(normPortal);
  if (normTitle) targetKeys.add(normTitle);

  const matches = v2Source.filter((r) => {
    const rDate = String(r.report_date || '').split('T')[0];
    if (rDate !== cleanDate) return false;
    if (r.report_category === 'details_beneficiary') return false;
    if (r.manifest_id && r.manifest_id === manifest.id) return true;
    const rNorm = normalizeManifestKey(r.manifest_name);
    return Boolean(rNorm && targetKeys.has(rNorm));
  });

  if (matches.length === 0) return undefined;

  matches.sort((a, b) => {
    const statusScoreA = a.record_status === 'FINAL' ? 2 : 1;
    const statusScoreB = b.record_status === 'FINAL' ? 2 : 1;
    if (statusScoreA !== statusScoreB) return statusScoreB - statusScoreA;
    const tA = new Date(a.finalized_at || a.updated_at || 0).getTime();
    const tB = new Date(b.finalized_at || b.updated_at || 0).getTime();
    return tB - tA;
  });

  return matches[0];
}

/**
 * Build ready-to-render DraftProductLines directly by `product_id` from a GDT V2 Daily Store row.
 * Preserves existing manifest item order and automatically appends any extra mapped V2 items.
 */
export function extractAutoLinesFromV2Result(params: {
  v2Res: V2DailyResultRow;
  manifestId: string;
  hhMode: SharedHhCalcMode;
  rules: ManifestRuleInput[];
  existingLines?: SharedDraftProductLine[];
}): {
  productLines: SharedDraftProductLine[];
  totalHh: string;
  rawPreview: string;
  hasData: boolean;
  totalQty: number;
  v2Status: 'FINAL' | 'TEST';
  syncedAt: string | null;
} {
  const { v2Res, manifestId, hhMode, rules, existingLines } = params;
  const v2Lines = Array.isArray(v2Res.item_lines) ? v2Res.item_lines : [];

  const byProductId = new Map<string, { qty: number; item_hh: number; label: string }>();
  for (const it of v2Lines) {
    const pid = it.product_id ? String(it.product_id).trim() : '';
    if (!pid) continue;
    const cur = byProductId.get(pid) || {
      qty: 0,
      item_hh: 0,
      label: it.product_name || it.raw_column || 'Item',
    };
    cur.qty += Math.round(Number(it.qty) || 0);
    cur.item_hh = Math.max(cur.item_hh, Math.round(Number(it.item_hh) || 0));
    byProductId.set(pid, cur);
  }

  const usedProductIds = new Set<string>();
  let productLines: SharedDraftProductLine[] = [];

  if (existingLines && existingLines.length > 0) {
    productLines = existingLines.map((pl) => {
      if (pl.product_id) usedProductIds.add(pl.product_id);
      const hit = pl.product_id ? byProductId.get(pl.product_id) : undefined;
      if (!hit) return pl;
      const nextHh = pl.hh_manually_edited ? pl.item_hh : hit.item_hh || hit.qty;
      return {
        ...pl,
        quantity: hit.qty,
        item_hh: nextHh,
        hh_manually_edited: pl.hh_manually_edited ? true : nextHh !== hit.qty,
      };
    });
  } else {
    productLines = rules.map((r, idx) => {
      usedProductIds.add(r.product_id);
      const hit = byProductId.get(r.product_id);
      const qty = hit ? hit.qty : 0;
      const itemHh = hit ? hit.item_hh || qty : 0;
      return {
        key: `${manifestId}_${r.product_id}_${idx}`,
        product_id: r.product_id,
        qty_per_hh: Number(r.qty_per_hh) || 1,
        report_column_header: r.report_column_header || '',
        quantity: qty,
        item_hh: itemHh,
        hh_manually_edited: qty > 0 && itemHh !== qty,
      };
    });
  }

  // Append any extra mapped V2 products not yet listed in dp-manifest rules (e.g. Combined Links / new sizes)
  let extraIdx = 0;
  for (const [pid, hit] of byProductId.entries()) {
    if (usedProductIds.has(pid) || (hit.qty <= 0 && hit.item_hh <= 0)) continue;
    usedProductIds.add(pid);
    productLines.push({
      key: `${manifestId}_v2_${pid}_${extraIdx++}`,
      product_id: pid,
      qty_per_hh: 1,
      report_column_header: '',
      quantity: hit.qty,
      item_hh: hit.item_hh || hit.qty,
      hh_manually_edited: hit.item_hh > 0 && hit.item_hh !== hit.qty,
    });
  }

  const totalQty = productLines.reduce((s, pl) => s + (Number(pl.quantity) || 0), 0);
  const hasData = totalQty > 0 || Number(v2Res.total_hh || 0) > 0;

  let totalHh = '';
  if (hasData) {
    if (Number(v2Res.total_hh) > 0) {
      totalHh = String(Math.round(Number(v2Res.total_hh)));
    } else {
      totalHh = computeAutoHhFromLines(hhMode, productLines);
    }
  }

  const previewParts = v2Lines
    .filter((it) => Number(it.qty) > 0)
    .map((it) => `${it.raw_column || it.product_name}: ${it.qty}`);

  const rawPreview =
    previewParts.length > 0
      ? previewParts.join(' | ')
      : hasData
      ? `Total Qty: ${totalQty}`
      : 'GDT V2 recorded 0 rows for this date.';

  return {
    productLines,
    totalHh,
    rawPreview,
    hasData,
    totalQty,
    v2Status: v2Res.record_status === 'FINAL' ? 'FINAL' : 'TEST',
    syncedAt: v2Res.finalized_at || v2Res.updated_at || null,
  };
}