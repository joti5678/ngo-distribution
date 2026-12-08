# Database Schema, Integrity, Inventory Ledger & Soft-Delete Rules

## 1. Foreign Key Hardening (`ON DELETE RESTRICT`)
- **NEVER** add or re-introduce `ON DELETE CASCADE` from master tables (`manifests`, `warehouses`, `distribution_points`, `products`) to operational transaction tables.
- Hardened with **`ON DELETE RESTRICT`** in PostgreSQL:
  - `distribution_items.manifest_id -> manifests(id)`
  - `distributions.distribution_point_id -> distribution_points(id)`
  - `stock_transfers.to_dp_id -> distribution_points(id)`
  - `distribution_items.product_id -> products(id)`
  - `inventory.product_id`, `inventory_transactions.product_id`, `stock_transactions.product_id`, `stock_transfer_items.product_id`, `warehouse_stocks.product_id` -> `products(id)`
  - `inventory.warehouse_id`, `inventory_transactions.warehouse_id`, `stock_transactions.warehouse_id`, `stock_transfers.from_warehouse_id`, `stock_transfers.to_warehouse_id`, `warehouse_stocks.warehouse_id` -> `warehouses(id)`

## 2. Key Tables & Relational Bridges
- **Distribution Domain:**
  - `distribution_points`: `id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order`
    - **Critical Cross-Domain Bridge:** `lpg_warehouse_id` and `nfi_warehouse_id` connect Distribution Points to internal Warehouses for unified reporting and DP-wise transaction grouping.
  - `manifests`: `id, title, manifest_code, portal_site_id, portal_manifest_name, camp_id, distribution_point_id, manifest_type, other_type_desc, valid_from, valid_to, is_active, status, status_override ('auto'|'force_active'|'force_inactive'), review_status ('pending_review'|'approved'), report_category ('manual_only'|'single_product'|'kit_multiplier'|'column_mapped'), source_daily_report_name, hh_calc_mode ('max_item_hh'|'sum_item_hh'|'manual_required'|null), target_total, delivered_count, pending_count, litigation_count, sort_order, deleted_at, deleted_by`
  - `manifest_items`: `id, manifest_id, product_id, qty_per_hh, report_column_header, target_qty, distributed_qty, sort_order`
  - `manifest_types`: `id, name, sort_order, is_active, match_keywords (text[]), default_report_category, default_source_daily_report, hh_calc_mode`
  - `manifest_type_default_products`: `id, manifest_type_id, product_id, qty_per_hh, report_column_header, sort_order`
  - `manifest_product_keyword_rules`: `id, rule_name, match_keywords (text[]), product_ids (uuid[]), apply_to_type, is_active, sort_order`
  - `distributions`: `id, distribution_point_id, distribution_date, warehouse_id, remarks, edit_count`
  - `distribution_items`: `id, distribution_id, manifest_id, product_id, quantity, total_hh, manifest_total_hh`
  - `lpg_refill_targets` (`dp_id, target_date, final_target, target_quantity`) & `lpg_monthly_backlogs` (`dp_id, target_month, backlog_quantity`)
- **Warehouse & Donor (CUBOID) Domain:**
  - `warehouses`: `id, name, code, location`
  - `products`: `id, name, code, unit_type, product_type ('LPG'|'NFI'), status, sort_order, is_open_stock`
  - `partners`: `id, name, type, status`
  - `inventory`: `id, warehouse_id, product_id, quantity, last_updated` (cached stock table)
  - `inventory_transactions`: `id, warehouse_id, product_id, partner_id, transaction_type, quantity, reference_no, remarks, created_at, created_by_email, transfer_id` (Source of Truth ledger)
  - `stock_transfers`: `id, reference_no, transfer_date, from_warehouse_id, to_warehouse_id, to_dp_id, to_partner_id, destination_type, remarks`
  - `stock_transfer_items`: `id, transfer_id, product_id, quantity`
  - `donor_warehouse_stock`: `warehouse_code, warehouse_name, product_code, product_name, quantity, stock_date, fetch_date` (CUBOID auto-saved stock)
- **Reporting & Automation Domain:**
  - `report_builder_settings` (`id = 'dynamic_pivot_report'`), `dynamic_report_formats`, `saved_dynamic_reports`
  - `gdt_sites`, `gdt_camps` (`id, camp_name, match_keywords, distribution_point_id, is_active, sort_order`), `gdt_report_catalog`, `gdt_report_manifests`, `gdt_live_results`, `gdt_jobs`, `gdt_workers`, `gdt_worker_status`, `gdt_system_settings`

## 3. Inventory Source of Truth & Reconciliation Formula
- **`inventory_transactions` is the absolute Source of Truth:**
  - `transaction_type` in `('IN', 'RECEIVE')` -> `+Math.abs(quantity)`
  - `transaction_type` in `('OUT', 'DAMAGE')` -> `-Math.abs(quantity)`
- **Reconciliation (`app/api/warehouse/stock/route.ts`):**
  - Always paginate up to 100k rows when scanning `inventory_transactions` and 50k rows for `inventory`.
  - `check_mismatch` detects quantity variances, missing `inventory` rows (`insert`), zeroed items (`zero_out`), and duplicate `(warehouse_id, product_id)` rows (`dedupe`).
  - `adjust_mismatch` verifies Common Master Password, recomputes ledger balances server-side (never trusts client-submitted numbers), updates/inserts primary row, and deletes extra duplicate rows.

## 4. 3-Tier Manifest Protection (User & Admin Pages)
- **Active Queries:** Always filter `.is('deleted_at', null)` on `manifests` in User Manifests, Admin Manifests, Universal Auto-Routing, Product Keyword Rules, and Validity Scans.
- **Soft Delete (`delete_manifest`):** Requires `verifyGlobalMasterPassword()`. Sets `deleted_at = now()`, `deleted_by = operatorLabel`, `is_active = false`, `status_override = 'force_inactive'`. Historical `distribution_items` remain untouched.
- **Restore (`restore_manifest`):** Clears `deleted_at = null`, `deleted_by = null`, restores `status_override = 'auto'` and recalculates `is_active` from `valid_from`/`valid_to`.
- **Permanent Delete (`permanent_delete_manifest`):** Requires `verifyGlobalMasterPassword()` AND checks `distribution_items` count. If `count > 0`, MUST block with HTTP `409` error. Only 0-report manifests can be hard-deleted.

## 5. UUID & Sensitive Column Safety
- Validate user UUIDs with `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` before inserting into UUID columns (e.g., `created_by_id`), falling back to `null`.
- Strip columns matching `/(password|secret|token|hash|salt|pin|api_key|private_key|auth_key)/i` in Direct Database Table queries.