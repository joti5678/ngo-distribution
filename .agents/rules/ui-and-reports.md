# UI/UX Design, Warehouse Stock Hub & Dynamic Pivot BI Studio

## 1. Visual & Layout Standards
- **Sporty, Modern & Mobile-Responsive:** Dark gradient sticky headers (`from-slate-950 via-indigo-950 ...`), crisp status pills, hover/active animations, desktop tables + dedicated mobile card views.
- **Single-Page Scrolling Only:** Never trap main data tables inside fixed-height nested vertical scroll boxes (no double scrollbars). Use `overflow-x-clip` (never `overflow-hidden`) on containers holding `position: sticky` elements.
- **Full Readable Labels (No Cryptic Abbreviations):** Always show full human-readable names (`Transaction Type`, `Warehouse Name`, `From Warehouse`, `To Warehouse / Destination`, `Distribution Point`, `Distributed Quantity (Period)`).
- **Spacious Date Pickers:** Give `SportyDatePicker` at least `260px–290px` width so dates and `PAST`/`TODAY` badges never truncate.
- **Folding/Nested List Pagination Standard:**
  - **10 items per page** (20/page allowed for full flat ledger view).
  - Show **5 page buttons (`1–5`) initially**.
  - When `totalPages > visiblePageLimit`, render a **`+ Load More Pages`** button that reveals 5 more pages per click.

## 2. Warehouse Stock & Transactions Hub (`app/warehouse/stock/page.tsx`)
- **2 Main Tabs** with **independent active-tab Excel & PDF downloads**:
  1. **Current Stock Tab:**
     - Exact column order: `SL` | `Warehouse` | `Product Name` | `Code` | `Available Stock` | `Last Transactions (+)` | `Last Updated (GMT+6)`. (No `Category` column in table; keep `All / LPG / NFI` filter pills above.)
     - `Last Transactions` column contains only a sporty `+` / `−` toggle button that opens a folding transaction ledger below the row (showing IN/OUT/Transfer/Distribution/Damage, Running Balance, Counterpart, Reference, Remarks, Operator, with 10/page + Load More Pages).
     - Includes `Include Last Transactions` checkbox for Excel (adds 2nd sheet `Last Transactions`) and PDF (appends transaction history pages).
     - Header includes **`Check Mismatch & Adjust`** button -> opens reconciliation preview modal -> Common Master Password confirmation -> adjusts `inventory` table.
  2. **Current Transactions (DP-Wise) Tab:**
     - Loads `GET /api/warehouse/stock?mode=all_transactions&fromDate=...&toDate=...` (server computes accurate running balances first, then applies date filter).
     - Filters: GMT+6 Date Range + Quick Presets (`Today`, `Last 7 Days`, `This Month`, `All Dates`), Distribution Point, Warehouse, Product/Ref/Remarks search, Product Code, Transaction Type (`ALL`, `IN`, `OUT`, `entry`, `distribution`, `transfer_in`, `transfer_out`, `damage`).
     - Dynamic Sorting: `Latest Time First`, `Oldest Time First`, `Highest Qty`, `Lowest Qty`, `DP (A–Z)`, `Warehouse (A–Z)`, `Product Name (A–Z)`, `Product Code (A–Z)`.
     - View Modes: **DP-Wise Grouped** (collapsible DP cards, 10/page + Load More) and **Flat Ledger Table** (20/page + Load More).
     - Separate `Excel (Transactions)` and `PDF (Transactions)` exports.

## 3. Unified Dynamic Pivot BI Studio (`app/reporting/dynamic-report/` + `lib/dynamicReportEngine.ts`)
- **Unified Cross-Domain Architecture (`domain: 'unified'`):**
  - Left 7-column Cube Bank has 4 tabs: `Distribution Cubes`, `Warehouse & Stock Cubes`, `Direct Database Tables` (SuperAdmin only), and `ƒx Calculation Builder`.
  - Switching left palette tabs **NEVER resets** the right-side drop dock. Users can mix Distribution, Warehouse, CUBOID, Direct DB (`dbcol:<table>:<col>`, `db:<table>:<agg>:<col>`), and Formula columns in the same table.
  - Right 5-column **Sticky Floating Drop Dock** (`lg:sticky lg:top-[76px]`) holds `Row Groups`, `Column Groups`, `Values / Metrics`, `Left Fixed Summary`, and `Totals` switches. On mobile (`< lg`), renders a floating bottom bar + slide-up drawer.
- **Calculation Column Builder:**
  - Supports `[metric_key]`, chained `[calc:<id>]` references (topological dependency expansion), manual numbers, `+ - * /`, `( )`, comparisons (`> >= < <= = !=`), and functions `SUM()`, `AVG()`, `MAX()`, `MIN()`, `ABS()`, `IF(cond, trueVal, falseVal)`.
  - Supports inline editing of existing formulas and live syntax validation (`validateFormulaSyntax()`).
- **Dynamic Query & Condition Rules (`queryMatchMode: 'AND'|'OR'`, `queryRules: QueryRuleDef[]`):**
  - Numeric rules on any metric/formula: `gt`, `gte`, `lt`, `lte`, `eq`, `neq`, `between`, `is_not_empty`, `is_empty`.
  - Text rules on row dimensions: `contains`, `not_contains`, `eq`, `neq`, `starts_with`, `is_not_empty`, `is_empty`.
  - **Dynamic Filtered Totals:** When any query rule is active, Row Group Subtotals and Grand Total MUST recalculate strictly from surviving filtered rows (including weighted achievement `%`, `stock_mismatch`, and custom formulas).
- **Exports & Persistence:**
  - Plain styled Excel (`0.00%` numeric percentages, no background graphics, selected rows only, all sheet tabs).
  - Hang-free PDF supporting **A4 Auto-Split** (repeating SL/dimensions per chunk) and **Single Wide Sheet**.
  - Dedicated `Save / Load Format` (`dynamic_report_formats`) and `Save / Open Final Report` (`saved_dynamic_reports`).