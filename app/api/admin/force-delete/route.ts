import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { extractClientIp } from '@/lib/authSession';
import {
  getGlobalMasterPasswordStatus,
  verifyGlobalMasterPassword,
} from '@/lib/masterPassword';

export const maxDuration = 60;

interface DatasetDefinition {
  key: string;
  category: 'Warehouse' | 'Distribution Point' | 'Catalog' | 'Admin Panel';
  label: string;
  description: string;
  supportsDateRange: boolean;
  dangerLevel: 'medium' | 'high' | 'critical';
  subSteps: string[];
}

const DATASETS: DatasetDefinition[] = [
  // ================= WAREHOUSE =================
  {
    key: 'wh_all_txns',
    category: 'Warehouse',
    label: 'All Warehouse Transactions',
    description: 'Clears all records in inventory_transactions and stock_transactions.',
    supportsDateRange: true,
    dangerLevel: 'high',
    subSteps: ['wh_all_txns'],
  },
  {
    key: 'wh_bulk_entry',
    category: 'Warehouse',
    label: 'Bulk Entry / Receive Transactions',
    description: 'Clears Stock Entry, Initial Entry, and Receive ledger records.',
    supportsDateRange: true,
    dangerLevel: 'medium',
    subSteps: ['wh_bulk_entry'],
  },
  {
    key: 'wh_transfers',
    category: 'Warehouse',
    label: 'Transfer Transactions',
    description: 'Clears stock_transfer_items, stock_transfers, and transfer ledger entries.',
    supportsDateRange: true,
    dangerLevel: 'high',
    subSteps: ['wh_transfers'],
  },
  {
    key: 'wh_gap_damage',
    category: 'Warehouse',
    label: 'Gap & Damage Transactions',
    description: 'Clears all damage, shortage, gap, and loss deduction logs.',
    supportsDateRange: true,
    dangerLevel: 'medium',
    subSteps: ['wh_gap_damage'],
  },
  {
    key: 'wh_current_stock',
    category: 'Warehouse',
    label: 'Current Stock Data',
    description: 'Wipes live warehouse inventory balances (inventory & warehouse_stocks).',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: ['wh_current_stock'],
  },
  {
    key: 'wh_donor_stock',
    category: 'Warehouse',
    label: 'Donor CUBOID Stock & Sync Logs',
    description: 'Clears donor_warehouse_stock snapshots and cuboid_jobs history.',
    supportsDateRange: true,
    dangerLevel: 'medium',
    subSteps: ['wh_donor_stock'],
  },
  {
    key: 'wh_all_above',
    category: 'Warehouse',
    label: 'All Warehouse Data at Once',
    description:
      'Wipes Transfers, Gap/Damage, Bulk Entries, All Warehouse Transactions & Current Stock together.',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: ['wh_transfers', 'wh_gap_damage', 'wh_bulk_entry', 'wh_all_txns', 'wh_current_stock'],
  },

  // ================= DISTRIBUTION POINT =================
  {
    key: 'dp_manifests',
    category: 'Distribution Point',
    label: 'All Manifests',
    description: 'Deletes manifest_items and manifests (cascades linked distribution_items).',
    supportsDateRange: true,
    dangerLevel: 'high',
    subSteps: ['dp_manifests'],
  },
  {
    key: 'dp_reports',
    category: 'Distribution Point',
    label: 'All Distribution Reports',
    description:
      'Deletes distribution_items, distributions, and linked distribution ledger entries.',
    supportsDateRange: true,
    dangerLevel: 'high',
    subSteps: ['dp_reports'],
  },
  {
    key: 'dp_gdt_live',
    category: 'Distribution Point',
    label: 'All GDT Live & Report Data',
    description: 'Deletes gdt_live_results, gdt_jobs, and gdt_report_manifests.',
    supportsDateRange: true,
    dangerLevel: 'medium',
    subSteps: ['dp_gdt_live'],
  },
  {
    key: 'dp_holiday_calendar',
    category: 'Distribution Point',
    label: 'Holiday Calendar',
    description: 'Deletes recorded holidays, weekends, and shift rules from holiday_calendar.',
    supportsDateRange: true,
    dangerLevel: 'medium',
    subSteps: ['dp_holiday_calendar'],
  },
  {
    key: 'dp_lpg_targets',
    category: 'Distribution Point',
    label: 'LPG Target Data',
    description: 'Deletes daily LPG refill targets and monthly backlogs.',
    supportsDateRange: true,
    dangerLevel: 'high',
    subSteps: ['dp_lpg_targets'],
  },
  {
    key: 'dp_all_above',
    category: 'Distribution Point',
    label: 'All Distribution Point Data at Once',
    description:
      'Wipes Distribution Reports, Manifests, GDT Live Data, Holiday Calendar & LPG Targets together.',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: [
      'dp_reports',
      'dp_manifests',
      'dp_gdt_live',
      'dp_holiday_calendar',
      'dp_lpg_targets',
    ],
  },

  // ================= CATALOG =================
  {
    key: 'cat_products',
    category: 'Catalog',
    label: 'All Product Catalog',
    description:
      'Wipes product_group_items, product_groups, product_audit_logs, type default products & products.',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: ['cat_products'],
  },
  {
    key: 'cat_packages',
    category: 'Catalog',
    label: 'Product Packages / Kits Only',
    description: 'Wipes product_group_items and product_groups without deleting catalog products.',
    supportsDateRange: false,
    dangerLevel: 'medium',
    subSteps: ['cat_packages'],
  },

  // ================= ADMIN PANEL =================
  {
    key: 'adm_users_non_admin',
    category: 'Admin Panel',
    label: 'All User Data (Except Admin & Super Admin)',
    description:
      'Safely wipes all non-admin users, their sessions, and facility links while protecting Admin & Super Admin accounts.',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: ['adm_users_non_admin'],
  },
  {
    key: 'adm_dp_wh_connection',
    category: 'Admin Panel',
    label: 'All DP & Warehouse Connections',
    description:
      'Unlinks LPG & NFI warehouses from all Distribution Points and clears donor warehouse_mappings.',
    supportsDateRange: false,
    dangerLevel: 'high',
    subSteps: ['adm_dp_wh_connection'],
  },
  {
    key: 'adm_dps',
    category: 'Admin Panel',
    label: 'All Distribution Points',
    description:
      'Unlinks camps/manifests, clears user_dps & dp_name_mapping, and deletes all distribution_points.',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: ['adm_dps'],
  },
  {
    key: 'adm_warehouses',
    category: 'Admin Panel',
    label: 'All Warehouses',
    description:
      'Unlinks DP warehouse constraints (RESTRICT-safe), clears warehouse links/stock, and deletes all warehouses.',
    supportsDateRange: false,
    dangerLevel: 'critical',
    subSteps: ['adm_warehouses'],
  },
];

