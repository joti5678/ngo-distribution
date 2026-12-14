import * as XLSX from 'xlsx';
import {
  CubeColumnRole,
  ExtractedTableGrid,
  GdtStrategyRecord,
  ManifestHhCalcMode,
  MasterManifestRef,
  ParsedDayRecord,
  ParsedItemLine,
  ParsedSheetResult,
  PlannedSummaryLine,
  ProductRef,
  ProductRouteRecord,
  ProductSuggestion,
  StrategyColumnCube,
  StrategyExecutionOutput,
  StrategyScope,
} from './types';

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function resolveManifestHhCalcMode(m?: MasterManifestRef | null): ManifestHhCalcMode {
  const eff = m?.effective_hh_calc_mode || m?.hh_calc_mode;
  if (eff === 'max_item_hh' || eff === 'sum_item_hh' || eff === 'manual_required') {
    return eff;
  }
  return 'sum_item_hh';
}

/** Normalize header/column names case-insensitively without punctuation noise */
export function normalizeColumnKey(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize unit aliases for fuzzy product matching */
function expandMatchText(raw: string | null | undefined): string {
  return normalizeColumnKey(raw)
    .replace(/\b0+(\d)/g, '$1')
    .replace(/(\d+(?:\.\d+)?)\s*(?:liters?|litres?|lit|l)\b/g, '$1l')
    .replace(/\bsand\s*bags?\b/g, 'sandbag')
    .replace(/\bclamps?\b/g, 'clamp')
    .replace(/\blighters?\b/g, 'lighter')
    .replace(/\bcookers?\b/g, 'cooker')
    .replace(/\bstoves?\b/g, 'stove')
    .replace(/\bblankets?\b/g, 'blanket')
    .replace(/\bmats?\b/g, 'mat')
    .replace(/\bnets?\b/g, 'net')
    .replace(/\blamps?\b/g, 'lamp')
    .replace(/\bkits?\b/g, 'kit');
}

/** Suggest best matching Warehouse Products for a GDT Column Header */
export function suggestProductsForColumn(params: {
  rawColumnHeader: string;
  products: ProductRef[];
  priorityProductIds?: string[];
  limit?: number;
}): ProductSuggestion[] {
  const { rawColumnHeader, products, priorityProductIds = [], limit = 6 } = params;
  const prioritySet = new Set(priorityProductIds.map((id) => String(id)));

  const colExpanded = expandMatchText(rawColumnHeader);
  const colTokens = colExpanded.split(' ').filter((t) => t.length >= 2);
  const sizeTokens = colTokens.filter((t) => /^\d+(?:\.\d+)?l$/.test(t));

  const scored: ProductSuggestion[] = [];

  for (const prod of products) {
    const isPriority = prioritySet.has(String(prod.id));
    const prodExpanded = expandMatchText(prod.name);
    const prodTokens = new Set(prodExpanded.split(' ').filter((t) => t.length >= 2));

    let nameScore = 0;

    if (colExpanded && prodExpanded === colExpanded) {
      nameScore += 85;
    } else if (colExpanded && prodExpanded.includes(colExpanded)) {
      nameScore += 55;
    } else if (colExpanded && colExpanded.includes(prodExpanded) && prodExpanded.length >= 4) {
      nameScore += 45;
    }

    if (sizeTokens.length > 0) {
      const sizeHit = sizeTokens.some((st) => prodTokens.has(st) || prodExpanded.includes(st));
      if (sizeHit) nameScore += 65;
      else nameScore -= 25;
    }

    let tokenHits = 0;
    for (const ct of colTokens) {
      if (prodTokens.has(ct) || (ct.length >= 4 && prodExpanded.includes(ct))) {
        tokenHits++;
      }
    }
    if (colTokens.length > 0 && tokenHits > 0) {
      nameScore += Math.round((tokenHits / colTokens.length) * 40);
    }

    const totalScore = (isPriority ? 30 : 0) + nameScore;
    if (isPriority || nameScore >= 25) {
      const reason: ProductSuggestion['reason'] =
        isPriority && nameScore >= 25
          ? 'Manifest + Name'
          : isPriority
          ? 'Manifest Default'
          : 'Name Match';
      scored.push({ product: prod, score: totalScore, reason });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));
  return scored.slice(0, limit);
}

/** Normalize manifest names tolerating Camp-04 Ext / Camp-04Ext / Camp-4X / spacing differences */
export function normalizeManifestKey(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/camp[\s_-]*0?4[\s_-]*ext/g, 'camp04ext')
    .replace(/camp[\s_-]*4x/g, 'camp04ext')
    .replace(/[^a-z0-9]+/g, '');
}

