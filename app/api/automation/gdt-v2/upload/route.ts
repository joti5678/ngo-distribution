import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { getTodayGmt6, resolveWarehouseAuth } from '@/lib/warehouseServer';
import {
  detectBestStrategy,
  executeStrategyOnSheet,
  matchMasterManifest,
} from '@/lib/gdtV2/engine';
import { parseUploadedGdtFile } from '@/lib/gdtV2/serverFileParser';
import {
  GdtStrategyRecord,
  ManifestHhCalcMode,
  MasterManifestRef,
  ProductRef,
  ProductRouteRecord,
  RecordStatusV2,
  StrategyScope,
} from '@/lib/gdtV2/types';

export const maxDuration = 60;

function isValidManifestHhMode(val: any): val is ManifestHhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

async function loadEngineContext(supabase: ReturnType<typeof getGdtAdminSupabase>) {
  const [
    { data: strategies, error: sErr },
    { data: routes, error: rErr },
    { data: rawManifests, error: mErr },
    { data: manifestItems, error: miErr },
    { data: manifestTypes, error: mtErr },
    { data: products, error: pErr },
  ] = await Promise.all([
    supabase
      .from('gdt_v2_strategies')
      .select('*')
      .eq('is_active', true)
      .order('priority', { ascending: true }),
    supabase.from('gdt_v2_product_routes').select('*').eq('is_active', true),
    supabase
      .from('manifests')
      .select(
        'id, title, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, hh_calc_mode'
      )
      .is('deleted_at', null)
      .limit(1200),
    supabase
      .from('manifest_items')
      .select('manifest_id, product_id, report_column_header, qty_per_hh')
      .order('sort_order', { ascending: true }),
    supabase.from('manifest_types').select('name, hh_calc_mode'),
    supabase.from('products').select('id, name, code, unit_type, product_type'),
  ]);

  if (sErr) throw sErr;
  if (rErr) throw rErr;
  if (mErr) throw mErr;
  if (miErr) throw miErr;
  if (mtErr) throw mtErr;
  if (pErr) throw pErr;

  const typeHhModeMap = new Map<string, ManifestHhCalcMode>();
  for (const mt of manifestTypes || []) {
    if (mt.name && isValidManifestHhMode(mt.hh_calc_mode)) {
      typeHhModeMap.set(String(mt.name).trim().toLowerCase(), mt.hh_calc_mode);
    }
  }

  const itemsByManifest: Record<string, any[]> = {};
  for (const it of manifestItems || []) {
    const mid = String(it.manifest_id);
    if (!itemsByManifest[mid]) itemsByManifest[mid] = [];
    itemsByManifest[mid].push({
      product_id: it.product_id,
      report_column_header: it.report_column_header || null,
      qty_per_hh: Number(it.qty_per_hh) || 1,
    });
  }

  const manifests: MasterManifestRef[] = (rawManifests || []).map((m: any) => {
    const effectiveHhMode: ManifestHhCalcMode = isValidManifestHhMode(m.hh_calc_mode)
      ? m.hh_calc_mode
      : typeHhModeMap.get(String(m.manifest_type || '').trim().toLowerCase()) || 'sum_item_hh';

    return {
      ...m,
      effective_hh_calc_mode: effectiveHhMode,
      items: itemsByManifest[String(m.id)] || [],
    };
  });

  return {
    strategies: (strategies || []) as GdtStrategyRecord[],
    routes: (routes || []) as ProductRouteRecord[],
    manifests,
    products: (products || []) as ProductRef[],
  };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const formData = await req.formData();
    const mode = String(formData.get('mode') || 'preview').toLowerCase();
    const recordStatus: RecordStatusV2 =
      String(formData.get('record_status') || 'TEST').toUpperCase() === 'FINAL' ? 'FINAL' : 'TEST';
    const forcedScopeRaw = String(formData.get('forced_scope') || 'AUTO').toUpperCase();
    const forcedScope: StrategyScope | undefined =
      forcedScopeRaw === 'DAILY' || forcedScopeRaw === 'SUMMARY'
        ? (forcedScopeRaw as StrategyScope)
        : undefined;
    const fallbackDate = String(formData.get('fallback_date') || '').trim();

    let selectedSheetsMap: Record<string, string> = {};
    let strategyOverridesMap: Record<string, string> = {};
    try {
      const sRaw = formData.get('selected_sheets');
      if (typeof sRaw === 'string' && sRaw.trim()) selectedSheetsMap = JSON.parse(sRaw);
    } catch {
      selectedSheetsMap = {};
    }
    try {
      const stRaw = formData.get('strategy_overrides');
      if (typeof stRaw === 'string' && stRaw.trim()) strategyOverridesMap = JSON.parse(stRaw);
    } catch {
      strategyOverridesMap = {};
    }

    const rawEntries = formData.getAll('files');
    const files: File[] = rawEntries.filter((e): e is File => e instanceof File);

    if (files.length === 0) {
      return NextResponse.json({ error: 'Please select at least one report file.' }, { status: 400 });
    }

    const supabase = getGdtAdminSupabase();
    const ctx = await loadEngineContext(supabase);
    const todayGmt6 = getTodayGmt6();
    const effectiveFallbackDate = fallbackDate || todayGmt6;
    const nowIso = new Date().toISOString();
    const actorLabel = auth.userEmail || auth.userName || 'System';

    const strategyById: Record<string, GdtStrategyRecord> = {};
    for (const s of ctx.strategies) strategyById[s.id] = s;

    const manifestById: Record<string, MasterManifestRef> = {};
    for (const m of ctx.manifests) manifestById[m.id] = m;

    const previewItems: any[] = [];
    let savedDailyCount = 0;
    let savedSummaryCount = 0;
    let errorCount = 0;
    const warnings: string[] = [];
    const highlights: string[] = [];

    for (const file of files) {
      const buf = Buffer.from(await file.arrayBuffer());
      const parsedFile = parseUploadedGdtFile(buf, file.name);

      if (!parsedFile.ok || parsedFile.sheets.length === 0) {
        errorCount++;
        warnings.push(`${file.name}: ${parsedFile.error || 'Could not parse file.'}`);
        previewItems.push({
          fileName: file.name,
          fileType: parsedFile.fileType,
          ok: false,
          isScannedPdf: Boolean(parsedFile.isScannedPdf),
          error: parsedFile.error || 'Could not parse file.',
          availableSheets: [],
        });
        continue;
      }

      const preferredSheetName = selectedSheetsMap[file.name];
      const chosenSheet =
        (preferredSheetName
          ? parsedFile.sheets.find((s) => s.sheetName === preferredSheetName)
          : null) ||
        parsedFile.sheets.find((s) => s.isPrimaryCandidate) ||
        parsedFile.sheets[0];

      const matchedTopManifest = matchMasterManifest(chosenSheet.manifestName, ctx.manifests);

      const overrideStratId = strategyOverridesMap[file.name];
      const strategy =
        (overrideStratId && strategyById[overrideStratId]) ||
        detectBestStrategy(chosenSheet, ctx.strategies, forcedScope, matchedTopManifest);

      const dateMissingInFile =
        !chosenSheet.singleDate && !chosenSheet.beginDate && !chosenSheet.endDate;

      const execOut = executeStrategyOnSheet({
        sheet: chosenSheet,
        strategy,
        routes: ctx.routes,
        manifests: ctx.manifests,
        products: ctx.products,
        fallbackDate: fallbackDate || null,
      });

      const effectiveScope: StrategyScope = forcedScope || execOut.scope;

      if (dateMissingInFile && !fallbackDate) {
        warnings.push(
          `${file.name}: No date detected inside file — select an Optional Fallback Date above or it will save under Today (${todayGmt6}).`
        );
      }
      if (execOut.unmappedColumns.length > 0) {
        warnings.push(
          `${file.name}: ${execOut.unmappedColumns.length} unmapped column(s) (${execOut.unmappedColumns.join(', ')})`
        );
      }
      if (execOut.totalCheckStatus === 'mismatch') {
        warnings.push(`${file.name}: ${execOut.totalCheckNotes}`);
      }

      if (mode === 'save') {
        if (effectiveScope === 'SUMMARY') {
          const topMan = execOut.manifestId ? manifestById[execOut.manifestId] : null;
          const periodFrom = execOut.periodFrom || effectiveFallbackDate;
          const periodTo = execOut.periodTo || periodFrom;

          const { data: existingSum } = await supabase
            .from('gdt_v2_summary_store')
            .select('id')
            .eq('manifest_name', execOut.manifestName)
            .eq('period_from', periodFrom)
            .eq('period_to', periodTo)
            .eq('sheet_name', chosenSheet.sheetName)
            .eq('record_status', recordStatus)
            .limit(1)
            .maybeSingle();

          const sumPayload = {
            record_status: recordStatus,
            source_type: 'FILE_UPLOAD',
            report_category:
              strategy?.report_category === 'direct_summary'
                ? 'direct_summary'
                : 'summary_reporting',
            portal_site_id: topMan?.portal_site_id || null,
            manifest_id: topMan?.id || null,
            manifest_name: execOut.manifestName,
            manifest_created_date: execOut.manifestCreatedDate,
            distribution_point_id: topMan?.distribution_point_id || null,
            camp_id: topMan?.camp_id || null,
            strategy_id: strategy?.id || null,
            report_name: execOut.reportTitle,
            sheet_name: chosenSheet.sheetName,
            period_from: periodFrom,
            period_to: periodTo,
            total_hh: execOut.totalHh,
            total_qty: execOut.totalQty,
            daily_days_count: execOut.dailyRecords.length,
            unmapped_count: execOut.unmappedColumns.length,
            total_check_status: execOut.totalCheckStatus,
            planned_summary: execOut.plannedSummary,
            daily_breakdown: execOut.dailyRecords,
            manifest_breakdown: execOut.manifestBreakdown,
            raw_tables: chosenSheet.allTables,
            source_file_name: file.name,
            finalized_at: recordStatus === 'FINAL' ? nowIso : null,
            finalized_by: recordStatus === 'FINAL' ? actorLabel : null,
            created_by: actorLabel,
            updated_at: nowIso,
          };

          if (existingSum?.id) {
            const { error } = await supabase
              .from('gdt_v2_summary_store')
              .update(sumPayload)
              .eq('id', existingSum.id);
            if (error) throw error;
          } else {
            const { error } = await supabase.from('gdt_v2_summary_store').insert(sumPayload);
            if (error) throw error;
          }

          savedSummaryCount++;
          highlights.push(
            `[Summary ${recordStatus}] ${execOut.manifestName} (${periodFrom} → ${periodTo}, ${execOut.totalQty.toLocaleString()} units)`
          );
        } else {
          const parsedRows =
            execOut.dailyRecords.length > 0 ? execOut.dailyRecords : execOut.manifestBreakdown;

          const targetRecords =
            parsedRows.length > 0
              ? parsedRows
              : [
                  {
                    report_date: execOut.periodTo || execOut.periodFrom || effectiveFallbackDate,
                    manifest_name: execOut.manifestName,
                    manifest_id: execOut.manifestId,
                    manifest_created_date: execOut.manifestCreatedDate,
                    total_hh: 0,
                    total_qty: 0,
                    unmapped_count: 0,
                    items: [],
                  },
                ];

          for (const rec of targetRecords) {
            const matchedMan = rec.manifest_id
              ? manifestById[rec.manifest_id]
              : matchMasterManifest(rec.manifest_name, ctx.manifests);
            const reportDate = rec.report_date || execOut.periodTo || effectiveFallbackDate;

            const { data: existingDaily } = await supabase
              .from('gdt_v2_daily_store')
              .select('id')
              .eq('manifest_name', rec.manifest_name)
              .eq('report_date', reportDate)
              .eq('record_status', recordStatus)
              .limit(1)
              .maybeSingle();

            const dailyPayload = {
              record_status: recordStatus,
              source_type: 'FILE_UPLOAD',
              report_category: strategy?.report_category || 'daily_reporting',
              portal_site_id: matchedMan?.portal_site_id || null,
              manifest_id: matchedMan?.id || null,
              manifest_name: rec.manifest_name,
              manifest_created_date: rec.manifest_created_date,
              distribution_point_id: matchedMan?.distribution_point_id || null,
              camp_id: matchedMan?.camp_id || null,
              strategy_id: strategy?.id || null,
              report_name: execOut.reportTitle,
              report_date: reportDate,
              total_hh: rec.total_hh,
              total_qty: rec.total_qty,
              unmapped_count: rec.unmapped_count,
              total_check_status: execOut.totalCheckStatus,
              total_check_notes: execOut.totalCheckNotes,
              item_lines: rec.items,
              raw_grid: chosenSheet.mainTable || null,
              source_file_name: file.name,
              finalized_at: recordStatus === 'FINAL' ? nowIso : null,
              finalized_by: recordStatus === 'FINAL' ? actorLabel : null,
              created_by: actorLabel,
              updated_at: nowIso,
            };

            if (existingDaily?.id) {
              const { error } = await supabase
                .from('gdt_v2_daily_store')
                .update(dailyPayload)
                .eq('id', existingDaily.id);
              if (error) throw error;
            } else {
              const { error } = await supabase.from('gdt_v2_daily_store').insert(dailyPayload);
              if (error) throw error;
            }

            savedDailyCount++;
          }

          highlights.push(
            `[Daily ${recordStatus}] ${execOut.manifestName} (${targetRecords.length} day record(s), ${execOut.totalQty.toLocaleString()} units)`
          );
        }
      }

      previewItems.push({
        fileName: file.name,
        fileType: parsedFile.fileType,
        ok: true,
        dateMissingInFile,
        usedFallbackDate: dateMissingInFile && Boolean(fallbackDate),
        selectedSheet: chosenSheet.sheetName,
        availableSheets: parsedFile.sheets.map((s) => ({
          sheetName: s.sheetName,
          isPrimaryCandidate: s.isPrimaryCandidate,
          rowCount: s.rowCount,
        })),
        detectedScope: effectiveScope,
        strategyId: strategy?.id || null,
        strategyName: strategy?.name || 'Auto Heuristic (DP-Manifest Auto-Match)',
        reportTitle: execOut.reportTitle,
        manifestName: execOut.manifestName,
        manifestId: execOut.manifestId,
        manifestCreatedDate: execOut.manifestCreatedDate,
        periodFrom: execOut.periodFrom || fallbackDate || null,
        periodTo: execOut.periodTo || fallbackDate || null,
        totalHh: execOut.totalHh,
        totalQty: execOut.totalQty,
        dailyDaysCount: execOut.dailyRecords.length,
        manifestBreakdownCount: execOut.manifestBreakdown.length,
        plannedSummaryCount: execOut.plannedSummary.length,
        unmappedColumns: execOut.unmappedColumns,
        totalCheckStatus: execOut.totalCheckStatus,
        totalCheckNotes: execOut.totalCheckNotes,
        rawTable: chosenSheet.mainTable || null,
        dailyRecords: execOut.dailyRecords.slice(0, 40),
        manifestBreakdown: execOut.manifestBreakdown.slice(0, 40),
        plannedSummary: execOut.plannedSummary,
      });
    }

    return NextResponse.json({
      ok: true,
      mode,
      record_status: recordStatus,
      files_total: files.length,
      error_count: errorCount,
      saved_daily_count: savedDailyCount,
      saved_summary_count: savedSummaryCount,
      highlights,
      warnings,
      items: previewItems,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Bulk file upload processing failed.' },
      { status: 500 }
    );
  }
}