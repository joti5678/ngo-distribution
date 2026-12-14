export type StrategyScope = 'DAILY' | 'SUMMARY';

export type ReportCategoryV2 =
  | 'daily_reporting'
  | 'summary_reporting'
  | 'details_beneficiary'
  | 'direct_summary';

export type HhRuleMode =
  | 'item_row_hh'
  | 'shared_day_hh'
  | 'sum_all_rows'
  | 'max_row_hh'
  | 'from_manifest_rule'
  | 'match_qty_sum'
  | 'match_qty_max'
  | 'none';

export type ManifestHhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';

export type CubeColumnRole =
  | 'DATE'
  | 'HH_COUNT'
  | 'MANIFEST_NAME'
  | 'PRODUCT_QTY'
  | 'IGNORE';

export type ProductLinkSourceType = 'COLUMN' | 'HH_COUNT' | 'MIRROR_PRODUCT';

export type RecordStatusV2 = 'TEST' | 'FINAL';
export type SourceTypeV2 = 'LIVE_SCAN' | 'FILE_UPLOAD' | 'SUMMARY_SYNC';

export interface StrategyColumnCube {
  header: string;
  role: CubeColumnRole | 'PRODUCT_LINK';
  /** Optional default warehouse product ID attached to this cube or link */
  product_id?: string | null;
  qty_multiplier?: number;
  /** Used when role === 'PRODUCT_LINK' (Combined Manifest Product / Extra Item rule) */
  source_type?: ProductLinkSourceType;
  /** GDT column header (COLUMN), '__HH__' (HH_COUNT), or source warehouse product_id (MIRROR_PRODUCT) */
  source_ref?: string | null;
}

export interface ManifestTypeRef {
  id: string;
  name: string;
  match_keywords?: string[] | null;
  default_report_category?: string | null;
  default_source_daily_report?: string | null;
  hh_calc_mode?: ManifestHhCalcMode | string | null;
  is_active?: boolean;
}

export interface TypeDefaultProductRef {
  id?: string;
  manifest_type_id: string;
  product_id: string;
  qty_per_hh: number;
  report_column_header?: string | null;
  sort_order?: number;
}

export interface GdtStrategyRecord {
  id: string;
  name: string;
  strategy_scope: StrategyScope;
  report_category: ReportCategoryV2;
  priority: number;
  is_active: boolean;
  linked_manifest_types?: string[];
  report_title_keywords: string[];
  manifest_name_keywords: string[];
  required_headers: string[];
  hh_rule_mode: HhRuleMode;
  forward_fill_dates: boolean;
  prefer_data_rows_over_total: boolean;
  cross_check_total_row: boolean;
  multi_manifest_mode: boolean;
  column_cubes: StrategyColumnCube[];
  notes?: string | null;
}

export interface ProductRouteRecord {
  id: string;
  strategy_id: string | null;
  manifest_id: string | null;
  route_scope: 'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE';
  raw_column_name: string;
  normalized_column_key: string;
  product_id: string;
  qty_multiplier: number;
  is_active: boolean;
}

export interface MasterManifestRef {
  id: string;
  title: string;
  portal_site_id?: string | null;
  portal_manifest_name?: string | null;
  camp_id?: string | null;
  distribution_point_id?: string | null;
  manifest_type?: string | null;
  hh_calc_mode?: ManifestHhCalcMode | string | null;
  effective_hh_calc_mode?: ManifestHhCalcMode;
  items?: {
    product_id: string;
    report_column_header?: string | null;
    qty_per_hh?: number;
  }[];
}

export interface ProductRef {
  id: string;
  name: string;
  code?: string | null;
  unit_type?: string | null;
  product_type?: string | null;
}

export interface ProductSuggestion {
  product: ProductRef;
  score: number;
  reason: 'Manifest Default' | 'Name Match' | 'Manifest + Name';
}

export interface ExtractedTableGrid {
  sectionTitle: string;
  headers: string[];
  dataRows: string[][];
  totalRow: string[] | null;
}

export interface ParsedSheetResult {
  sheetName: string;
  isPrimaryCandidate: boolean;
  rowCount: number;
  reportTitle: string;
  manifestName: string;
  manifestCreatedDate: string | null;
  beginDate: string | null;
  endDate: string | null;
  singleDate: string | null;
  periodRaw: string;
  detectedScope: StrategyScope;
  summaryTable: ExtractedTableGrid | null;
  mainTable: ExtractedTableGrid | null;
  allTables: ExtractedTableGrid[];
}

export interface ParsedItemLine {
  raw_column: string;
  normalized_key: string;
  product_id: string | null;
  product_name: string;
  product_code: string | null;
  qty: number;
  item_hh: number;
  routing_source:
    | 'MANIFEST_OVERRIDE'
    | 'STRATEGY_DEFAULT'
    | 'COMBINED_LINK'
    | 'DP_MANIFEST_ITEM'
    | 'UNMAPPED';
}

export interface ParsedDayRecord {
  report_date: string;
  manifest_name: string;
  manifest_id: string | null;
  manifest_created_date: string | null;
  total_hh: number;
  total_qty: number;
  unmapped_count: number;
  items: ParsedItemLine[];
}

export interface PlannedSummaryLine {
  raw_item: string;
  planned_qty: number;
  served_qty: number;
  pending_qty: number;
  served_pct: number | null;
}

export interface StrategyExecutionOutput {
  matchedStrategy: GdtStrategyRecord | null;
  scope: StrategyScope;
  reportTitle: string;
  manifestName: string;
  manifestId: string | null;
  manifestCreatedDate: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  detectedColumns: string[];
  columnRoles: Record<string, CubeColumnRole>;
  dailyRecords: ParsedDayRecord[];
  plannedSummary: PlannedSummaryLine[];
  manifestBreakdown: ParsedDayRecord[];
  totalHh: number;
  totalQty: number;
  unmappedColumns: string[];
  totalCheckStatus: 'matched' | 'mismatch' | 'not_checked';
  totalCheckNotes: string;
}