import zlib from 'zlib';
import { getGdtAdminSupabase } from '@/lib/gdtServer';

export const BUCKET_NAME = 'system-backups';

// Parent -> Child সঠিক Foreign Key ক্রম (Restore-এর সময় এই ক্রমেই ডেটা বসবে)
export const CORE_BACKUP_TABLES = [
  'app_settings',
  'app_menus',
  'app_routes',
  'system_roles',
  'system_pages',
  'page_access',
  'user_roles',
  'role_route_access',
  'profiles',
  'categories',
  'warehouses',
  'distribution_points',
  'partners',
  'products',
  'product_groups',
  'product_group_items',
  'user_warehouses',
  'user_dps',
  'warehouse_mappings',
  'manifest_types',
  'manifest_type_default_products',
  'manifest_product_keyword_rules',
  'dp_dashboard_settings',
  'dp_name_mapping',
  'report_builder_settings',
  'report_configurations',
  'automation_settings',
  'gdt_system_settings',
  'gdt_sites',
  'gdt_camps',
  'gdt_report_catalog',
  'gdt_query_presets',
  'manifests',
  'manifest_items',
  'holiday_calendar',
  'lpg_refill_targets',
  'lpg_monthly_backlogs',
  'inventory',
  'warehouse_stocks',
  'stock_transfers',
  'stock_transfer_items',
  'distributions',
  'distribution_items',
  'inventory_transactions',
  'stock_transactions',
  'donor_warehouse_stock',
];

export const OPTIONAL_LOG_TABLES = [
  'product_audit_logs',
  'automation_logs',
  'gdt_live_results',
  'gdt_report_manifests',
  'cuboid_jobs',
  'gdt_jobs',
];

export function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getTimestampSlugGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh = String(nowGmt6.getUTCHours()).padStart(2, '0');
  const mi = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ss = String(nowGmt6.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}_${hh}-${mi}-${ss}`;
}

async function fetchAllRowsFromTable(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  table: string
): Promise<any[]> {
  const rows: any[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (offset < 25000) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .range(offset, offset + pageSize - 1);

    if (error) {
      break;
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}

export async function runDatabaseBackupJob(params: {
  backupType: 'manual' | 'auto' | 'pre_restore';
  includeLogs: boolean;
  notes?: string | null;
  createdById?: string | null;
  createdByName?: string | null;
  createdByEmail?: string | null;
}) {
  const supabase = getGdtAdminSupabase();
  const tablesToBackup = params.includeLogs
    ? [...CORE_BACKUP_TABLES, ...OPTIONAL_LOG_TABLES]
    : [...CORE_BACKUP_TABLES];

  const tablesData: Record<string, any[]> = {};
  const tablesSummary: Record<string, number> = {};
  let totalRows = 0;
  let tableCount = 0;

  for (let i = 0; i < tablesToBackup.length; i += 4) {
    const batch = tablesToBackup.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(async (tbl) => ({
        tbl,
        rows: await fetchAllRowsFromTable(supabase, tbl),
      }))
    );
    for (const r of results) {
      tablesData[r.tbl] = r.rows;
      tablesSummary[r.tbl] = r.rows.length;
      totalRows += r.rows.length;
      tableCount += 1;
    }
  }

  const slug = getTimestampSlugGmt6();
  const backupName = `DB_Backup_${params.backupType.toUpperCase()}_${slug}.json.gz`;
  const storagePath = `backups/${backupName}`;

  const snapshotPayload = {
    version: '1.0',
    created_at_iso: new Date().toISOString(),
    created_date_gmt6: getTodayGmt6(),
    backup_type: params.backupType,
    table_order: tablesToBackup,
    tables_summary: tablesSummary,
    tables: tablesData,
  };

  const jsonBuffer = Buffer.from(JSON.stringify(snapshotPayload), 'utf8');
  const gzBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });

  const { error: uploadErr } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(storagePath, gzBuffer, {
      contentType: 'application/gzip',
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  const { data: savedRow, error: dbErr } = await supabase
    .from('database_backups')
    .insert([
      {
        backup_name: backupName,
        backup_type: params.backupType,
        storage_path: storagePath,
        file_size_bytes: gzBuffer.length,
        table_count: tableCount,
        total_rows: totalRows,
        tables_summary: tablesSummary,
        status: 'completed',
        notes: params.notes || null,
        created_by_id: params.createdById || null,
        created_by_name: params.createdByName || 'System',
        created_by_email: params.createdByEmail || null,
      },
    ])
    .select('*')
    .single();

  if (dbErr) throw dbErr;

  return savedRow;
}

export async function pruneExpiredBackups(retentionDays: number): Promise<number> {
  if (!retentionDays || retentionDays <= 0) return 0;
  const supabase = getGdtAdminSupabase();
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  const { data: oldRows } = await supabase
    .from('database_backups')
    .select('id, storage_path')
    .lt('created_at', cutoffIso);

  if (!oldRows || oldRows.length === 0) return 0;

  const paths = oldRows.map((r: any) => r.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await supabase.storage.from(BUCKET_NAME).remove(paths);
  }

  const ids = oldRows.map((r: any) => r.id);
  await supabase.from('database_backups').delete().in('id', ids);
  return ids.length;
}

export async function restoreSnapshotToDatabase(snapshot: any) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.tables) {
    throw new Error('Invalid backup file format. Missing "tables" payload.');
  }

  const supabase = getGdtAdminSupabase();
  const tablesObj: Record<string, any[]> = snapshot.tables;
  const orderedTables: string[] = Array.isArray(snapshot.table_order)
    ? snapshot.table_order
    : [...CORE_BACKUP_TABLES, ...OPTIONAL_LOG_TABLES];

  let restoredTables = 0;
  let restoredRows = 0;
  const errors: string[] = [];

  for (const tbl of orderedTables) {
    const rows = tablesObj[tbl];
    if (!Array.isArray(rows) || rows.length === 0) continue;

    const sortedRows =
      tbl === 'app_menus'
        ? [...rows].sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0))
        : rows;

    const chunkSize = 250;
    let tableHadSuccess = false;

    for (let i = 0; i < sortedRows.length; i += chunkSize) {
      const chunk = sortedRows.slice(i, i + chunkSize);
      const { error } = await supabase.from(tbl).upsert(chunk, { ignoreDuplicates: false });
      if (error) {
        errors.push(`[${tbl}] ${error.message}`);
        break;
      } else {
        restoredRows += chunk.length;
        tableHadSuccess = true;
      }
    }

    if (tableHadSuccess) restoredTables += 1;
  }

  return { restoredTables, restoredRows, errors };
}