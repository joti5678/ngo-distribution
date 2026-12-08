# Automation Hub, Universal Routing, HH Rules & Worker Contracts

## 1. DP Master Manifest Registry (`app/automation/dp-manifests/page.tsx` + `app/api/dp/manifests/route.ts`)
- **5 Workspace Tabs:**
  1. **Camp / DP Manifest Registry & Integrated Sync Hub:**
     - Sync modes: `Smart Sync` (`trigger_smart_sync` with `new_and_active` | `new_only` | `all`), `Manifest Validity Only` (`trigger_validity_sync` — full portal, DP-scoped, active-only, or checked manifests), `Whole Catalog HTML Only` (`trigger_catalog_sync`).
     - Shared Period Switcher (`Specific Date` vs `Whole Month`) computes active/inactive status dynamically.
     - Displays `submitted_report_count` badge on each manifest card; `Del` soft-deletes to Recycle Bin after Common Master Password verification.
  2. **Universal Auto-Routing, HH & Product Rules:**
     - **Section A (Dynamic Camp → DP Routing):** Full CRUD on `gdt_camps`:
       - `create_camp_routing` (`+ Add New Camp & Routing Logic` at bottom & header; auto-falls back to `[camp_name]` if keywords blank; reactivates inactive duplicate if found).
       - `save_camp_routing` (inline Camp Name edit, DP dropdown, comma-separated keywords).
       - `delete_camp` (Master Password protected; unlinks `camp_id` on `manifests` & `gdt_report_manifests` before deleting).
     - **Section B (Manifest Types & Default HH Calculation Modes):**
       - `save_manifest_type_rule` cascades renamed type names to `manifests.manifest_type` and `manifest_product_keyword_rules.apply_to_type`.
       - HH Calculation Modes (`hh_calc_mode`):
         - `max_item_hh` — Auto Max Item HH (CRI / LPG Initial / Replenishment)
         - `sum_item_hh` — Auto Sum of Item HH (LPG Refill / Pressure Cooker / Single NFI)
         - `manual_required` — Manual HH required before submission (e.g., variable-ratio Soap)
       - Individual manifests can inherit from Manifest Type (`hh_calc_mode: null`) or override.
     - **Section C (`ProductKeywordRulesPanel`):** Name-keyword rules (`save_product_keyword_rule`, `apply_product_keyword_rules`, `delete_product_keyword_rule`) that auto-route uncategorized manifests and attach warehouse products.
  3. **Category Board (`CategoryGlanceBoard`):** Drag-and-drop category re-routing (`move_manifest_category`) and inline product attach/remove (`quick_add_manifest_product`, `quick_remove_manifest_product`).
  4. **Manifest Alignment (`ManifestAlignmentPanel` + `app/api/dp/manifests/align/route.ts`):**
     - Safely merges unlinked Manual manifests into Auto-Scanned GDT manifests or links them directly to a portal name using atomic PostgreSQL RPC `rpc_align_manual_manifest` (zero history loss).
  5. **Recycle Bin (Tab 5):**
     - Lists all `deleted_at IS NOT NULL` manifests from both Admin & User pages with DP/search filters, `deleted_by` / `deleted_at` (GMT+6), and `submitted_report_count`.
     - 1-click `restore_manifest`; `permanent_delete_manifest` locked whenever `submitted_report_count > 0`.

## 2. Daily Helper Worker (`E:\Distribution\gdt-worker-app`) Contract
- The Next.js app queues jobs in `gdt_jobs` (`job_type`: `'smart_sync' | 'sync_catalog' | 'sync_manifest_validity'`, `target_worker_id`: `string | null`, `payload`: `{ validity_scope?, beneficiary_report_name?, target_manifests?, show_browser, record_video }`).
- Worker PCs report heartbeats to `gdt_workers` (freshness `< 90s`).
- Never break `gdt_jobs` or `gdt_workers` schemas without coordinating updates in `gdt-worker-app`.