/** Extract manifest creation date from trailing YYYYMMDD */
export function extractManifestCreationDate(manifestName: string | null | undefined): string | null {
  const s = String(manifestName || '').trim();
  const match = s.match(/(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:$|[^0-9])/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/** Parse Excel Date, serial number, ISO, DD MMM YYYY, or MM/DD/YYYY into YYYY-MM-DD */
export function parseFlexibleDateToIso(raw: any): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const safe = new Date(raw.getTime() + 12 * 3600 * 1000);
    const y = safe.getUTCFullYear();
    const m = String(safe.getUTCMonth() + 1).padStart(2, '0');
    const d = String(safe.getUTCDate()).padStart(2, '0');
    if (y >= 2000 && y <= 2100) return `${y}-${m}-${d}`;
    return null;
  }

  if (typeof raw === 'number' && raw > 35000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y >= 2000) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  const clean = String(raw).replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  const iso = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  const dmyText = clean.match(/^(\d{1,2})[\s.-]+([A-Za-z]{3,9})[\s,.-]+(\d{2,4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const month = MONTH_MAP[dmyText[2].toLowerCase()];
    let year = Number(dmyText[3]);
    if (year < 100) year += 2000;
    if (month && day >= 1 && day <= 31 && year >= 2000) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const mdyText = clean.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyText) {
    const month = MONTH_MAP[mdyText[1].toLowerCase()];
    const day = Number(mdyText[2]);
    const year = Number(mdyText[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const slash = clean.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const y = Number(slash[3]);
    if (a > 12) {
      return `${y}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    }
    return `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
  }

  return null;
}

export function parseNumericCell(val: any): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const clean = String(val ?? '')
    .replace(/,/g, '')
    .replace(/%$/, '')
    .trim();
  if (!clean) return 0;
  const n = Number(clean);
  return Number.isFinite(n) ? n : 0;
}

function isTotalRowLabel(val: string): boolean {
  const k = normalizeColumnKey(val);
  return k === 'total' || k === 'grand total' || k === 'sub total' || k === 'subtotal';
}

function looksLikeHeaderRow(cells: string[]): boolean {
  const nonEmpty = cells.map((c) => c.trim()).filter(Boolean);
  if (nonEmpty.length < 2) return false;
  if (isTotalRowLabel(nonEmpty[0])) return false;

  const normCells = nonEmpty.map(normalizeColumnKey);
  const joined = normCells.join(' | ');

  if (
    joined.includes('distribution date') ||
    joined.includes('manifest name') ||
    joined.includes('of hhs') ||
    joined.includes('hhs') ||
    (joined.includes('item') && (joined.includes('planned') || joined.includes('served'))) ||
    (joined.includes('assistance sub') && joined.includes('entitlement'))
  ) {
    return true;
  }

  const isMetadataDatePair =
    nonEmpty.length === 2 &&
    normCells[0] === 'date' &&
    Boolean(parseFlexibleDateToIso(nonEmpty[1]));
  if (normCells.includes('date') && !isMetadataDatePair) {
    return true;
  }

  const hasTrailingTotalHeader = normCells
    .slice(1)
    .some((c) => c === 'total' || c === 'grand total');
  if (hasTrailingTotalHeader && !parseFlexibleDateToIso(nonEmpty[0])) {
    return true;
  }

  return false;
}

function buildAlignedTableFromGrid(
  grid: string[][],
  headerRowIdx: number,
  endRowIdx: number,
  sectionTitle: string
): ExtractedTableGrid | null {
  const headerRaw = grid[headerRowIdx] || [];
  const activeColIndices: number[] = [];

  for (let c = 0; c < headerRaw.length; c++) {
    if ((headerRaw[c] || '').trim() !== '') {
      activeColIndices.push(c);
    }
  }
  if (activeColIndices.length < 2) return null;

  const headers = activeColIndices.map((c) => headerRaw[c].trim());
  const dataRows: string[][] = [];
  let totalRow: string[] | null = null;

  for (let r = headerRowIdx + 1; r <= endRowIdx; r++) {
    const rawRow = grid[r] || [];
    const aligned = activeColIndices.map((c, idx) => {
      const direct = (rawRow[c] || '').trim();
      if (direct !== '') return direct;
      const nextCol = idx + 1 < activeColIndices.length ? activeColIndices[idx + 1] : rawRow.length;
      for (let sub = c + 1; sub < nextCol; sub++) {
        const subVal = (rawRow[sub] || '').trim();
        if (subVal !== '') return subVal;
      }
      return '';
    });

    const hasAnyValue = aligned.some((v) => v !== '');
    if (!hasAnyValue) continue;

    if (isTotalRowLabel(aligned[0]) || aligned.slice(0, 2).some(isTotalRowLabel)) {
      totalRow = aligned;
      break;
    }

    dataRows.push(aligned);
  }

  return {
    sectionTitle,
    headers,
    dataRows,
    totalRow,
  };
}

export function parseRawGridToSheetResult(
  grid: string[][],
  sheetName: string,
  fallbackManifestName = ''
): ParsedSheetResult {
  let reportTitle = '';
  let manifestName = '';
  let beginDate: string | null = null;
  let endDate: string | null = null;
  let singleDate: string | null = null;
  let periodRaw = '';

  const headerIndices: { rowIdx: number; sectionTitle: string }[] = [];
  let lastSectionBanner = '';

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    const nonEmpty = row.map((v) => v.trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;

    if (r <= 2 && !reportTitle && nonEmpty.length === 1 && nonEmpty[0].length >= 8) {
      reportTitle = nonEmpty[0];
      continue;
    }

    if (r <= 12 && nonEmpty.length >= 2) {
      let consumedMetaRow = false;
      for (let i = 0; i < nonEmpty.length - 1; i++) {
        const k = normalizeColumnKey(nonEmpty[i]);
        const v = nonEmpty[i + 1];
        if (k === 'manifest name' && !manifestName) {
          manifestName = v;
          consumedMetaRow = true;
        } else if (k === 'begin date' && !beginDate) {
          const parsed = parseFlexibleDateToIso(v);
          if (parsed) {
            beginDate = parsed;
            consumedMetaRow = true;
          }
        } else if (k === 'end date' && !endDate) {
          const parsed = parseFlexibleDateToIso(v);
          if (parsed) {
            endDate = parsed;
            consumedMetaRow = true;
          }
        } else if (k === 'date' && !singleDate && nonEmpty.length === 2) {
          const parsed = parseFlexibleDateToIso(v);
          if (parsed) {
            singleDate = parsed;
            consumedMetaRow = true;
          }
        } else if (k === 'distribution period' && !periodRaw) {
          periodRaw = v;
          const parts = v.split(/\bto\b|-/i).map((p) => p.trim());
          if (parts.length >= 2) {
            beginDate = beginDate || parseFlexibleDateToIso(parts[0]);
            endDate = endDate || parseFlexibleDateToIso(parts[1]);
          }
          consumedMetaRow = true;
        }
      }
      if (consumedMetaRow) continue;
    }

    if (nonEmpty.length === 1) {
      const txt = nonEmpty[0];
      if (
        txt.toLowerCase().includes('summary') ||
        txt.toLowerCase().includes('distribution')
      ) {
        lastSectionBanner = txt;
      }
      continue;
    }

    if (looksLikeHeaderRow(row)) {
      headerIndices.push({
        rowIdx: r,
        sectionTitle: lastSectionBanner || `Table ${headerIndices.length + 1}`,
      });
    }
  }

  const allTables: ExtractedTableGrid[] = [];
  for (let i = 0; i < headerIndices.length; i++) {
    const start = headerIndices[i].rowIdx;
    const end =
      i + 1 < headerIndices.length ? headerIndices[i + 1].rowIdx - 1 : grid.length - 1;
    const tbl = buildAlignedTableFromGrid(grid, start, end, headerIndices[i].sectionTitle);
    if (tbl) allTables.push(tbl);
  }

  let summaryTable: ExtractedTableGrid | null = null;
  let mainTable: ExtractedTableGrid | null = null;

  for (const tbl of allTables) {
    const hdrJoined = tbl.headers.map(normalizeColumnKey).join(' | ');
    const isPlannedSummary =
      hdrJoined.includes('planned') ||
      hdrJoined.includes('entitlement') ||
      hdrJoined.includes('remaning') ||
      hdrJoined.includes('remaining');
    if (isPlannedSummary && !summaryTable) {
      summaryTable = tbl;
    } else {
      mainTable = tbl;
    }
  }

  if (!mainTable && allTables.length > 0) {
    mainTable = allTables[allTables.length - 1];
  }

  const finalManifestName =
    manifestName ||
    fallbackManifestName.replace(/\.(xlsx|xls|pdf|docx)$/i, '').trim();

  const lowerTitle = reportTitle.toLowerCase();
  const isSummaryScope: StrategyScope =
    lowerTitle.includes('monthly') ||
    lowerTitle.includes('summary report') ||
    Boolean(summaryTable) ||
    Boolean(periodRaw) ||
    Boolean(beginDate && endDate && beginDate !== endDate)
      ? 'SUMMARY'
      : 'DAILY';

  return {
    sheetName,
    isPrimaryCandidate: false,
    rowCount: grid.length,
    reportTitle: reportTitle || 'GDT Report',
    manifestName: finalManifestName,
    manifestCreatedDate: extractManifestCreationDate(finalManifestName),
    beginDate: beginDate || singleDate,
    endDate: endDate || singleDate,
    singleDate,
    periodRaw,
    detectedScope: isSummaryScope,
    summaryTable,
    mainTable,
    allTables,
  };
}

export function parseExcelWorkbookBuffer(
  buffer: ArrayBuffer,
  fileName = ''
): ParsedSheetResult[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const results: ParsedSheetResult[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws['!ref']) continue;

    const range = XLSX.utils.decode_range(ws['!ref']);
    const rowCount = range.e.r + 1;
    const colCount = range.e.c + 1;

    const grid: string[][] = Array.from({ length: rowCount }, () =>
      Array.from({ length: colCount }, () => '')
    );

    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (!cell || cell.v === null || cell.v === undefined) continue;

        if (cell.v instanceof Date) {
          grid[r][c] = parseFlexibleDateToIso(cell.v) || String(cell.w || '');
        } else if (
          cell.t === 'n' &&
          cell.w &&
          /[A-Za-z]{3}\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4}/.test(cell.w)
        ) {
          grid[r][c] = parseFlexibleDateToIso(cell.w) || String(cell.w);
        } else {
          grid[r][c] = String(cell.v).replace(/\s+/g, ' ').trim();
        }
      }
    }

    const merges = ws['!merges'] || [];
    for (const m of merges) {
      const topLeftVal = (grid[m.s.r]?.[m.s.c] || '').trim();
      if (!topLeftVal) continue;
      if (m.e.r > m.s.r) {
        for (let r = m.s.r + 1; r <= m.e.r; r++) {
          if (!grid[r][m.s.c]) {
            grid[r][m.s.c] = topLeftVal;
          }
        }
      }
    }

    results.push(parseRawGridToSheetResult(grid, sheetName, fileName));
  }

  if (results.length > 0) {
    let primaryIdx = 0;
    let bestScore = -1;
    results.forEach((res, idx) => {
      const isUuidLike = /^[0-9a-f-]{16,}$/i.test(res.sheetName.trim());
      const score = (isUuidLike ? 10000 : 0) + res.rowCount;
      if (score > bestScore) {
        bestScore = score;
        primaryIdx = idx;
      }
    });
    results[primaryIdx].isPrimaryCandidate = true;
  }

  return results;
}

