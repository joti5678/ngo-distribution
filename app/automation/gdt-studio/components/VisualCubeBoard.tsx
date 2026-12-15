'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  CubeColumnRole,
  GdtStrategyRecord,
  ManifestTypeRef,
  MasterManifestRef,
  ParsedSheetResult,
  ProductLinkSourceType,
  ProductRef,
  ProductRouteRecord,
  StrategyColumnCube,
  TypeDefaultProductRef,
} from '@/lib/gdtV2/types';
import {
  executeStrategyOnSheet,
  inferColumnRole,
  normalizeColumnKey,
  parseExcelWorkbookBuffer,
  parseRawGridToSheetResult,
  suggestProductsForColumn,
} from '@/lib/gdtV2/engine';
import LiveSamplePickerModal, {
  LoadedLiveGridSample,
  StudioCatalogReportLite,
  StudioManifestLite,
  StudioSiteLite,
  StudioWorkerLite,
} from './LiveSamplePickerModal';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Cloud,
  Database,
  EyeOff,
  FileSpreadsheet,
  GitBranch,
  GripVertical,
  Layers,
  Link2,
  Package,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  Zap,
} from 'lucide-react';

interface VisualCubeBoardProps {
  strategy: GdtStrategyRecord | null;
  cubes: StrategyColumnCube[];
  onChangeCubes: (nextCubes: StrategyColumnCube[]) => void;
  routes: ProductRouteRecord[];
  manifests: MasterManifestRef[];
  products: ProductRef[];
  linkedManifestTypes?: string[];
  manifestTypes?: ManifestTypeRef[];
  typeDefaultProducts?: TypeDefaultProductRef[];
  todayGmt6?: string;
  sites?: StudioSiteLite[];
  catalogReports?: StudioCatalogReportLite[];
  workers?: StudioWorkerLite[];
  onQuickSaveRoute: (payload: {
    route_scope: 'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE';
    strategy_id: string | null;
    manifest_id: string | null;
    raw_column_name: string;
    product_id: string;
    apply_to_previous_records: boolean;
    also_attach_dp_manifest: boolean;
  }) => Promise<void>;
  onSampleMetadataDetected?: (meta: {
    reportTitle: string;
    manifestName: string;
    detectedHeaders: string[];
    detectedScope: 'DAILY' | 'SUMMARY';
  }) => void;
}

const ROLE_ZONES: {
  role: CubeColumnRole;
  title: string;
  hint: string;
  accentBg: string;
  borderCls: string;
  badgeCls: string;
  icon: React.ReactNode;
}[] = [
  {
    role: 'DATE',
    title: 'Date Column',
    hint: 'Distribution Date (auto forward-fills merged vertical dates)',
    accentBg: 'from-sky-50 to-cyan-50/70',
    borderCls: 'border-sky-300',
    badgeCls: 'bg-sky-600 text-white',
    icon: <Calendar size={14} className="text-sky-700" />,
  },
  {
    role: 'HH_COUNT',
    title: 'HH Count Column',
    hint: '# of HHs / # HHs (mapped per item row or shared)',
    accentBg: 'from-violet-50 to-purple-50/70',
    borderCls: 'border-violet-300',
    badgeCls: 'bg-violet-600 text-white',
    icon: <Users size={14} className="text-violet-700" />,
  },
  {
    role: 'MANIFEST_NAME',
    title: 'Manifest Name Column',
    hint: 'For Multi-Manifest Period Summary reports (e.g. Pressure Cooker Summary)',
    accentBg: 'from-amber-50 to-orange-50/70',
    borderCls: 'border-amber-300',
    badgeCls: 'bg-amber-600 text-white',
    icon: <Tag size={14} className="text-amber-700" />,
  },
  {
    role: 'PRODUCT_QTY',
    title: 'Product Quantity Cubes → WH Product Routing',
    hint: 'Each cube represents a distributed item column — click to connect with Smart Suggestions',
    accentBg: 'from-emerald-50 to-teal-50/70',
    borderCls: 'border-emerald-300',
    badgeCls: 'bg-emerald-600 text-white',
    icon: <Package size={14} className="text-emerald-700" />,
  },
  {
    role: 'IGNORE',
    title: 'Ignored / Metadata Columns',
    hint: 'Legal Status, Row Total, Remarks, etc. (skipped during stock calculation)',
    accentBg: 'from-slate-100 to-slate-50',
    borderCls: 'border-slate-300',
    badgeCls: 'bg-slate-600 text-white',
    icon: <EyeOff size={14} className="text-slate-600" />,
  },
];

