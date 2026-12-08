# Distribution & Warehouse Management System — Master Agent Instructions

## 1. Communication & Delivery Rules
- **Chat Language:** Always communicate with the user in clear, natural **Bangla (বাংলা)** in chat responses. Keep code, variable names, database identifiers, and standard UI labels in clean English (with Bangla helper hints where already used in the app).
- **Complete Files First:** Avoid fragile partial snippets when major edits are needed; verify full file integrity and never truncate code.
- **Verify Before Finishing:** After code changes, run `npm run build` in `E:\Distribution\distribution-system` to guarantee zero TypeScript / Turbopack build errors before reporting completion.
- **No Unapproved Destructive Actions:** Always ask for explicit user confirmation before deleting files, altering database schemas, running destructive SQL, or overwriting `.env.local`.

## 2. Project Overview & Tech Stack
- **Root Directory:** `E:\Distribution\distribution-system`
- **Framework:** Next.js 16 (App Router under `app/`, Turbopack) + React + TypeScript (`.tsx`)
- **Styling & Icons:** Tailwind CSS + `lucide-react`
- **Database & Auth:** Supabase PostgreSQL accessed server-side via `getGdtAdminSupabase()` (`lib/gdtServer.ts`) and authenticated via `resolveWarehouseAuth()` (`lib/warehouseServer.ts`).
- **Exports:** `xlsx-js-style`, `exceljs`, `lib/styledExcel.ts`, `jspdf`, `jspdf-autotable`.
- **Operational Domain:** Humanitarian/NGO LPG & NFI distribution reporting across Distribution Points (DPs), internal warehouse stock management, and reconciliation against donor warehouse portals (CUBOID / GDT).

## 3. Non-Negotiable Global Standards
1. **GMT+6 Timezone Standardization:** Always standardize dates, daily reports, and audit timestamps to **Bangladesh Standard Time (`Asia/Dhaka`, GMT+6)** — never rely on raw UTC dates for operational day boundaries.
2. **Database-Backed Global State:** Persist multi-user reporting settings, formats, and snapshots in Supabase (e.g., `report_builder_settings`, `dynamic_report_formats`, `saved_dynamic_reports`), not `localStorage`.
3. **Common Master Password:** All sensitive operations (deleting manifests/camps/types/rules, permanent deletes, inventory mismatch reconciliation, deleting saved report formats/archives) MUST verify the centralized Common Master Password server-side using `verifyGlobalMasterPassword()` from `lib/masterPassword.ts`.
4. **Data Scope Authorization:** Respect DP and Warehouse access boundaries via `isDpPermitted()` and `auth.assignedWhIds` / `auth.assignedDpIds` for non-SuperAdmin users.

## 4. Detailed Domain Rules (Read When Relevant)
- Database integrity, Soft Delete / Recycle Bin & Inventory Ledger rules: `.agents/rules/database-safety.md`
- UI design, Dynamic Pivot BI Studio & Export rules: `.agents/rules/ui-and-reports.md`
- GDT / CUBOID Portal Sync & Daily Helper Worker coordination: `.agents/rules/automation-sync.md`