export function matchMasterManifest(
  rawManifestName: string,
  manifests: MasterManifestRef[]
): MasterManifestRef | null {
  const cleanRaw = String(rawManifestName || '').trim().toLowerCase();
  if (!cleanRaw) return null;

  const exact = manifests.find(
    (m) =>
      String(m.portal_manifest_name || '').trim().toLowerCase() === cleanRaw ||
      String(m.title || '').trim().toLowerCase() === cleanRaw
  );
  if (exact) return exact;

  const normRaw = normalizeManifestKey(rawManifestName);
  if (!normRaw) return null;

  const normMatch = manifests.find(
    (m) =>
      normalizeManifestKey(m.portal_manifest_name) === normRaw ||
      normalizeManifestKey(m.title) === normRaw
  );
  return normMatch || null;
}

/**
 * Auto-detect best matching strategy.
 * Prioritizes direct dp-manifests Manifest Type link first, and prevents generic report titles
 * from matching unrelated manifests when manifest keywords and required headers do not match.
 */
export function detectBestStrategy(
  sheet: ParsedSheetResult,
  strategies: GdtStrategyRecord[],
  forcedScope?: StrategyScope,
  matchedManifest?: MasterManifestRef | null
): GdtStrategyRecord | null {
  const scope = forcedScope || sheet.detectedScope;
  const active = strategies
    .filter((s) => s.is_active && s.strategy_scope === scope)
    .sort((a, b) => a.priority - b.priority);

  if (active.length === 0) return null;

  const titleLower = (sheet.reportTitle || '').toLowerCase();
  const manifestLower = (sheet.manifestName || '').toLowerCase();
  const manifestTypeLower = String(matchedManifest?.manifest_type || '').trim().toLowerCase();
  const headerKeys = new Set(
    (sheet.mainTable?.headers || []).map((h) => normalizeColumnKey(h))
  );

  let best: GdtStrategyRecord | null = null;
  let bestScore = 0;

  for (const st of active) {
    let score = 0;
    let typeMatched = false;
    let manifestKwMatched = false;

    if (manifestTypeLower && Array.isArray(st.linked_manifest_types)) {
      const linkedHit = st.linked_manifest_types.some(
        (t) => String(t || '').trim().toLowerCase() === manifestTypeLower
      );
      if (linkedHit) {
        score += 100;
        typeMatched = true;
      }
    }

    for (const kw of st.report_title_keywords || []) {
      const k = kw.trim().toLowerCase();
      if (k && titleLower.includes(k)) score += 20;
    }

    for (const kw of st.manifest_name_keywords || []) {
      const k = kw.trim().toLowerCase();
      if (k && manifestLower.includes(k)) {
        score += 30;
        manifestKwMatched = true;
      }
    }

    const reqHeaders = (st.required_headers || []).map(normalizeColumnKey).filter(Boolean);
    let headerMatchedCount = 0;
    if (reqHeaders.length > 0) {
      headerMatchedCount = reqHeaders.filter((rh) => headerKeys.has(rh)).length;
      if (headerMatchedCount === reqHeaders.length) score += 45;
      else if (headerMatchedCount > 0) {
        score += Math.round((headerMatchedCount / reqHeaders.length) * 25);
      }
    }

    if (!typeMatched && !manifestKwMatched && reqHeaders.length > 0 && headerMatchedCount === 0) {
      continue;
    }
    if (
      !typeMatched &&
      !manifestKwMatched &&
      (st.manifest_name_keywords || []).length > 0 &&
      headerMatchedCount < reqHeaders.length
    ) {
      continue;
    }

    if (score > bestScore) {
      bestScore = score;
      best = st;
    }
  }

  return bestScore >= 20 ? best : null;
}

