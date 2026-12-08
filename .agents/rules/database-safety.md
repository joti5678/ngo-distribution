# Database Integrity, Inventory Ledger & Soft Delete Rules

## 1. Foreign Key Hardening (Zero Cascade Data Loss)
- Operational transaction tables MUST NEVER use `ON DELETE CASCADE` from master tables (`manifests`, `warehouses`, `distribution_points`, `products`).
- `distribution_items.manifest_id -> manifests(id)` and operational FKs on `distributions`, `distribution_items`, `inventory`, `inventory_transactions`, `stock_transfers`, `stock_transfer_items`, `stock_transactions`, and `warehouse_stocks` are hardened with **`ON DELETE RESTRICT`**.
- Never write SQL migrations that re-introduce `ON DELETE CASCADE` on historical operational data.

## 2. Inventory Source of Truth & Reconciliation
- **`inventory_transactions` is the absolute Source of Truth** for warehouse balances:
  - `IN` / `RECEIVE` adds (`+quantity`)
  - `OUT` / `DAMAGE` subtracts (`-quantity`)
  - This matches the exact ledger calculation in `app/automation/our-stock/page.tsx`.
- **`inventory`** is a cached balance table used by `app/warehouse/stock/page.tsx` and reporting views.
- Reconciliation is handled via `app/api/warehouse/stock/route.ts`:
  - `action: 'check_mismatch'` computes live read-only preview of variances and duplicate rows.
  - `action: 'adjust_mismatch'` requires `verifyGlobalMasterPassword()` and recomputes balances server-side before updating/inserting/deduplicating `inventory`.

## 3. 3-Tier Manifest Protection (Both User & Admin Pages)
Applies to both `app/distribution/manifests/page.tsx` (`app/api/dp/user-manifests/route.ts`) and `app/automation/dp-manifests/page.tsx` (`app/api/dp/manifests/route.ts`):
1. **Common Master Password:** Required for both soft-deleting and permanently deleting a manifest.
2. **Soft Delete & Recycle Bin:** `manifests` has `deleted_at TIMESTAMPTZ` and `deleted_by TEXT`.
   - Active queries MUST filter `.is('deleted_at', null)`.
   - Recycle Bin queries filter `.not('deleted_at', 'is', null)`.
   - Soft delete sets `deleted_at`, `deleted_by`, `is_active: false`, `status_override: 'force_inactive'` — leaving all `distribution_items` 100% intact for historical reports.
   - 1-Click `restore_manifest` clears `deleted_at`/`deleted_by` and restores `status_override: 'auto'`.
3. **Usage Guard:** `permanent_delete_manifest` MUST check `distribution_items` count first. If count > 0, return HTTP `409` and block permanent deletion.

## 4. Relational Joins & UUID Safety
- `distribution_points` links to internal warehouses via `lpg_warehouse_id` and `nfi_warehouse_id`. Use this bridge for cross-domain Distribution ↔ Warehouse joins.
- When inserting user UUID columns (e.g., `created_by_id` in `saved_dynamic_reports`), validate against standard UUID regex and fall back to `null` if non-UUID to avoid insert failures.