const DATASET_BY_KEY = new Map(DATASETS.map((d) => [d.key, d]));

function gmt6StartIso(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00.000+06:00`).toISOString();
}

function gmt6EndIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999+06:00`).toISOString();
}

interface StepPlanItem {
  step_key: string;
  label: string;
  estimated_rows: number;
  tables: { table: string; count: number; note?: string }[];
}

async function getNonAdminUserIds(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  currentUserId: string
): Promise<string[]> {
  const [{ data: roles }, { data: profiles }] = await Promise.all([
    supabase.from('user_roles').select('id, role_name'),
    supabase.from('profiles').select('id, role_id, role'),
  ]);

  const adminRoleIds = new Set<string>();
  for (const r of roles || []) {
    const rn = String(r.role_name || '').trim().toUpperCase();
    if (rn.includes('SUPER ADMIN') || rn === 'ADMIN' || rn.includes('WEB ADMIN')) {
      adminRoleIds.add(String(r.id));
    }
  }

  return (profiles || [])
    .filter((p: any) => {
      if (String(p.id) === String(currentUserId)) return false;
      if (p.role_id && adminRoleIds.has(String(p.role_id))) return false;
      const legacyRole = String(p.role || '').trim().toUpperCase();
      if (
        legacyRole.includes('SUPER ADMIN') ||
        legacyRole === 'ADMIN' ||
        legacyRole.includes('WEB ADMIN')
      ) {
        return false;
      }
      return true;
    })
    .map((p: any) => String(p.id));
}

