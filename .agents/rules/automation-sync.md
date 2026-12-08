# Automation Hub, Portal Sync & Daily Helper Worker Rules

## 1. DP Master Manifest Registry (`app/automation/dp-manifests/page.tsx`)
- **5 Workspace Tabs:**
  1. `Camp / DP Manifest Registry` + Integrated Sync Hub (`Smart Sync`, `Manifest Validity Only`, `Whole Catalog HTML Only`)
  2. `Universal Auto-Routing, HH & Product Rules`:
     - **Section A (Dynamic Camp → DP Routing):** Supports adding new camps (`create_camp_routing`), editing camp names/DP/keywords (`save_camp_routing`), and Master Password–protected deletion (`delete_camp`) in `gdt_camps`.
     - **Section B (Manifest Types & HH Modes):** Supports `max_item_hh`, `sum_item_hh`, and `manual_required` defaults + auto-cascade rename.
     - **Section C (Product Keyword Rules):** Auto-routes uncategorized manifests and attaches warehouse products by manifest name keywords.
  3. `Category Board` (At-a-Glance drag-and-drop re-routing + quick product attach)
  4. `Manifest Alignment (Manual → Auto)` via atomic PostgreSQL RPC `rpc_align_manual_manifest` (`app/api/dp/manifests/align/route.ts`)
  5. `Recycle Bin` (Soft-deleted manifests recovery & 0-report locked permanent delete)

## 2. Coordination with `gdt-worker-app` (Daily Helper `.exe`)
- The Next.js web app NEVER runs Playwright browsers directly on serverless hosts. Instead, it queues jobs in **`gdt_jobs`** (`smart_sync`, `sync_catalog`, `sync_manifest_validity`, live report fetches, CUBOID stock fetches).
- Local Windows worker PCs running **Daily Helper (`E:\Distribution\gdt-worker-app`)** poll `gdt_jobs`, claim jobs using `target_worker_id` (or `AUTO`), stream progress logs to `gdt_jobs.logs`, and report live heartbeats to `gdt_workers`.
- Never change `gdt_jobs.job_type`, `gdt_jobs.payload` keys, or `gdt_workers` heartbeat schema without updating both `distribution-system` and `gdt-worker-app` together.