export default function VisualCubeBoard({
  strategy,
  cubes,
  onChangeCubes,
  routes,
  manifests,
  products,
  linkedManifestTypes = [],
  manifestTypes = [],
  typeDefaultProducts = [],
  todayGmt6 = '',
  sites = [],
  catalogReports = [],
  workers = [],
  onQuickSaveRoute,
  onSampleMetadataDetected,
}: VisualCubeBoardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sampleFileName, setSampleFileName] = useState<string>('');
  const [parsedSheets, setParsedSheets] = useState<ParsedSheetResult[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState<number>(0);
  const [parseError, setParseError] = useState<string>('');
  const [isSampleDragOver, setIsSampleDragOver] = useState<boolean>(false);

  // Live Server / Saved Scans Picker Modal State
  const [livePickerOpen, setLivePickerOpen] = useState<boolean>(false);
  const [livePickerInitialMode, setLivePickerInitialMode] = useState<'saved' | 'live'>('saved');

  // Cube Drag-and-drop state
  const [draggingHeader, setDraggingHeader] = useState<string | null>(null);
  const [hoverZone, setHoverZone] = useState<CubeColumnRole | null>(null);

  // Quick Product Routing modal state
  const [routingCubeHeader, setRoutingCubeHeader] = useState<string | null>(null);
  const [routeProductSearch, setRouteProductSearch] = useState<string>('');
  const [routeSelectedProductId, setRouteSelectedProductId] = useState<string>('');
  const [routeScopeChoice, setRouteScopeChoice] = useState<
    'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE'
  >('STRATEGY_DEFAULT');
  const [routeApplyPrevious, setRouteApplyPrevious] = useState<boolean>(true);
  const [routeAttachDpManifest, setRouteAttachDpManifest] = useState<boolean>(true);
  const [savingRoute, setSavingRoute] = useState<boolean>(false);

  // Manual cube add input
  const [manualCubeHeader, setManualCubeHeader] = useState<string>('');

  // Extra Product Link picker (Step 2B)
  const [extraProdSearch, setExtraProdSearch] = useState<string>('');
  const [extraProdId, setExtraProdId] = useState<string>('');

  const activeSheet = parsedSheets[activeSheetIdx] || null;

  const onlineWorkerCount = useMemo(
    () => workers.filter((w) => w.status === 'online' || w.status === 'busy').length,
    [workers]
  );

  // Separate standard column cubes vs Combined Manifest Product Links
  const headerCubes = useMemo(() => cubes.filter((c) => c.role !== 'PRODUCT_LINK'), [cubes]);
  const combinedLinks = useMemo(() => cubes.filter((c) => c.role === 'PRODUCT_LINK'), [cubes]);

  const productQtyColumnHeaders = useMemo(
    () => headerCubes.filter((c) => c.role === 'PRODUCT_QTY').map((c) => c.header),
    [headerCubes]
  );

  const productById = useMemo(() => {
    const map: Record<string, ProductRef> = {};
    for (const p of products) map[p.id] = p;
    return map;
  }, [products]);

  const liveExecution = useMemo(() => {
    if (!activeSheet) return null;
    return executeStrategyOnSheet({
      sheet: activeSheet,
      strategy,
      overrideCubes: cubes,
      routes,
      manifests,
      products,
    });
  }, [activeSheet, strategy, cubes, routes, manifests, products]);

  // Collect all default Warehouse Product IDs from linked dp-manifests Types + matched sample manifest
  const linkedTypeDefaultEntries = useMemo(() => {
    const linkedLower = new Set(linkedManifestTypes.map((t) => t.trim().toLowerCase()));
    const matchedTypeIds = new Set(
      manifestTypes
        .filter((mt) => linkedLower.has(mt.name.trim().toLowerCase()))
        .map((mt) => mt.id)
    );

    const seen = new Set<string>();
    const list: { product_id: string; qty_per_hh: number; report_column_header: string | null }[] =
      [];

    for (const dp of typeDefaultProducts) {
      if (!matchedTypeIds.has(dp.manifest_type_id)) continue;
      if (seen.has(dp.product_id)) continue;
      seen.add(dp.product_id);
      list.push({
        product_id: dp.product_id,
        qty_per_hh: Number(dp.qty_per_hh) > 0 ? Number(dp.qty_per_hh) : 1,
        report_column_header: dp.report_column_header || null,
      });
    }

    if (liveExecution?.manifestId) {
      const man = manifests.find((m) => m.id === liveExecution.manifestId);
      for (const it of man?.items || []) {
        if (seen.has(it.product_id)) continue;
        seen.add(it.product_id);
        list.push({
          product_id: it.product_id,
          qty_per_hh: Number(it.qty_per_hh) > 0 ? Number(it.qty_per_hh) : 1,
          report_column_header: it.report_column_header || null,
        });
      }
    }

    return list;
  }, [linkedManifestTypes, manifestTypes, typeDefaultProducts, liveExecution?.manifestId, manifests]);

  const priorityProductIds = useMemo(
    () => linkedTypeDefaultEntries.map((e) => e.product_id),
    [linkedTypeDefaultEntries]
  );

  const priorityProductIdSet = useMemo(() => new Set(priorityProductIds), [priorityProductIds]);

  const mirrorSourceProducts = useMemo(() => {
    const ids = new Set<string>();
    for (const c of headerCubes) {
      if (c.role === 'PRODUCT_QTY' && c.product_id) ids.add(c.product_id);
    }
    if (strategy?.id) {
      for (const r of routes) {
        if (r.route_scope === 'STRATEGY_DEFAULT' && r.strategy_id === strategy.id) {
          ids.add(r.product_id);
        }
      }
    }
    for (const lk of combinedLinks) {
      if (lk.product_id && lk.source_type !== 'MIRROR_PRODUCT') ids.add(lk.product_id);
    }
    for (const pid of priorityProductIds) ids.add(pid);

    return Array.from(ids)
      .map((id) => productById[id])
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [headerCubes, strategy?.id, routes, combinedLinks, priorityProductIds, productById]);

  const applyDetectedSheetIntoBoard = (
    sheets: ParsedSheetResult[],
    primaryIdx: number,
    displayLabel: string,
    fallbackReportTitle?: string
  ) => {
    setSampleFileName(displayLabel);
    setParsedSheets(sheets);
    setActiveSheetIdx(primaryIdx);

    const chosen = sheets[primaryIdx];
    const detectedHeaders = chosen.mainTable?.headers || [];

    if (detectedHeaders.length > 0) {
      const existingMap: Record<string, StrategyColumnCube> = {};
      for (const c of headerCubes) existingMap[normalizeColumnKey(c.header)] = c;

      const mergedHeaders: StrategyColumnCube[] = detectedHeaders.map((h) => {
        const ex = existingMap[normalizeColumnKey(h)];
        if (ex) return { ...ex, header: h };
        return {
          header: h,
          role: inferColumnRole(h),
          product_id: null,
          qty_multiplier: 1,
        };
      });

      for (const c of headerCubes) {
        const k = normalizeColumnKey(c.header);
        if (!mergedHeaders.some((mc) => normalizeColumnKey(mc.header) === k)) {
          mergedHeaders.push(c);
        }
      }
      onChangeCubes([...mergedHeaders, ...combinedLinks]);
    }

    if (onSampleMetadataDetected) {
      onSampleMetadataDetected({
        reportTitle: chosen.reportTitle || fallbackReportTitle || '',
        manifestName: chosen.manifestName,
        detectedHeaders,
        detectedScope: chosen.detectedScope,
      });
    }
  };

  const handleSampleFileUpload = async (file: File) => {
    setParseError('');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (ext !== 'xlsx' && ext !== 'xls') {
        setParseError(
          'Studio Live Sample Tester accepts Excel (.xlsx / .xls) directly in browser. (PDF & Word bulk extraction is available in the Bulk Uploader tab!)'
        );
        return;
      }

      const buffer = await file.arrayBuffer();
      const sheets = parseExcelWorkbookBuffer(buffer, file.name);
      if (sheets.length === 0) {
        setParseError('No readable tables found in this workbook.');
        return;
      }

      const primaryIdx = Math.max(
        0,
        sheets.findIndex((s) => s.isPrimaryCandidate)
      );
      applyDetectedSheetIntoBoard(sheets, primaryIdx, file.name);
    } catch (err: any) {
      setParseError(err?.message || 'Failed to parse uploaded Excel sample.');
    }
  };

  const handleLiveGridSampleLoaded = (sample: LoadedLiveGridSample) => {
    setParseError('');
    try {
      const sheet = parseRawGridToSheetResult(sample.grid, 'Live Server', sample.manifestName);
      if (!sheet.mainTable || sheet.mainTable.headers.length === 0) {
        setParseError('No table columns were detected in the selected server sample.');
        return;
      }
      applyDetectedSheetIntoBoard([sheet], 0, sample.label, sample.reportName);
    } catch (err: any) {
      setParseError(err?.message || 'Failed to parse server sample grid.');
    }
  };

  const moveCubeToRole = (header: string, nextRole: CubeColumnRole) => {
    const targetKey = normalizeColumnKey(header);
    const nextHeaders = headerCubes.map((c) =>
      normalizeColumnKey(c.header) === targetKey
        ? { ...c, role: nextRole, product_id: nextRole === 'PRODUCT_QTY' ? c.product_id : null }
        : c
    );
    onChangeCubes([...nextHeaders, ...combinedLinks]);
  };

  const removeCube = (header: string) => {
    const targetKey = normalizeColumnKey(header);
    const nextHeaders = headerCubes.filter((c) => normalizeColumnKey(c.header) !== targetKey);
    onChangeCubes([...nextHeaders, ...combinedLinks]);
  };

  const handleAddManualCube = () => {
    const clean = manualCubeHeader.trim();
    if (!clean) return;
    const key = normalizeColumnKey(clean);
    if (headerCubes.some((c) => normalizeColumnKey(c.header) === key)) {
      setManualCubeHeader('');
      return;
    }
    onChangeCubes([
      ...headerCubes,
      { header: clean, role: inferColumnRole(clean), product_id: null, qty_multiplier: 1 },
      ...combinedLinks,
    ]);
    setManualCubeHeader('');
  };

  const handleAutoLoadLinkedProducts = () => {
    if (linkedTypeDefaultEntries.length === 0) return;

    const existingLinkedIds = new Set(combinedLinks.map((l) => String(l.product_id || '')));
    const defaultCol = productQtyColumnHeaders[0] || '';
    const added: StrategyColumnCube[] = [];

    for (const entry of linkedTypeDefaultEntries) {
      if (existingLinkedIds.has(entry.product_id)) continue;
      const prod = productById[entry.product_id];
      if (!prod) continue;

      let matchedCol = '';
      if (entry.report_column_header) {
        const hit = productQtyColumnHeaders.find(
          (h) => normalizeColumnKey(h) === normalizeColumnKey(entry.report_column_header)
        );
        if (hit) matchedCol = hit;
      }
      if (!matchedCol && productQtyColumnHeaders.length > 1) {
        let bestCol = '';
        let bestScore = 0;
        for (const colHdr of productQtyColumnHeaders) {
          const sugg = suggestProductsForColumn({
            rawColumnHeader: colHdr,
            products: [prod],
            limit: 1,
          });
          if (sugg.length > 0 && sugg[0].score > bestScore && sugg[0].score >= 35) {
            bestScore = sugg[0].score;
            bestCol = colHdr;
          }
        }
        if (bestCol) matchedCol = bestCol;
      }

      const chosenCol = matchedCol || defaultCol;
      const srcType: ProductLinkSourceType = chosenCol ? 'COLUMN' : 'HH_COUNT';

      added.push({
        header: `LINK:${prod.name}`,
        role: 'PRODUCT_LINK',
        product_id: prod.id,
        source_type: srcType,
        source_ref: srcType === 'COLUMN' ? chosenCol : '__HH__',
        qty_multiplier: entry.qty_per_hh || 1,
      });
    }

    if (added.length > 0) {
      onChangeCubes([...headerCubes, ...combinedLinks, ...added]);
    }
  };

  const handleAddExtraProductLink = () => {
    if (!extraProdId || !productById[extraProdId]) return;
    if (combinedLinks.some((l) => l.product_id === extraProdId)) {
      setExtraProdId('');
      return;
    }
    const prod = productById[extraProdId];
    const defaultCol = productQtyColumnHeaders[0] || '';
    const srcType: ProductLinkSourceType = defaultCol ? 'COLUMN' : 'HH_COUNT';

    const nextLink: StrategyColumnCube = {
      header: `LINK:${prod.name}`,
      role: 'PRODUCT_LINK',
      product_id: prod.id,
      source_type: srcType,
      source_ref: srcType === 'COLUMN' ? defaultCol : '__HH__',
      qty_multiplier: 1,
    };
    onChangeCubes([...headerCubes, ...combinedLinks, nextLink]);
    setExtraProdId('');
  };

  const updateCombinedLink = (productId: string, patch: Partial<StrategyColumnCube>) => {
    const nextLinks = combinedLinks.map((lk) =>
      lk.product_id === productId ? { ...lk, ...patch } : lk
    );
    onChangeCubes([...headerCubes, ...nextLinks]);
  };

  const removeCombinedLink = (productId: string) => {
    const nextLinks = combinedLinks.filter((lk) => lk.product_id !== productId);
    onChangeCubes([...headerCubes, ...nextLinks]);
  };

  const smartSuggestions = useMemo(() => {
    if (!routingCubeHeader) return [];
    return suggestProductsForColumn({
      rawColumnHeader: routingCubeHeader,
      products,
      priorityProductIds,
      limit: 6,
    });
  }, [routingCubeHeader, products, priorityProductIds]);

  const openRoutePopover = (cube: StrategyColumnCube) => {
    setRoutingCubeHeader(cube.header);
    setRouteProductSearch('');
    const norm = normalizeColumnKey(cube.header);

    const matchedManifestId = liveExecution?.manifestId || null;
    const existingOverride = matchedManifestId
      ? routes.find(
          (r) =>
            r.route_scope === 'MANIFEST_OVERRIDE' &&
            r.manifest_id === matchedManifestId &&
            r.normalized_column_key === norm
        )
      : null;

    const existingDefault = strategy
      ? routes.find(
          (r) =>
            r.route_scope === 'STRATEGY_DEFAULT' &&
            r.strategy_id === strategy.id &&
            r.normalized_column_key === norm
        )
      : null;

    const existingProdId =
      cube.product_id || existingOverride?.product_id || existingDefault?.product_id || '';

    if (existingProdId) {
      setRouteSelectedProductId(existingProdId);
    } else {
      const topSugg = suggestProductsForColumn({
        rawColumnHeader: cube.header,
        products,
        priorityProductIds,
        limit: 1,
      })[0];
      setRouteSelectedProductId(topSugg && topSugg.score >= 55 ? topSugg.product.id : '');
    }

    setRouteScopeChoice(existingOverride ? 'MANIFEST_OVERRIDE' : 'STRATEGY_DEFAULT');
    setRouteApplyPrevious(true);
    setRouteAttachDpManifest(true);
  };

  const handleConfirmQuickRoute = async () => {
    if (!routingCubeHeader || !routeSelectedProductId) return;

    const targetKey = normalizeColumnKey(routingCubeHeader);

    if (routeScopeChoice === 'STRATEGY_DEFAULT') {
      const nextHeaders = headerCubes.map((c) =>
        normalizeColumnKey(c.header) === targetKey
          ? { ...c, role: 'PRODUCT_QTY' as const, product_id: routeSelectedProductId }
          : c
      );
      onChangeCubes([...nextHeaders, ...combinedLinks]);
    }

    if (
      (routeScopeChoice === 'STRATEGY_DEFAULT' && strategy?.id) ||
      (routeScopeChoice === 'MANIFEST_OVERRIDE' && liveExecution?.manifestId)
    ) {
      setSavingRoute(true);
      try {
        await onQuickSaveRoute({
          route_scope: routeScopeChoice,
          strategy_id: strategy?.id || null,
          manifest_id: liveExecution?.manifestId || null,
          raw_column_name: routingCubeHeader,
          product_id: routeSelectedProductId,
          apply_to_previous_records: routeApplyPrevious,
          also_attach_dp_manifest: routeAttachDpManifest,
        });
      } finally {
        setSavingRoute(false);
      }
    }

    setRoutingCubeHeader(null);
  };

  const filteredProductsForPicker = useMemo(() => {
    const q = routeProductSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || String(p.code || '').toLowerCase().includes(q)
    );
  }, [products, routeProductSearch]);

  const pickerManifestProducts = useMemo(
    () => filteredProductsForPicker.filter((p) => priorityProductIdSet.has(p.id)),
    [filteredProductsForPicker, priorityProductIdSet]
  );

  const pickerOtherProducts = useMemo(
    () => filteredProductsForPicker.filter((p) => !priorityProductIdSet.has(p.id)),
    [filteredProductsForPicker, priorityProductIdSet]
  );

  const filteredExtraProducts = useMemo(() => {
    const usedIds = new Set(combinedLinks.map((l) => String(l.product_id || '')));
    const q = extraProdSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (usedIds.has(p.id)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || String(p.code || '').toLowerCase().includes(q);
    });
  }, [products, combinedLinks, extraProdSearch]);

  const resolveCubeProductBadge = (
    cube: StrategyColumnCube
  ): {
    label: string;
    scope: 'OVERRIDE' | 'DEFAULT' | 'DP_ITEM' | 'COMBINED' | 'UNMAPPED';
  } => {
    const norm = normalizeColumnKey(cube.header);
    const matchedManifestId = liveExecution?.manifestId || null;

    if (matchedManifestId) {
      const ov = routes.find(
        (r) =>
          r.route_scope === 'MANIFEST_OVERRIDE' &&
          r.manifest_id === matchedManifestId &&
          r.normalized_column_key === norm
      );
      if (ov && productById[ov.product_id]) {
        return { label: productById[ov.product_id].name, scope: 'OVERRIDE' };
      }
    }

    if (cube.product_id && productById[cube.product_id]) {
      return { label: productById[cube.product_id].name, scope: 'DEFAULT' };
    }

    if (strategy?.id) {
      const def = routes.find(
        (r) =>
          r.route_scope === 'STRATEGY_DEFAULT' &&
          r.strategy_id === strategy.id &&
          r.normalized_column_key === norm
      );
      if (def && productById[def.product_id]) {
        return { label: productById[def.product_id].name, scope: 'DEFAULT' };
      }
    }

    const linkedFromThisCol = combinedLinks.filter(
      (lk) => (lk.source_type || 'COLUMN') === 'COLUMN' && normalizeColumnKey(lk.source_ref) === norm
    );
    if (linkedFromThisCol.length > 0) {
      return {
        label: `Linked to ${linkedFromThisCol.length} Manifest Product(s)`,
        scope: 'COMBINED',
      };
    }

    if (matchedManifestId) {
      const man = manifests.find((m) => m.id === matchedManifestId);
      const it = man?.items?.find(
        (x) => x.report_column_header && normalizeColumnKey(x.report_column_header) === norm
      );
      if (it && productById[it.product_id]) {
        return { label: productById[it.product_id].name, scope: 'DP_ITEM' };
      }
    }

    return { label: 'Click to Connect WH Product', scope: 'UNMAPPED' };
  };

  return (
    <div className="space-y-4">
      {/* STEP 1: EXCEL DROPZONE + BROWSE SAVED SERVER SCANS + FETCH LIVE FROM GDT SERVER */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isSampleDragOver) setIsSampleDragOver(true);
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          setIsSampleDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsSampleDragOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsSampleDragOver(false);
          const droppedFile = e.dataTransfer.files?.[0];
          if (droppedFile) {
            handleSampleFileUpload(droppedFile);
          }
        }}
        className={`rounded-2xl border-2 border-dashed p-4 sm:p-5 space-y-3 transition-all ${
          isSampleDragOver
            ? 'border-indigo-600 bg-indigo-100/75 ring-4 ring-indigo-200 scale-[1.005]'
            : 'border-indigo-300 bg-gradient-to-r from-indigo-50/70 via-white to-emerald-50/70'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h4 className="text-xs sm:text-sm font-black text-indigo-950 flex items-center gap-1.5">
              <FileSpreadsheet size={16} className="text-emerald-600" />
              <span>
                Step 1: Load Sample Report — From Live GDT Server, Saved Scans, or Excel File
              </span>
            </h4>
            <p className="text-[11px] text-slate-600 font-medium">
              {isSampleDragOver
                ? 'Release your Excel file (.xlsx / .xls) to auto-detect column cubes & live preview!'
                : 'No Excel required! Browse already-scanned server tables instantly, fetch a live sample from GDT Server, or drag & drop an Excel file here.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLivePickerInitialMode('saved');
                setLivePickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-sm cursor-pointer"
              title="Browse saved GDT live scan tables instantly (works even when office PCs are offline)"
            >
              <Database size={14} className="text-cyan-300" />
              <span>Browse Saved Scans</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLivePickerInitialMode('live');
                setLivePickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm cursor-pointer"
              title="Fetch a fresh live manifest report directly from GDT Server via an online office PC"
            >
              <Cloud size={14} />
              <span>Fetch Live From GDT ({onlineWorkerCount})</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm cursor-pointer"
            >
              <Upload size={14} />
              <span>{sampleFileName ? 'Upload Excel' : 'Upload Excel (.xlsx)'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSampleFileUpload(f);
                e.currentTarget.value = '';
              }}
            />
          </div>
        </div>

        {parseError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
            ⚠️ {parseError}
          </div>
        )}

        {activeSheet && (
          <div className="p-3 rounded-xl bg-white border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-[10.5px] font-bold max-w-[360px] truncate">
                {sampleFileName}
              </span>
              <span className="font-extrabold text-slate-900">
                Manifest: <span className="text-indigo-700">{activeSheet.manifestName}</span>
              </span>
              {activeSheet.manifestCreatedDate && (
                <span className="px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10px] font-black">
                  Created: {activeSheet.manifestCreatedDate}
                </span>
              )}
              {liveExecution?.manifestId ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] font-black">
                  ✓ Matched dp-manifest
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-black">
                  ⚠ No exact dp-manifest link yet
                </span>
              )}
            </div>

            {parsedSheets.length > 1 && (
              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] font-black text-slate-500 uppercase">Sheet:</span>
                {parsedSheets.map((s, idx) => (
                  <button
                    key={s.sheetName}
                    type="button"
                    onClick={() => setActiveSheetIdx(idx)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border cursor-pointer ${
                      idx === activeSheetIdx
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50'
                    }`}
                  >
                    {s.sheetName.length > 14 ? `${s.sheetName.slice(0, 12)}…` : s.sheetName}
                    {s.isPrimaryCandidate ? ' ★' : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* STEP 2A: VISUAL DRAG-AND-DROP CUBE BOARD */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
            <Layers size={15} className="text-cyan-300" />
            <span>Step 2A: Visual Cube Column Assignment ({headerCubes.length} Columns)</span>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={manualCubeHeader}
              onChange={(e) => setManualCubeHeader(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddManualCube();
                }
              }}
              placeholder="Add column header manually..."
              className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/20 text-xs text-white placeholder:text-slate-400 outline-none focus:bg-white focus:text-slate-900 w-48"
            />
            <button
              type="button"
              onClick={handleAddManualCube}
              className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
            >
              + Cube
            </button>
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-3">
          {ROLE_ZONES.map((zone) => {
            const zoneCubes = headerCubes.filter((c) => c.role === zone.role);
            const isHover = hoverZone === zone.role;
            const spanCls = zone.role === 'PRODUCT_QTY' ? 'lg:col-span-12' : 'lg:col-span-6';

            return (
              <div
                key={zone.role}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (hoverZone !== zone.role) setHoverZone(zone.role);
                }}
                onDragLeave={() => setHoverZone(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  const hdr = draggingHeader || e.dataTransfer.getData('text/plain');
                  setDraggingHeader(null);
                  setHoverZone(null);
                  if (hdr) moveCubeToRole(hdr, zone.role);
                }}
                className={`${spanCls} rounded-2xl border-2 p-3 bg-gradient-to-br ${zone.accentBg} transition-all ${
                  isHover
                    ? 'border-indigo-600 ring-2 ring-indigo-300 scale-[1.005]'
                    : zone.borderCls
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    {zone.icon}
                    <span className="text-xs font-black text-slate-900">{zone.title}</span>
                  </div>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${zone.badgeCls}`}>
                    {zoneCubes.length}
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-500 mb-2.5">{zone.hint}</p>

                {zoneCubes.length === 0 ? (
                  <div className="py-3 px-2 rounded-xl border border-dashed border-slate-300/90 bg-white/50 text-center text-[11px] font-semibold text-slate-400">
                    Drag a column cube here
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {zoneCubes.map((cube) => {
                      const prodBadge =
                        zone.role === 'PRODUCT_QTY' ? resolveCubeProductBadge(cube) : null;

                      return (
                        <div
                          key={cube.header}
                          draggable
                          onDragStart={(e) => {
                            setDraggingHeader(cube.header);
                            e.dataTransfer.setData('text/plain', cube.header);
                          }}
                          onDragEnd={() => {
                            setDraggingHeader(null);
                            setHoverZone(null);
                          }}
                          className={`group rounded-xl bg-white border-2 px-2.5 py-2 shadow-2xs flex items-center gap-2 cursor-grab active:cursor-grabbing transition hover:shadow-sm ${
                            prodBadge?.scope === 'UNMAPPED'
                              ? 'border-amber-400 bg-amber-50/40'
                              : prodBadge?.scope === 'COMBINED'
                              ? 'border-indigo-300 bg-indigo-50/30'
                              : 'border-slate-200 hover:border-indigo-400'
                          }`}
                        >
                          <GripVertical size={13} className="text-slate-400 shrink-0" />

                          <div className="min-w-0">
                            <div className="text-xs font-black text-slate-900 leading-tight">
                              {cube.header}
                            </div>

                            {zone.role === 'PRODUCT_QTY' && prodBadge && (
                              <button
                                type="button"
                                onClick={() => openRoutePopover(cube)}
                                className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition cursor-pointer ${
                                  prodBadge.scope === 'OVERRIDE'
                                    ? 'bg-purple-50 text-purple-800 border-purple-300 hover:bg-purple-100'
                                    : prodBadge.scope === 'COMBINED'
                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                                    : prodBadge.scope === 'DEFAULT' || prodBadge.scope === 'DP_ITEM'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                }`}
                              >
                                <Link2 size={10} />
                                <span className="truncate max-w-[200px]">{prodBadge.label}</span>
                                {prodBadge.scope === 'OVERRIDE' && <span>(Override)</span>}
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => removeCube(cube.header)}
                            title="Remove cube"
                            className="text-slate-400 hover:text-rose-600 font-black text-xs px-1 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 2B: COMBINED MANIFEST PRODUCTS & EXTRA ITEMS CONNECTOR */}
      <div className="bg-white rounded-2xl border-2 border-indigo-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-slate-900 to-teal-950 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
            <GitBranch size={15} className="text-emerald-300" />
            <span>
              Step 2B: Combined Manifest Products &amp; Extra Item Links ({combinedLinks.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {linkedTypeDefaultEntries.length > 0 && (
              <button
                type="button"
                onClick={handleAutoLoadLinkedProducts}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shadow-xs cursor-pointer"
              >
                <Zap size={12} />
                <span>
                  Auto-Load {linkedTypeDefaultEntries.length} DP-Manifest Product(s)
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
            Connect all products from your linked <strong>DP Manifest Maker</strong> types — or add
            any <strong>Extra Product</strong> (e.g. LPG kits where 1 GDT column like{' '}
            <code>Cook set</code> or <code># of HHs</code> maps to 6 warehouse products, or mirror
            another product&apos;s qty). Remember to click <strong>Save Strategy</strong> above
            after configuring links.
          </p>

          {combinedLinks.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 text-center text-[11px] font-semibold text-slate-500">
              {linkedTypeDefaultEntries.length > 0
                ? `Click "Auto-Load ${linkedTypeDefaultEntries.length} DP-Manifest Product(s)" above to pull all default products from your linked Manifest Type(s), or add any Extra Product below.`
                : 'Link a DP-Manifest Type in the form above (e.g. LPG Initial, CRI) or add any Extra Warehouse Product below to map from Column / # of HHs / Mirror Product.'}
            </div>
          ) : (
            <div className="space-y-2">
              {combinedLinks.map((lk) => {
                const pid = String(lk.product_id || '');
                const prod = productById[pid];
                const isFromManifest = priorityProductIdSet.has(pid);
                const srcType: ProductLinkSourceType = lk.source_type || 'COLUMN';

                return (
                  <div
                    key={pid}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                  >
                    <div className="md:col-span-4 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-slate-900 truncate">
                          {prod ? `${prod.name}${prod.code ? ` [${prod.code}]` : ''}` : pid}
                        </span>
                        <span
                          className={`text-[9.5px] font-black px-1.5 py-0.5 rounded-full uppercase ${
                            isFromManifest
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}
                        >
                          {isFromManifest ? 'DP-Manifest' : 'Extra Item'}
                        </span>
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <select
                        value={srcType}
                        onChange={(e) => {
                          const nextSrc = e.target.value as ProductLinkSourceType;
                          let nextRef = '';
                          if (nextSrc === 'COLUMN') nextRef = productQtyColumnHeaders[0] || '';
                          else if (nextSrc === 'HH_COUNT') nextRef = '__HH__';
                          else if (nextSrc === 'MIRROR_PRODUCT') {
                            nextRef =
                              mirrorSourceProducts.find((mp) => mp.id !== pid)?.id || '';
                          }
                          updateCombinedLink(pid, { source_type: nextSrc, source_ref: nextRef });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold text-[11px] text-slate-800 cursor-pointer"
                      >
                        <option value="COLUMN">From GDT Column</option>
                        <option value="HH_COUNT">From # of HHs</option>
                        <option value="MIRROR_PRODUCT">Mirror Another Product</option>
                      </select>
                    </div>

                    <div className="md:col-span-3">
                      {srcType === 'COLUMN' ? (
                        <select
                          value={lk.source_ref || ''}
                          onChange={(e) =>
                            updateCombinedLink(pid, { source_ref: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-[11px] text-slate-900 cursor-pointer"
                        >
                          <option value="">-- Pick GDT Column --</option>
                          {productQtyColumnHeaders.map((hdr) => (
                            <option key={hdr} value={hdr}>
                              Col: {hdr}
                            </option>
                          ))}
                          {lk.source_ref &&
                            !productQtyColumnHeaders.includes(lk.source_ref) && (
                              <option value={lk.source_ref}>Col: {lk.source_ref}</option>
                            )}
                        </select>
                      ) : srcType === 'HH_COUNT' ? (
                        <div className="px-2.5 py-1.5 rounded-lg bg-violet-50 border border-violet-200 text-violet-900 font-black text-[11px] text-center">
                          Day Total # of HHs
                        </div>
                      ) : (
                        <select
                          value={lk.source_ref || ''}
                          onChange={(e) =>
                            updateCombinedLink(pid, { source_ref: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-purple-300 bg-white font-bold text-[11px] text-slate-900 cursor-pointer"
                        >
                          <option value="">-- Pick Source Product --</option>
                          {mirrorSourceProducts
                            .filter((mp) => mp.id !== pid)
                            .map((mp) => (
                              <option key={mp.id} value={mp.id}>
                                {mp.name} {mp.code ? `[${mp.code}]` : ''}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>

                    <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                      <span className="text-[10px] font-black text-slate-500">×</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0.1"
                        value={lk.qty_multiplier ?? 1}
                        onChange={(e) =>
                          updateCombinedLink(pid, {
                            qty_multiplier: Math.max(0.1, parseFloat(e.target.value || '1') || 1),
                          })
                        }
                        title="Quantity multiplier (e.g. 2 for 2 Clamps per HH)"
                        className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-center text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => removeCombinedLink(pid)}
                        title="Remove product link"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add Any Extra Warehouse Product Link */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={extraProdSearch}
              onChange={(e) => setExtraProdSearch(e.target.value)}
              placeholder="Search extra product..."
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold text-xs w-44"
            />
            <select
              value={extraProdId}
              onChange={(e) => setExtraProdId(e.target.value)}
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl border-2 border-indigo-200 bg-white font-bold text-xs text-slate-900 cursor-pointer"
            >
              <option value="">-- Add Extra Warehouse Product to Combined Strategy --</option>
              {filteredExtraProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.code ? `[${p.code}]` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!extraProdId}
              onClick={handleAddExtraProductLink}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs disabled:opacity-40 cursor-pointer"
            >
              <Plus size={13} />
              <span>Add Link</span>
            </button>
          </div>
        </div>
      </div>

      {/* STEP 3: LIVE VERIFICATION PREVIEW */}
      {liveExecution && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-gradient-to-r from-slate-950 via-emerald-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
              <Sparkles size={14} className="text-amber-300" />
              <span>Step 3: Live Extraction &amp; Cross-Check Preview</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
              <span
                className={`px-2.5 py-0.5 rounded-full border ${
                  liveExecution.totalCheckStatus === 'matched'
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                    : liveExecution.totalCheckStatus === 'mismatch'
                    ? 'bg-rose-500/30 text-rose-200 border-rose-400/60'
                    : 'bg-white/10 text-slate-200 border-white/20'
                }`}
              >
                {liveExecution.totalCheckStatus === 'matched' ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 size={12} /> Total Row Matched 100%
                  </span>
                ) : liveExecution.totalCheckStatus === 'mismatch' ? (
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle size={12} /> {liveExecution.totalCheckNotes}
                  </span>
                ) : (
                  'No Total Row Checked'
                )}
              </span>

              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
                Total HH: {liveExecution.totalHh.toLocaleString()}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                Total Units: {liveExecution.totalQty.toLocaleString()}
              </span>
              {liveExecution.unmappedColumns.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950">
                  {liveExecution.unmappedColumns.length} Unmapped Col(s)
                </span>
              )}
            </div>
          </div>

          <div className="p-4 space-y-3">
            {liveExecution.plannedSummary.length > 0 && (
              <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-1.5">
                <div className="text-[10.5px] font-black uppercase text-indigo-900">
                  Top Summary Report Table Detected ({liveExecution.plannedSummary.length} Items)
                </div>
                <div className="flex flex-wrap gap-2">
                  {liveExecution.plannedSummary.map((ps, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] bg-white border border-indigo-200 rounded-lg px-2.5 py-1 font-bold text-slate-800"
                    >
                      {ps.raw_item}:{' '}
                      <span className="text-slate-500">Plan {ps.planned_qty}</span> •{' '}
                      <span className="text-emerald-700">Served {ps.served_qty}</span> •{' '}
                      <span className="text-amber-700">Rem {ps.pending_qty}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse text-xs min-w-[720px]">
                <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Date / Manifest</th>
                    <th className="py-2.5 px-3 text-center w-24">Day HH</th>
                    <th className="py-2.5 px-3">
                      Extracted Items (Qty + Item HH + Routed WH Product)
                    </th>
                    <th className="py-2.5 px-3 text-right w-24">Total Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(liveExecution.manifestBreakdown.length > 0
                    ? liveExecution.manifestBreakdown
                    : liveExecution.dailyRecords
                  ).map((rec, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 align-top font-bold text-slate-900">
                        <div>{rec.report_date || '-'}</div>
                        <div className="text-[10px] font-mono text-indigo-700 truncate max-w-[230px]">
                          {rec.manifest_name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-center">
                        <span className="inline-block px-2 py-0.5 rounded-lg bg-violet-100 text-violet-900 font-black">
                          {rec.total_hh} HH
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {rec.items.map((it, i2) => (
                            <span
                              key={i2}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold ${
                                it.routing_source === 'UNMAPPED'
                                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                                  : it.routing_source === 'COMBINED_LINK'
                                  ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              }`}
                            >
                              <span className="text-slate-500 font-mono text-[10px]">
                                {it.raw_column}
                              </span>
                              <span>→</span>
                              <span>{it.product_name}</span>
                              <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white font-mono text-[10px]">
                                {it.qty}
                              </span>
                              <span className="text-[10px] text-violet-700">({it.item_hh} HH)</span>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-black text-emerald-700">
                        {rec.total_qty.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* LIVE SERVER & SAVED SCANS SAMPLE PICKER MODAL */}
      <LiveSamplePickerModal
        open={livePickerOpen}
        initialMode={livePickerInitialMode}
        todayGmt6={todayGmt6}
        sites={sites}
        catalogReports={catalogReports}
        manifests={manifests as unknown as StudioManifestLite[]}
        workers={workers}
        onClose={() => setLivePickerOpen(false)}
        onSampleLoaded={handleLiveGridSampleLoaded}
      />

      {/* 2-OPTION PRODUCT RE-ROUTING MODAL WITH SMART SUGGESTED PRODUCTS */}
      {routingCubeHeader && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          onClick={() => !savingRoute && setRoutingCubeHeader(null)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-indigo-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <p className="text-[10px] font-black uppercase text-cyan-300 tracking-wider">
                  Dynamic Product Re-Routing
                </p>
                <h4 className="text-sm font-black mt-0.5">
                  Connect GDT Column: &ldquo;{routingCubeHeader}&rdquo;
                </h4>
              </div>
              <button
                type="button"
                disabled={savingRoute}
                onClick={() => setRoutingCubeHeader(null)}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto custom-scrollbar">
              {smartSuggestions.length > 0 && (
                <div className="p-3 rounded-xl bg-gradient-to-br from-emerald-50/80 to-indigo-50/70 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-emerald-900">
                    <Sparkles size={13} className="text-amber-500" />
                    <span>Smart Suggested Products (Click to Select)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {smartSuggestions.map((sugg) => {
                      const isPicked = routeSelectedProductId === sugg.product.id;
                      return (
                        <button
                          key={sugg.product.id}
                          type="button"
                          onClick={() => setRouteSelectedProductId(sugg.product.id)}
                          className={`px-2.5 py-1.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-1.5 ${
                            isPicked
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white text-slate-800 border-emerald-300 hover:bg-emerald-50'
                          }`}
                        >
                          <span className="font-extrabold text-[11px]">
                            {sugg.product.name}
                            {sugg.product.code ? ` [${sugg.product.code}]` : ''}
                          </span>
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase shrink-0 ${
                              isPicked
                                ? 'bg-white/20 text-white'
                                : sugg.reason === 'Manifest + Name'
                                ? 'bg-emerald-100 text-emerald-800'
                                : sugg.reason === 'Manifest Default'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {sugg.reason}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-black uppercase text-slate-600 text-[10.5px]">
                  Select Warehouse Product *
                </label>
                <input
                  type="text"
                  value={routeProductSearch}
                  onChange={(e) => setRouteProductSearch(e.target.value)}
                  placeholder="Search warehouse product by name or code..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold outline-none focus:border-indigo-500"
                />
                <select
                  value={routeSelectedProductId}
                  onChange={(e) => setRouteSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2.5 border-2 border-indigo-300 rounded-xl bg-white font-bold text-slate-900 cursor-pointer"
                >
                  <option value="">-- Select Warehouse Product --</option>
                  {pickerManifestProducts.length > 0 && (
                    <optgroup label="★ Linked DP-Manifest Products">
                      {pickerManifestProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          ★ {p.name} {p.code ? `[${p.code}]` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="All Warehouse Products">
                    {pickerOtherProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.code ? `[${p.code}]` : ''}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="space-y-2">
                <label className="block font-black uppercase text-slate-600 text-[10.5px]">
                  Routing Scope (2 Options)
                </label>

                <label
                  className={`block p-3 rounded-xl border-2 cursor-pointer transition ${
                    routeScopeChoice === 'STRATEGY_DEFAULT'
                      ? 'bg-emerald-50 border-emerald-500'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="routeScopeChoice"
                      checked={routeScopeChoice === 'STRATEGY_DEFAULT'}
                      onChange={() => setRouteScopeChoice('STRATEGY_DEFAULT')}
                      className="mt-0.5 accent-emerald-600"
                    />
                    <div>
                      <div className="font-black text-slate-900">
                        Option 1: Strategy Default (Current &amp; Future Matching Manifests)
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Applies automatically to all manifests using this strategy (e.g. all
                        Pressure Cooker or NFI BIE manifests).
                      </p>
                    </div>
                  </div>
                </label>

                <label
                  className={`block p-3 rounded-xl border-2 transition ${
                    !liveExecution?.manifestId
                      ? 'opacity-50 cursor-not-allowed bg-slate-50 border-slate-200'
                      : routeScopeChoice === 'MANIFEST_OVERRIDE'
                      ? 'bg-purple-50 border-purple-500 cursor-pointer'
                      : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="routeScopeChoice"
                      disabled={!liveExecution?.manifestId}
                      checked={routeScopeChoice === 'MANIFEST_OVERRIDE'}
                      onChange={() => setRouteScopeChoice('MANIFEST_OVERRIDE')}
                      className="mt-0.5 accent-purple-600"
                    />
                    <div>
                      <div className="font-black text-slate-900">
                        Option 2: Only Current Manifest Override
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {liveExecution?.manifestId
                          ? `Overrides "${routingCubeHeader}" ONLY for "${liveExecution.manifestName}" (ideal when product model changes for one manifest).`
                          : 'Load a sample matching an existing dp-manifest to enable per-manifest override.'}
                      </p>
                    </div>
                  </div>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeApplyPrevious}
                    onChange={(e) => setRouteApplyPrevious(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  <span>Also update previously saved GDT V2 records with this product mapping</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeAttachDpManifest}
                    onChange={(e) => setRouteAttachDpManifest(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>
                    Safely align &amp; attach product inside <code>dp-manifests</code> (additive
                    merge)
                  </span>
                </label>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={savingRoute}
                onClick={() => setRoutingCubeHeader(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingRoute || !routeSelectedProductId}
                onClick={handleConfirmQuickRoute}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm disabled:opacity-45 cursor-pointer"
              >
                {savingRoute ? 'Saving Route...' : 'Save Product Connection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}