async function previewSingleStep(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  stepKey: string,
  useRange: boolean,
  startDate: string,
  endDate: string,
  currentUserId: string
): Promise<StepPlanItem> {
  const def = DATASET_BY_KEY.get(stepKey);
  const label = def?.label || stepKey;
  const startIso = useRange && startDate ? gmt6StartIso(startDate) : '';
  const endIso = useRange && endDate ? gmt6EndIso(endDate) : '';
  const tables: { table: string; count: number; note?: string }[] = [];

  const countQuery = async (table: string, build?: (q: any) => any, note?: string) => {
    let q = supabase.from(table).select('*', { count: 'exact', head: true });
    if (build) q = build(q);
    const { count } = await q;
    tables.push({ table, count: count || 0, ...(note ? { note } : {}) });
  };

  switch (stepKey) {
    case 'wh_all_txns':
      await countQuery('inventory_transactions', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      await countQuery('stock_transactions', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      break;

    case 'wh_bulk_entry':
      await countQuery('inventory_transactions', (q) => {
        let next = q
          .is('transfer_id', null)
          .in('transaction_type', ['IN', 'INITIAL', 'RECEIVE', 'BULK_ENTRY', 'RECEIVE_IN']);
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;

    case 'wh_transfers':
      await countQuery('stock_transfers', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      await countQuery('inventory_transactions', (q) => {
        let next = q.or(
          'transfer_id.not.is.null,transaction_type.ilike.TRANSFER%'
        );
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;

    case 'wh_gap_damage':
      await countQuery('inventory_transactions', (q) => {
        let next = q.in('transaction_type', ['DAMAGE', 'GAP', 'LOSS', 'GAP_DAMAGE', 'SHORTAGE']);
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;

    case 'wh_current_stock':
      await countQuery('inventory');
      await countQuery('warehouse_stocks');
      break;

    case 'wh_donor_stock':
      await countQuery('donor_warehouse_stock', (q) =>
        useRange ? q.gte('stock_date', startDate).lte('stock_date', endDate) : q
      );
      await countQuery('cuboid_jobs', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      break;

    case 'dp_manifests':
      await countQuery('manifests', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      await countQuery('manifest_items', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      break;

    case 'dp_reports':
      await countQuery('distributions', (q) =>
        useRange ? q.gte('distribution_date', startDate).lte('distribution_date', endDate) : q
      );
      await countQuery('distribution_items', undefined, 'Cascades with selected distributions');
      await countQuery('inventory_transactions', (q) => {
        let next = q
          .is('transfer_id', null)
          .in('transaction_type', ['DISTRIBUTION', 'OUT', 'DISTRIBUTION_OUT']);
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;

    case 'dp_gdt_live':
      await countQuery('gdt_live_results', (q) =>
        useRange ? q.gte('begin_date', startDate).lte('begin_date', endDate) : q
      );
      await countQuery('gdt_jobs', (q) =>
        useRange ? q.gte('created_at', startIso).lte('created_at', endIso) : q
      );
      if (!useRange) {
        await countQuery('gdt_report_manifests');
      }
      break;

    case 'dp_holiday_calendar':
      await countQuery('holiday_calendar', (q) =>
        useRange ? q.gte('holiday_date', startDate).lte('holiday_date', endDate) : q
      );
      break;

    case 'dp_lpg_targets':
      await countQuery('lpg_refill_targets', (q) =>
        useRange ? q.gte('target_date', startDate).lte('target_date', endDate) : q
      );
      if (!useRange) {
        await countQuery('lpg_monthly_backlogs');
      }
      break;

    case 'cat_products':
      await countQuery('products');
      await countQuery('product_groups');
      await countQuery('product_group_items');
      await countQuery('product_audit_logs');
      break;

    case 'cat_packages':
      await countQuery('product_groups');
      await countQuery('product_group_items');
      break;

    case 'adm_users_non_admin': {
      const targetIds = await getNonAdminUserIds(supabase, currentUserId);
      tables.push({
        table: 'profiles (Non-Admin Only)',
        count: targetIds.length,
        note: 'Admin & Super Admin accounts are 100% protected',
      });
      if (targetIds.length > 0) {
        await countQuery('user_dps', (q) => q.in('user_id', targetIds));
        await countQuery('user_warehouses', (q) => q.in('user_id', targetIds));
        await countQuery('user_sessions', (q) => q.in('user_id', targetIds));
      }
      break;
    }

    case 'adm_dp_wh_connection':
      await countQuery(
        'distribution_points (Linked WHs)',
        (q) => q.or('lpg_warehouse_id.not.is.null,nfi_warehouse_id.not.is.null'),
        'Will unlink LPG & NFI warehouse connections (keeps DPs)'
      );
      await countQuery('warehouse_mappings');
      break;

    case 'adm_dps':
      await countQuery('distribution_points');
      await countQuery('user_dps');
      await countQuery('dp_name_mapping');
      break;

    case 'adm_warehouses':
      await countQuery('warehouses');
      await countQuery('warehouse_mappings');
      await countQuery('user_warehouses');
      await countQuery('inventory');
      break;
  }

  const estimated_rows = tables.reduce((sum, t) => sum + t.count, 0);
  return { step_key: stepKey, label, estimated_rows, tables };
}

async function executeSingleStep(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  stepKey: string,
  useRange: boolean,
  startDate: string,
  endDate: string,
  currentUserId: string
): Promise<{ deleted_rows: number; breakdown: { table: string; deleted: number }[] }> {
  const startIso = useRange && startDate ? gmt6StartIso(startDate) : '';
  const endIso = useRange && endDate ? gmt6EndIso(endDate) : '';
  const breakdown: { table: string; deleted: number }[] = [];

  const runDelete = async (table: string, build?: (q: any) => any) => {
    let q = supabase.from(table).delete({ count: 'exact' });
    if (build) {
      q = build(q);
    } else if (table === 'inventory' || table === 'warehouse_stocks') {
      q = q.not('product_id', 'is', null);
    } else if (table === 'user_dps') {
      q = q.not('dp_id', 'is', null);
    } else if (table === 'user_warehouses') {
      q = q.not('warehouse_id', 'is', null);
    } else if (table === 'dp_name_mapping') {
      q = q.not('pdf_dp_name', 'is', null);
    } else {
      q = q.not('id', 'is', null);
    }
    const { count, error } = await q;
    if (error) throw new Error(`[${table}] ${error.message}`);
    breakdown.push({ table, deleted: count || 0 });
    return count || 0;
  };

  switch (stepKey) {
    case 'wh_all_txns':
      await runDelete('inventory_transactions', (q) =>
        useRange
          ? q.gte('created_at', startIso).lte('created_at', endIso)
          : q.not('id', 'is', null)
      );
      await runDelete('stock_transactions', (q) =>
        useRange
          ? q.gte('created_at', startIso).lte('created_at', endIso)
          : q.not('id', 'is', null)
      );
      break;

    case 'wh_bulk_entry':
      await runDelete('inventory_transactions', (q) => {
        let next = q
          .is('transfer_id', null)
          .in('transaction_type', ['IN', 'INITIAL', 'RECEIVE', 'BULK_ENTRY', 'RECEIVE_IN']);
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;

    case 'wh_transfers': {
      let trQ = supabase.from('stock_transfers').select('id');
      if (useRange) trQ = trQ.gte('created_at', startIso).lte('created_at', endIso);
      const { data: trRows } = await trQ;
      const trIds = (trRows || []).map((r: any) => r.id);

      if (trIds.length > 0) {
        await runDelete('inventory_transactions', (q) => q.in('transfer_id', trIds));
        await runDelete('stock_transfer_items', (q) => q.in('transfer_id', trIds));
        await runDelete('stock_transfers', (q) => q.in('id', trIds));
      } else {
        breakdown.push({ table: 'stock_transfers', deleted: 0 });
      }
      // কোনো অবশিষ্ট TRANSFER লেজার থাকলে সেটিও পরিষ্কার করা
      await runDelete('inventory_transactions', (q) => {
        let next = q.ilike('transaction_type', 'TRANSFER%');
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;
    }

    case 'wh_gap_damage':
      await runDelete('inventory_transactions', (q) => {
        let next = q.in('transaction_type', ['DAMAGE', 'GAP', 'LOSS', 'GAP_DAMAGE', 'SHORTAGE']);
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;

    case 'wh_current_stock':
      await runDelete('inventory');
      await runDelete('warehouse_stocks');
      break;

    case 'wh_donor_stock':
      await runDelete('donor_warehouse_stock', (q) =>
        useRange
          ? q.gte('stock_date', startDate).lte('stock_date', endDate)
          : q.not('id', 'is', null)
      );
      await runDelete('cuboid_jobs', (q) =>
        useRange
          ? q.gte('created_at', startIso).lte('created_at', endIso)
          : q.not('id', 'is', null)
      );
      break;

    case 'dp_manifests': {
      let mQ = supabase.from('manifests').select('id');
      if (useRange) mQ = mQ.gte('created_at', startIso).lte('created_at', endIso);
      const { data: mRows } = await mQ;
      const mIds = (mRows || []).map((r: any) => r.id);
      if (mIds.length > 0) {
        await runDelete('manifest_items', (q) => q.in('manifest_id', mIds));
        await runDelete('manifests', (q) => q.in('id', mIds));
      } else {
        breakdown.push({ table: 'manifests', deleted: 0 });
      }
      break;
    }

    case 'dp_reports': {
      let dQ = supabase.from('distributions').select('id');
      if (useRange) dQ = dQ.gte('distribution_date', startDate).lte('distribution_date', endDate);
      const { data: dRows } = await dQ;
      const dIds = (dRows || []).map((r: any) => r.id);

      if (dIds.length > 0) {
        await runDelete('distribution_items', (q) => q.in('distribution_id', dIds));
        await runDelete('distributions', (q) => q.in('id', dIds));
      } else {
        breakdown.push({ table: 'distributions', deleted: 0 });
      }

      await runDelete('inventory_transactions', (q) => {
        let next = q
          .is('transfer_id', null)
          .in('transaction_type', ['DISTRIBUTION', 'OUT', 'DISTRIBUTION_OUT']);
        if (useRange) next = next.gte('created_at', startIso).lte('created_at', endIso);
        return next;
      });
      break;
    }

    case 'dp_gdt_live':
      await runDelete('gdt_live_results', (q) =>
        useRange
          ? q.gte('begin_date', startDate).lte('begin_date', endDate)
          : q.not('id', 'is', null)
      );
      await runDelete('gdt_jobs', (q) =>
        useRange
          ? q.gte('created_at', startIso).lte('created_at', endIso)
          : q.not('id', 'is', null)
      );
      if (!useRange) {
        await runDelete('gdt_report_manifests');
      }
      break;

    case 'dp_holiday_calendar':
      await runDelete('holiday_calendar', (q) =>
        useRange
          ? q.gte('holiday_date', startDate).lte('holiday_date', endDate)
          : q.not('id', 'is', null)
      );
      break;

    case 'dp_lpg_targets':
      await runDelete('lpg_refill_targets', (q) =>
        useRange
          ? q.gte('target_date', startDate).lte('target_date', endDate)
          : q.not('id', 'is', null)
      );
      if (!useRange) {
        await runDelete('lpg_monthly_backlogs');
      }
      break;

    case 'cat_products':
      await runDelete('product_group_items');
      await runDelete('product_groups');
      await runDelete('product_audit_logs');
      await runDelete('manifest_type_default_products');
      await runDelete('products');
      break;

    case 'cat_packages':
      await runDelete('product_group_items');
      await runDelete('product_groups');
      break;

    case 'adm_users_non_admin': {
      const targetIds = await getNonAdminUserIds(supabase, currentUserId);
      if (targetIds.length > 0) {
        await runDelete('user_sessions', (q) => q.in('user_id', targetIds));
        await runDelete('user_dps', (q) => q.in('user_id', targetIds));
        await runDelete('user_warehouses', (q) => q.in('user_id', targetIds));
        await runDelete('profiles', (q) => q.in('id', targetIds));
      } else {
        breakdown.push({ table: 'profiles (Non-Admin)', deleted: 0 });
      }
      break;
    }

    case 'adm_dp_wh_connection': {
      const { count: unlinkedCount, error: uErr } = await supabase
        .from('distribution_points')
        .update({ lpg_warehouse_id: null, nfi_warehouse_id: null }, { count: 'exact' })
        .or('lpg_warehouse_id.not.is.null,nfi_warehouse_id.not.is.null');
      if (uErr) throw new Error(`[distribution_points] ${uErr.message}`);
      breakdown.push({ table: 'distribution_points (Unlinked)', deleted: unlinkedCount || 0 });
      await runDelete('warehouse_mappings');
      break;
    }

    case 'adm_dps': {
      // আগে রিলেটেড ম্যাপিং ও নাল-যোগ্য FK পরিষ্কার করা
      await supabase
        .from('gdt_camps')
        .update({ distribution_point_id: null })
        .not('distribution_point_id', 'is', null);
      await supabase
        .from('manifests')
        .update({ distribution_point_id: null })
        .not('distribution_point_id', 'is', null);
      await runDelete('user_dps');
      await runDelete('dp_name_mapping');
      await runDelete('distribution_points');
      break;
    }

    case 'adm_warehouses': {
      // CRITICAL FK FIX: distribution_points.nfi_warehouse_id-এ RESTRICT থাকায় আগে NULL করতে হবে
      const { error: unlinkErr } = await supabase
        .from('distribution_points')
        .update({ lpg_warehouse_id: null, nfi_warehouse_id: null })
        .not('id', 'is', null);
      if (unlinkErr) throw new Error(`[distribution_points unlink] ${unlinkErr.message}`);

      await runDelete('warehouse_mappings');
      await runDelete('user_warehouses');
      await runDelete('inventory');
      await runDelete('warehouse_stocks');
      await runDelete('inventory_transactions');
      await runDelete('stock_transactions');
      await runDelete('stock_transfers');
      await runDelete('warehouses');
      break;
    }

    default:
      throw new Error(`Unsupported step key: ${stepKey}`);
  }

  const deleted_rows = breakdown.reduce((sum, b) => sum + b.deleted, 0);
  return { deleted_rows, breakdown };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can access Database Force Delete.' },
        { status: 403 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const [{ data: logs }, pwdStatus] = await Promise.all([
      supabase
        .from('database_wipe_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      getGlobalMasterPasswordStatus(),
    ]);

    return NextResponse.json(
      {
        ok: true,
        datasets: DATASETS,
        recent_logs: logs || [],
        master_password_status: pwdStatus,
        current_user: {
          name: auth.userName,
          email: auth.userEmail,
          role: auth.roleName,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load Force Delete dashboard.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can execute database wipe operations.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    // ১. Dry-Run Preview (কোন কোন টেবিল থেকে কত রো মুছবে তা লাইভ গণনা)
    if (action === 'preview') {
      const datasetKey = String(payload?.dataset_key || '').trim();
      const def = DATASET_BY_KEY.get(datasetKey);
      if (!def) {
        return NextResponse.json({ error: 'Invalid dataset selected.' }, { status: 400 });
      }

      const useRange = def.supportsDateRange && payload?.date_filter_mode === 'range';
      const startDate = String(payload?.start_date || '').split('T')[0].trim();
      const endDate = String(payload?.end_date || '').split('T')[0].trim();

      if (useRange && (!startDate || !endDate || endDate < startDate)) {
        return NextResponse.json(
          { error: 'Please select a valid Start Date and End Date.' },
          { status: 400 }
        );
      }

      const steps: StepPlanItem[] = [];
      for (const subKey of def.subSteps) {
        const plan = await previewSingleStep(
          supabase,
          subKey,
          useRange,
          startDate,
          endDate,
          auth.userId
        );
        steps.push(plan);
      }

      const total_estimated_rows = steps.reduce((s, st) => s + st.estimated_rows, 0);

      return NextResponse.json({
        ok: true,
        dataset: def,
        use_range: useRange,
        start_date: useRange ? startDate : null,
        end_date: useRange ? endDate : null,
        steps,
        total_estimated_rows,
      });
    }

    // ২. স্টেপ-বাই-স্টেপ রিয়েল ডিলিট (কমন মাস্টার পাসওয়ার্ড যাচাইসহ)
    if (action === 'execute_step') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const confirmText = String(payload?.confirm_text || '').trim().toUpperCase();
      if (confirmText !== 'DELETE') {
        return NextResponse.json(
          { error: 'You must type DELETE in uppercase to confirm.' },
          { status: 400 }
        );
      }

      const datasetKey = String(payload?.dataset_key || '').trim();
      const stepKey = String(payload?.step_key || '').trim();
      const def = DATASET_BY_KEY.get(datasetKey);

      if (!def || !def.subSteps.includes(stepKey)) {
        return NextResponse.json({ error: 'Invalid dataset or step key.' }, { status: 400 });
      }

      const useRange = def.supportsDateRange && payload?.date_filter_mode === 'range';
      const startDate = String(payload?.start_date || '').split('T')[0].trim();
      const endDate = String(payload?.end_date || '').split('T')[0].trim();

      const res = await executeSingleStep(
        supabase,
        stepKey,
        useRange,
        startDate,
        endDate,
        auth.userId
      );

      return NextResponse.json({
        ok: true,
        step_key: stepKey,
        deleted_rows: res.deleted_rows,
        breakdown: res.breakdown,
      });
    }

    // ৩. সম্পূর্ণ ডিলিট শেষে অডিট লগ সংরক্ষণ
    if (action === 'record_log') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json({ error: 'Invalid Master Password.' }, { status: 403 });
      }

      const datasetKey = String(payload?.dataset_key || '').trim();
      const def = DATASET_BY_KEY.get(datasetKey);
      if (!def) {
        return NextResponse.json({ error: 'Invalid dataset key.' }, { status: 400 });
      }

      const useRange = def.supportsDateRange && payload?.date_filter_mode === 'range';
      const totalDeleted = Math.max(0, Number(payload?.total_deleted_rows) || 0);
      const breakdown = Array.isArray(payload?.table_breakdown) ? payload.table_breakdown : [];
      const status = payload?.status === 'failed' ? 'failed' : 'completed';
      const errorMessage = payload?.error_message ? String(payload.error_message) : null;

      const { data: logRow, error: logErr } = await supabase
        .from('database_wipe_logs')
        .insert([
          {
            category: def.category,
            dataset_key: def.key,
            dataset_label: def.label,
            date_filter_mode: useRange ? 'range' : 'all',
            start_date: useRange ? String(payload?.start_date || '') : null,
            end_date: useRange ? String(payload?.end_date || '') : null,
            total_deleted_rows: totalDeleted,
            table_breakdown: breakdown,
            status,
            error_message: errorMessage,
            executed_by_id: auth.userId,
            executed_by_name: auth.userName,
            executed_by_email: auth.userEmail,
            ip_address: extractClientIp(req),
          },
        ])
        .select('*')
        .single();

      if (logErr) throw logErr;

      return NextResponse.json({ ok: true, log: logRow });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Force delete operation failed.' },
      { status: 500 }
    );
  }
}