export function inferColumnRole(header: string): CubeColumnRole {
  const k = normalizeColumnKey(header);
  if (!k) return 'IGNORE';
  if (k.includes('date')) return 'DATE';
  if (k === 'manifest name' || k.includes('manifest')) return 'MANIFEST_NAME';
  if (k.includes('hh') || k.includes('household')) return 'HH_COUNT';
  if (
    k === 'legal status' ||
    k === 'total' ||
    k === 'grand total' ||
    k === 'sl' ||
    k === 'remarks' ||
    k.includes('status')
  ) {
    return 'IGNORE';
  }
  return 'PRODUCT_QTY';
}

export function executeStrategyOnSheet(params: {
  sheet: ParsedSheetResult;
  strategy: GdtStrategyRecord | null;
  overrideCubes?: StrategyColumnCube[];
  routes: ProductRouteRecord[];
  manifests: MasterManifestRef[];
  products: ProductRef[];
  fallbackDate?: string | null;
}): StrategyExecutionOutput {
  const { sheet, strategy, overrideCubes, routes, manifests, products, fallbackDate } = params;

  const productById: Record<string, ProductRef> = {};
  for (const p of products) productById[p.id] = p;

  const mainTbl = sheet.mainTable;
  const headers = mainTbl?.headers || [];
  const allCubes = overrideCubes || strategy?.column_cubes || [];

  const headerCubes = allCubes.filter((c) => c.role !== 'PRODUCT_LINK');
  const combinedLinks = allCubes.filter((c) => c.role === 'PRODUCT_LINK' && c.product_id);

  const cubeByNormKey: Record<string, StrategyColumnCube> = {};
  for (const c of headerCubes) {
    const k = normalizeColumnKey(c.header);
    if (k) cubeByNormKey[k] = c;
  }

  const linkedSourceColKeys = new Set<string>();
  for (const lk of combinedLinks) {
    if ((lk.source_type || 'COLUMN') === 'COLUMN' && lk.source_ref) {
      linkedSourceColKeys.add(normalizeColumnKey(lk.source_ref));
    }
  }

  const topManifestNorm = normalizeManifestKey(sheet.manifestName);
  const columnRoles: Record<string, CubeColumnRole> = {};
  headers.forEach((h) => {
    const k = normalizeColumnKey(h);
    const assigned = cubeByNormKey[k]?.role;
    if (assigned && assigned !== 'PRODUCT_LINK') {
      columnRoles[h] = assigned;
    } else if (topManifestNorm && normalizeManifestKey(h) === topManifestNorm) {
      columnRoles[h] = 'PRODUCT_QTY';
    } else {
      columnRoles[h] = inferColumnRole(h);
    }
  });

  const hhRule = strategy?.hh_rule_mode || 'item_row_hh';
  const isQtyBasedHhRule =
    hhRule === 'from_manifest_rule' ||
    hhRule === 'match_qty_sum' ||
    hhRule === 'match_qty_max';

  const forwardFillDates = strategy ? strategy.forward_fill_dates : true;
  const isMultiManifest =
    Boolean(strategy?.multi_manifest_mode) ||
    headers.some((h) => columnRoles[h] === 'MANIFEST_NAME');

  const topManifestMatch = matchMasterManifest(sheet.manifestName, manifests);

  const resolveProductRoute = (
    rawColHeader: string,
    manifestObj: MasterManifestRef | null
  ): {
    product_id: string | null;
    product_name: string;
    product_code: string | null;
    qty_multiplier: number;
    routing_source: ParsedItemLine['routing_source'];
  } => {
    const normCol = normalizeColumnKey(rawColHeader);

    if (manifestObj) {
      const mOverride = routes.find(
        (r) =>
          r.is_active &&
          r.route_scope === 'MANIFEST_OVERRIDE' &&
          r.manifest_id === manifestObj.id &&
          r.normalized_column_key === normCol
      );
      if (mOverride && productById[mOverride.product_id]) {
        const p = productById[mOverride.product_id];
        return {
          product_id: p.id,
          product_name: p.name,
          product_code: p.code || null,
          qty_multiplier: Number(mOverride.qty_multiplier) || 1,
          routing_source: 'MANIFEST_OVERRIDE',
        };
      }
    }

    const cubeDraft = cubeByNormKey[normCol];
    if (cubeDraft?.product_id && productById[cubeDraft.product_id]) {
      const p = productById[cubeDraft.product_id];
      return {
        product_id: p.id,
        product_name: p.name,
        product_code: p.code || null,
        qty_multiplier: Number(cubeDraft.qty_multiplier) || 1,
        routing_source: 'STRATEGY_DEFAULT',
      };
    }

    if (strategy) {
      const sDefault = routes.find(
        (r) =>
          r.is_active &&
          r.route_scope === 'STRATEGY_DEFAULT' &&
          r.strategy_id === strategy.id &&
          r.normalized_column_key === normCol
      );
      if (sDefault && productById[sDefault.product_id]) {
        const p = productById[sDefault.product_id];
        return {
          product_id: p.id,
          product_name: p.name,
          product_code: p.code || null,
          qty_multiplier: Number(sDefault.qty_multiplier) || 1,
          routing_source: 'STRATEGY_DEFAULT',
        };
      }
    }

    if (manifestObj && Array.isArray(manifestObj.items) && manifestObj.items.length > 0) {
      const colMatched = manifestObj.items.find(
        (it) =>
          it.report_column_header &&
          normalizeColumnKey(it.report_column_header) === normCol
      );
      if (colMatched && productById[colMatched.product_id]) {
        const p = productById[colMatched.product_id];
        return {
          product_id: p.id,
          product_name: p.name,
          product_code: p.code || null,
          qty_multiplier: Number(colMatched.qty_per_hh) || 1,
          routing_source: 'DP_MANIFEST_ITEM',
        };
      }

      const productColCount = headers.filter((h) => columnRoles[h] === 'PRODUCT_QTY').length;
      if (productColCount === 1 && manifestObj.items.length === 1) {
        const onlyItem = manifestObj.items[0];
        if (productById[onlyItem.product_id]) {
          const p = productById[onlyItem.product_id];
          return {
            product_id: p.id,
            product_name: p.name,
            product_code: p.code || null,
            qty_multiplier: Number(onlyItem.qty_per_hh) || 1,
            routing_source: 'DP_MANIFEST_ITEM',
          };
        }
      }
    }

    return {
      product_id: null,
      product_name: rawColHeader,
      product_code: null,
      qty_multiplier: 1,
      routing_source: 'UNMAPPED',
    };
  };

  const plannedSummary: PlannedSummaryLine[] = [];
  if (sheet.summaryTable) {
    const sHdrs = sheet.summaryTable.headers.map(normalizeColumnKey);
    const itemCol = Math.max(
      0,
      sHdrs.findIndex((h) => h.includes('item') || h.includes('assistance'))
    );
    const planCol = sHdrs.findIndex((h) => h.includes('planned') || h.includes('entitlement'));
    const servCol = sHdrs.findIndex(
      (h) => (h.includes('served') && !h.includes('%')) || h.includes('delivered')
    );
    const pendCol = sHdrs.findIndex(
      (h) => h.includes('pending') || h.includes('remaning') || h.includes('remaining')
    );
    const pctCol = sHdrs.findIndex((h) => h.includes('%'));

    for (const row of sheet.summaryTable.dataRows) {
      const rawItem = (row[itemCol] || '').trim();
      if (!rawItem) continue;
      plannedSummary.push({
        raw_item: rawItem,
        planned_qty: planCol >= 0 ? parseNumericCell(row[planCol]) : 0,
        served_qty: servCol >= 0 ? parseNumericCell(row[servCol]) : 0,
        pending_qty: pendCol >= 0 ? parseNumericCell(row[pendCol]) : 0,
        served_pct: pctCol >= 0 ? parseNumericCell(row[pctCol]) : null,
      });
    }
  }

  const dateColIdx = headers.findIndex((h) => columnRoles[h] === 'DATE');
  const hhColIdx = headers.findIndex((h) => columnRoles[h] === 'HH_COUNT');
  const manifestColIdx = headers.findIndex((h) => columnRoles[h] === 'MANIFEST_NAME');
  const productColIndices = headers
    .map((h, idx) => ({ h, idx }))
    .filter((x) => columnRoles[x.h] === 'PRODUCT_QTY');

  const groupMap: Record<
    string,
    {
      report_date: string;
      manifest_name: string;
      manifestObj: MasterManifestRef | null;
      rowHhs: number[];
      itemAcc: Record<string, { rawCol: string; qty: number; hh: number }>;
    }
  > = {};
  const groupOrder: string[] = [];

  const cleanFallback = (fallbackDate || '').trim();
  let lastSeenDate = sheet.singleDate || sheet.endDate || sheet.beginDate || cleanFallback || '';

  for (const row of mainTbl?.dataRows || []) {
    let rowDate =
      dateColIdx >= 0 ? parseFlexibleDateToIso(row[dateColIdx]) || '' : lastSeenDate;
    if (!rowDate && forwardFillDates && lastSeenDate) {
      rowDate = lastSeenDate;
    }
    if (rowDate) lastSeenDate = rowDate;

    const rowManifestName =
      isMultiManifest && manifestColIdx >= 0 && (row[manifestColIdx] || '').trim()
        ? row[manifestColIdx].trim()
        : sheet.manifestName;

    const rowManifestObj = isMultiManifest
      ? matchMasterManifest(rowManifestName, manifests)
      : topManifestMatch;

    const rowHh = hhColIdx >= 0 ? Math.round(parseNumericCell(row[hhColIdx])) : 0;

    const groupKey = isMultiManifest
      ? `MAN::${rowManifestName}`
      : `DAY::${rowDate || 'UNDATED'}::${rowManifestName}`;

    if (!groupMap[groupKey]) {
      groupMap[groupKey] = {
        report_date: rowDate || sheet.endDate || sheet.beginDate || cleanFallback || '',
        manifest_name: rowManifestName,
        manifestObj: rowManifestObj,
        rowHhs: [],
        itemAcc: {},
      };
      groupOrder.push(groupKey);
    }

    const grp = groupMap[groupKey];
    if (rowHh > 0) grp.rowHhs.push(rowHh);

    const rowPositiveCols = productColIndices
      .map((pc) => ({ pc, q: parseNumericCell(row[pc.idx]) }))
      .filter((x) => x.q > 0);
    const rowQtySum = rowPositiveCols.reduce((s, x) => s + x.q, 0);

    const isOneToOneVariantRow =
      hhRule === 'sum_all_rows' &&
      rowHh > 0 &&
      rowPositiveCols.length > 0 &&
      Math.abs(rowQtySum - rowHh) < 0.001;

    for (const { pc, q } of rowPositiveCols) {
      const key = normalizeColumnKey(pc.h);
      if (!grp.itemAcc[key]) {
        grp.itemAcc[key] = { rawCol: pc.h, qty: 0, hh: 0 };
      }
      grp.itemAcc[key].qty += q;
      if (isOneToOneVariantRow) {
        grp.itemAcc[key].hh += Math.round(q);
      } else if (isQtyBasedHhRule) {
        // When report has an explicit HH column, use it; otherwise base HH = distributed qty
        grp.itemAcc[key].hh += rowHh > 0 ? rowHh : Math.round(q);
      } else if (hhRule === 'item_row_hh' || hhRule === 'sum_all_rows') {
        grp.itemAcc[key].hh += rowHh;
      } else if (hhRule === 'max_row_hh' || hhRule === 'shared_day_hh') {
        grp.itemAcc[key].hh = Math.max(grp.itemAcc[key].hh, rowHh);
      }
    }
  }

  const unmappedSet = new Set<string>();
  const computedColTotals: Record<string, number> = {};
  const records: ParsedDayRecord[] = [];

  for (const gk of groupOrder) {
    const grp = groupMap[gk];
    const accEntries = Object.entries(grp.itemAcc);

    let groupHh = 0;
    if (hhRule === 'sum_all_rows') {
      groupHh = grp.rowHhs.reduce((a, b) => a + b, 0);
    } else if (hhRule === 'none') {
      groupHh = 0;
    } else {
      groupHh = grp.rowHhs.length > 0 ? Math.max(...grp.rowHhs) : 0;
    }

    // Preliminary Day HH for HH_COUNT combined links when report has no HH column
    if (hhColIdx < 0 && groupHh === 0 && hhRule !== 'none' && accEntries.length === 1) {
      groupHh = Math.round(accEntries[0][1].qty);
    }

    const resolveItemHh = (acc: { qty: number; hh: number }): number => {
      if (hhRule === 'none') return 0;
      if (isQtyBasedHhRule) return acc.hh > 0 ? acc.hh : Math.round(acc.qty);
      if (hhRule === 'shared_day_hh') return groupHh;
      return acc.hh || groupHh;
    };

    const items: ParsedItemLine[] = [];
    const emittedProductIds = new Set<string>();
    const manifestNameNorm = normalizeManifestKey(grp.manifest_name);

    // Pass 1: Direct GDT Column Cubes & 2-Tier Routes
    for (const [normKey, acc] of accEntries) {
      computedColTotals[normKey] = (computedColTotals[normKey] || 0) + acc.qty;
      const routed = resolveProductRoute(acc.rawCol, grp.manifestObj);

      if (routed.routing_source === 'UNMAPPED' && linkedSourceColKeys.has(normKey)) {
        continue;
      }

      if (
        routed.routing_source === 'UNMAPPED' &&
        productColIndices.length === 1 &&
        grp.manifestObj &&
        Array.isArray(grp.manifestObj.items) &&
        grp.manifestObj.items.length > 1 &&
        manifestNameNorm &&
        normalizeManifestKey(acc.rawCol) === manifestNameNorm
      ) {
        let expandedAny = false;
        for (const mItem of grp.manifestObj.items) {
          const p = productById[mItem.product_id];
          if (!p || emittedProductIds.has(p.id)) continue;
          const mult = Number(mItem.qty_per_hh) > 0 ? Number(mItem.qty_per_hh) : 1;
          emittedProductIds.add(p.id);
          expandedAny = true;
          items.push({
            raw_column: acc.rawCol,
            normalized_key: normKey,
            product_id: p.id,
            product_name: p.name,
            product_code: p.code || null,
            qty: Math.round(acc.qty * mult),
            item_hh: resolveItemHh(acc),
            routing_source: 'DP_MANIFEST_ITEM',
          });
        }
        if (expandedAny) continue;
      }

      const finalQty = Math.round(acc.qty * routed.qty_multiplier);
      if (routed.routing_source === 'UNMAPPED') {
        unmappedSet.add(acc.rawCol);
      }
      if (routed.product_id) {
        emittedProductIds.add(routed.product_id);
      }

      items.push({
        raw_column: acc.rawCol,
        normalized_key: normKey,
        product_id: routed.product_id,
        product_name: routed.product_name,
        product_code: routed.product_code,
        qty: finalQty,
        item_hh: resolveItemHh(acc),
        routing_source: routed.routing_source,
      });
    }

    // Pass 2A: Combined Product Links (COLUMN & HH_COUNT)
    for (const link of combinedLinks) {
      const pid = String(link.product_id || '').trim();
      if (!pid || !productById[pid] || emittedProductIds.has(pid)) continue;
      const srcType = link.source_type || 'COLUMN';
      if (srcType === 'MIRROR_PRODUCT') continue;

      const prod = productById[pid];
      const mult = Number(link.qty_multiplier) > 0 ? Number(link.qty_multiplier) : 1;

      if (srcType === 'HH_COUNT') {
        if (groupHh <= 0) continue;
        emittedProductIds.add(pid);
        items.push({
          raw_column: '# of HHs',
          normalized_key: '__hh__',
          product_id: prod.id,
          product_name: prod.name,
          product_code: prod.code || null,
          qty: Math.round(groupHh * mult),
          item_hh: groupHh,
          routing_source: 'COMBINED_LINK',
        });
      } else if (srcType === 'COLUMN' && link.source_ref) {
        const srcKey = normalizeColumnKey(link.source_ref);
        const acc = grp.itemAcc[srcKey];
        if (!acc || acc.qty <= 0) continue;
        emittedProductIds.add(pid);
        items.push({
          raw_column: acc.rawCol,
          normalized_key: srcKey,
          product_id: prod.id,
          product_name: prod.name,
          product_code: prod.code || null,
          qty: Math.round(acc.qty * mult),
          item_hh: resolveItemHh(acc),
          routing_source: 'COMBINED_LINK',
        });
      }
    }

    // Pass 2B: Combined Mirror Product Links (MIRROR_PRODUCT)
    for (const link of combinedLinks) {
      const pid = String(link.product_id || '').trim();
      if (!pid || !productById[pid] || emittedProductIds.has(pid)) continue;
      if (link.source_type !== 'MIRROR_PRODUCT' || !link.source_ref) continue;

      const sourceItem = items.find((it) => it.product_id === link.source_ref && it.qty > 0);
      if (!sourceItem) continue;

      const prod = productById[pid];
      const mult = Number(link.qty_multiplier) > 0 ? Number(link.qty_multiplier) : 1;
      emittedProductIds.add(pid);

      items.push({
        raw_column: `Mirror: ${sourceItem.product_name}`,
        normalized_key: `mirror__${sourceItem.product_id}`,
        product_id: prod.id,
        product_name: prod.name,
        product_code: prod.code || null,
        qty: Math.round(sourceItem.qty * mult),
        item_hh: sourceItem.item_hh,
        routing_source: 'COMBINED_LINK',
      });
    }

    // Final Day Total HH computation for Quantity-Based / DP-Manifest-Driven rules
    if (hhRule === 'match_qty_sum') {
      groupHh = items.reduce((sum, it) => sum + (Number(it.item_hh) || 0), 0);
    } else if (hhRule === 'match_qty_max') {
      groupHh = items.reduce((mx, it) => Math.max(mx, Number(it.item_hh) || 0), 0);
    } else if (hhRule === 'from_manifest_rule') {
      const mMode = resolveManifestHhCalcMode(grp.manifestObj);
      if (mMode === 'manual_required') {
        groupHh = grp.rowHhs.length > 0 ? Math.max(...grp.rowHhs) : 0;
      } else if (mMode === 'max_item_hh') {
        groupHh = items.reduce((mx, it) => Math.max(mx, Number(it.item_hh) || 0), 0);
      } else {
        groupHh = items.reduce((sum, it) => sum + (Number(it.item_hh) || 0), 0);
      }
    } else if (hhColIdx < 0 && groupHh === 0 && hhRule !== 'none' && items.length > 0) {
      // Safe auto-fallback when any non-"none" strategy encounters a report without an HH column
      const mMode = resolveManifestHhCalcMode(grp.manifestObj);
      if (mMode === 'max_item_hh') {
        groupHh = items.reduce((mx, it) => Math.max(mx, Number(it.item_hh) || 0), 0);
      } else if (mMode === 'sum_item_hh') {
        groupHh = items.reduce((sum, it) => sum + (Number(it.item_hh) || 0), 0);
      }
    }

    const totalQty = items.reduce((s, it) => s + it.qty, 0);
    const unmappedCount = items.filter((it) => it.routing_source === 'UNMAPPED').length;

    records.push({
      report_date: grp.report_date,
      manifest_name: grp.manifest_name,
      manifest_id: grp.manifestObj?.id || null,
      manifest_created_date: extractManifestCreationDate(grp.manifest_name),
      total_hh: groupHh,
      total_qty: totalQty,
      unmapped_count: unmappedCount,
      items,
    });
  }

  let totalCheckStatus: 'matched' | 'mismatch' | 'not_checked' = 'not_checked';
  let totalCheckNotes = 'No Total row found for cross-check.';
  if (mainTbl?.totalRow && (strategy ? strategy.cross_check_total_row : true)) {
    const mismatches: string[] = [];
    for (const pc of productColIndices) {
      const rawTotalCell = (mainTbl.totalRow[pc.idx] || '').trim();
      if (rawTotalCell === '') continue;
      const reportedTotal = parseNumericCell(rawTotalCell);
      const computed = computedColTotals[normalizeColumnKey(pc.h)] || 0;
      if (Math.abs(reportedTotal - computed) > 0.001) {
        mismatches.push(`${pc.h}: Data=${computed} vs TotalRow=${reportedTotal}`);
      }
    }
    if (mismatches.length === 0) {
      totalCheckStatus = 'matched';
      totalCheckNotes = 'All product columns match GDT Total row 100%.';
    } else {
      totalCheckStatus = 'mismatch';
      totalCheckNotes = `Mismatch detected: ${mismatches.join(' | ')}`;
    }
  }

  const grandTotalHh = records.reduce((s, r) => s + r.total_hh, 0);
  const grandTotalQty = records.reduce((s, r) => s + r.total_qty, 0);

  return {
    matchedStrategy: strategy,
    scope: strategy?.strategy_scope || sheet.detectedScope,
    reportTitle: sheet.reportTitle,
    manifestName: sheet.manifestName,
    manifestId: topManifestMatch?.id || null,
    manifestCreatedDate: sheet.manifestCreatedDate,
    periodFrom: sheet.beginDate || records[0]?.report_date || cleanFallback || null,
    periodTo: sheet.endDate || records[records.length - 1]?.report_date || cleanFallback || null,
    detectedColumns: headers,
    columnRoles,
    dailyRecords: isMultiManifest ? [] : records,
    plannedSummary,
    manifestBreakdown: isMultiManifest ? records : [],
    totalHh: grandTotalHh,
    totalQty: grandTotalQty,
    unmappedColumns: Array.from(unmappedSet),
    totalCheckStatus,
    totalCheckNotes,
  };
}