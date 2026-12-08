# Distribution & Warehouse Management System — Master Agent Instructions

## 1. Communication, Workflow & Safety Rules
- **Chat Language:** Always communicate with the user in clear, natural **Bangla (বাংলা)** in chat. Keep code, identifiers, SQL, and standard UI labels in clean English (preserve existing Bangla helper hints in the UI where already present).
- **Complete, Safe Edits:** Never leave broken imports, half-edited blocks, or truncated files. Preserve existing working features unless explicitly asked to remove them.
- **Mandatory Build Verification:** After any code change in `E:\Distribution\distribution-system`, run `npm run build` and confirm **0 TypeScript / Turbopack errors** before reporting completion.
- **Explicit Confirmation Before Destructive Ops:** Never delete files, drop/alter database tables, run destructive SQL, or modify `.env.local` without explicit user approval.

## 2. Project Identity & Tech Stack
- **Root Directory:** `E:\Distribution\distribution-system`
- **Framework:** Next.js 16 (App Router under `app/`, Turbopack) + React + TypeScript (`.tsx`)
- **Styling & Icons:** Tailwind CSS + `lucide-react` (and legacy `app/components/Icons.tsx` where present)
- **Database & Auth:** Supabase PostgreSQL
  - Admin/server client: `getGdtAdminSupabase()` from `@/lib/gdtServer`
  - Auth & role/scope resolver: `resolveWarehouseAuth(req)`, `isDpPermitted(auth, dpId)`, `getTodayGmt6()`, `getProductCatalogOrder(p)` from `@/lib/warehouseServer`
  - Global Master Password verification: `verifyGlobalMasterPassword(password)` from `@/lib/masterPassword`
- **Exports:** `xlsx-js-style`, `exceljs`, `file-saver`, `@/lib/styledExcel`, `jspdf`, `jspdf-autotable`
- **Date Picker:** `@/app/components/SportyDatePicker` (standardized across all forms & filters)

## 3. Core Directory Map
- `lib/dynamicReportEngine.ts` — Unified Cross-Domain N-Level Pivot BI Engine, Chained Formula Evaluator, Dynamic Query Rules (`AND`/`OR`) & Filtered Subtotal/Grand Total Aggregator
- `app/reporting/dynamic-report/` — Dynamic Pivot BI Studio (`page.tsx`, `components/CubeBuilderPanel.tsx`, `components/PivotTableViewer.tsx`, `components/SavedArchiveModal.tsx`) + API `app/api/reporting/dynamic-report/route.ts`
- `app/warehouse/stock/` — 2-Tab Warehouse Stock & DP-Wise Transactions Hub (`page.tsx`) + API `app/api/warehouse/stock/route.ts`
- `app/warehouse/our-stock/page.tsx` -> wraps `app/automation/our-stock/page.tsx` — Ledger-based Opening/Closing/Difference Stock Analytics (Source of Truth reference)
- `app/distribution/manifests/page.tsx` — Field User Manifest Management + Recycle Bin + API `app/api/dp/user-manifests/route.ts`
- `app/automation/dp-manifests/` — Admin Master Manifest Registry, Integrated Sync Hub, Universal Auto-Routing, Category Board, Manifest Alignment & Recycle Bin (`page.tsx`, `components/CategoryGlanceBoard.tsx`, `components/ProductKeywordRulesPanel.tsx`, `components/ManifestAlignmentPanel.tsx`) + APIs `app/api/dp/manifests/route.ts` & `app/api/dp/manifests/align/route.ts`
- Companion Windows Worker (separate folder, do not mix into Next.js build): `E:\Distribution\gdt-worker-app`

## 4. Non-Negotiable Global Standards
1. **GMT+6 Timezone (`Asia/Dhaka`):** All operational dates (`from_date`, `to_date`, `distribution_date`, `valid_from`, `valid_to`), audit timestamps, and export subtitles MUST use GMT+6 (`Asia/Dhaka`). Never use raw UTC day boundaries.
2. **Database-Backed Global Persistence:** Multi-user settings, report formats, and saved report snapshots MUST persist in Supabase (`report_builder_settings`, `dynamic_report_formats`, `saved_dynamic_reports`), never `localStorage`.
3. **Common Master Password:** Mandatory server-side verification via `verifyGlobalMasterPassword()` for:
   - Deleting manifests (both soft delete & permanent delete on User & Admin pages)
   - Deleting camps, manifest types, and product keyword rules
   - Reconciling/adjusting `inventory` mismatches (`adjust_mismatch`)
   - Deleting saved dynamic report formats and archived final reports
4. **Role & Scope Enforcement:** Non-SuperAdmin users must only see and mutate data within `auth.assignedDpIds` and `auth.assignedWhIds`. Direct Database Table inspection/querying in Dynamic Pivot BI Studio is restricted to `auth.isSuperAdmin === true`.
5. **No-Cache API Responses:** Operational GET/POST endpoints return `Cache-Control: no-store, max-age=0`.

## 5. Modular Deep-Dive Rules
- Database schema, FKs, Inventory Ledger & 3-Tier Manifest Protection: `.agents/rules/database-safety.md`
- UI/UX, Warehouse Stock Hub & Dynamic Pivot BI Studio specs: `.agents/rules/ui-and-reports.md`
- Automation Hub, Universal Routing, HH Modes & Worker Contracts: `.agents/rules/automation-sync.md`