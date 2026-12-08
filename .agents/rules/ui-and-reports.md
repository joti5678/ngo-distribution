# UI Design, Dynamic Pivot BI Studio & Export Standards

## 1. General UI / UX Principles
- **Sporty, Modern & Mobile-Responsive:** Use clean gradient headers, crisp badges, smooth button feedback, and adaptive desktop tables + mobile card layouts.
- **No Double Scrolling:** Avoid trapping main tables inside fixed-height nested vertical scroll boxes. Prefer pure single-page scrolling (`min-h-screen`) with sticky headers (`overflow-x-clip` on sticky ancestors, never `overflow-hidden`).
- **Full Readable Labels:** Never use cryptic abbreviations in user-facing builders (e.g., write `Transaction Type`, `Warehouse Name`, `Distribution Point`, not `TX Type` or `WH Name`). Ensure date pickers (`SportyDatePicker`) have generous width (`min-w-[260px]`–`290px`) so dates and badges never truncate.
- **Pagination Standard for Folding/Nested Lists:** Show **10 items per page**, render **5 page buttons (`1–5`) initially**, and show a **`+ Load More Pages`** button when more than 5 pages exist.

## 2. Warehouse Stock & Transactions Hub (`app/warehouse/stock/page.tsx`)
- **2 Main Tabs** with **separate active-tab Excel/PDF exports**:
  1. **Current Stock:** Exact column sequence `SL → Warehouse → Product Name → Code → Available Stock → Last Transactions (+) → Last Updated (GMT+6)` (no Category column in table; keep `All / LPG / NFI` filter pills above). Clicking `+` expands a folding transaction ledger (10/page + Load More). Includes optional checkbox `Include Last Transactions` for Excel (2nd sheet) and PDF.
  2. **Current Transactions (DP-Wise):** Distribution Point–grouped view & Flat Ledger view with GMT+6 date range, DP, Warehouse, Product Name, Product Code, Type filters, and dynamic sorting (`Latest`, `Oldest`, `Qty`, `DP`, `Warehouse`, `Product`, `Code`).

## 3. Unified Dynamic Pivot BI Studio (`app/reporting/dynamic-report/`)
- **Core Files:** `lib/dynamicReportEngine.ts`, `app/api/reporting/dynamic-report/route.ts`, `app/reporting/dynamic-report/page.tsx`, `components/CubeBuilderPanel.tsx`, `components/PivotTableViewer.tsx`, `components/SavedArchiveModal.tsx`.
- **Single Unified Report Format:** Switching left palette tabs (`Distribution Cubes`, `Warehouse & Stock Cubes`, `Direct Database Tables`, `ƒx Calculation Builder`) MUST NEVER reset the right-side drop dock (`Row Groups`, `Column Groups`, `Values`, `Left Fixed Summary`).
- **Sticky Right Drop Dock:** On desktop (`lg:`), keep the drop dock sticky (`lg:sticky lg:top-[76px]`) so drag-and-drop works effortlessly while scrolling; on mobile, provide a floating bottom bar + slide-up drawer.
- **Calculation Column Builder & Dynamic Query Rules:**
  - Support cube-to-cube formulas, manual numbers, `+ - * / %`, `SUM`, `AVG`, `MAX`, `MIN`, `ABS`, `IF(...)`, and chained `[calc:<id>]` references.
  - Support numeric (`>`, `>=`, `<`, `<=`, `=`, `!=`, `Between`) and text (`Contains`, `Starts With`, `Equals`) query rules with `AND / OR`.
  - When query rules filter rows, **Row Group Subtotals and Grand Total MUST dynamically recalculate** strictly from the surviving filtered rows (including weighted percentages and derived formulas).
- **Exports:**
  - **Excel:** Plain numeric percentages (`0.00%`), clean formatting, multi-tab support, selected rows only.
  - **PDF:** Hang-free engine supporting **A4 Auto-Split** (repeating SL/dimensions across column chunks) and **Single Wide Sheet** (auto-expanding page width).