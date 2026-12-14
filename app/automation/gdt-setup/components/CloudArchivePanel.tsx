'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  Loader2,
  Monitor,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface CloudFileRow {
  id: string;
  storage_path: string;
  report_date: string;
  site_name: string;
  file_name: string;
  file_format: 'pdf' | 'excel' | 'word' | 'other';
  file_size_bytes: number;
  worker_name: string | null;
  created_at: string;
}

interface CloudStats {
  total_files_all: number;
  total_bytes_all: number;
  filtered_files: number;
  filtered_bytes: number;
}

interface CloudArchivePanelProps {
  masterPassword: string;
  cloudBackupEnabled: boolean;
  onToggleCloudBackup: (enabled: boolean) => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}

interface ConfirmDeleteState {
  title: string;
  description: string;
  action: 'delete_selected' | 'delete_folder' | 'delete_date_range' | 'delete_all_filtered';
  payload: Record<string, any>;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDhakaShort(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

function isRangeFolderKey(key: string): boolean {
  return /^\d{4}-\d{2}-\d{2}_to_\d{4}-\d{2}-\d{2}$/.test(key);
}

function getTodayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function renderFormatBadge(fmt: CloudFileRow['file_format']) {
  if (fmt === 'pdf') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black uppercase">
        <FileText size={11} /> PDF
      </span>
    );
  }
  if (fmt === 'excel') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase">
        <FileSpreadsheet size={11} /> Excel
      </span>
    );
  }
  if (fmt === 'word') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black uppercase">
        <FileText size={11} /> Word
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-black uppercase">
      <File size={11} /> File
    </span>
  );
}

export default function CloudArchivePanel({
  masterPassword,
  cloudBackupEnabled,
  onToggleCloudBackup,
  onNotice,
}: CloudArchivePanelProps) {
  const [files, setFiles] = useState<CloudFileRow[]>([]);
  const [stats, setStats] = useState<CloudStats>({
    total_files_all: 0,
    total_bytes_all: 0,
    filtered_files: 0,
    filtered_bytes: 0,
  });
  const [availableSites, setAvailableSites] = useState<string[]>([]);
  const [availableWorkers, setAvailableWorkers] = useState<string[]>([]);

  // Filters
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [folderType, setFolderType] = useState<'ALL' | 'DAILY' | 'RANGE'>('ALL');
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [workerFilter, setWorkerFilter] = useState<string>('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'pdf' | 'excel' | 'word'>('ALL');
  const [search, setSearch] = useState<string>('');

  // UI states
  const [loading, setLoading] = useState<boolean>(true);
  const [togglingBackup, setTogglingBackup] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Date-Range Delete Modal
  const [rangeDeleteOpen, setRangeDeleteOpen] = useState<boolean>(false);
  const [delFromDate, setDelFromDate] = useState<string>('');
  const [delToDate, setDelToDate] = useState<string>('');
  const [delIncludeRanges, setDelIncludeRanges] = useState<boolean>(false);
  const [delScopeSite, setDelScopeSite] = useState<string>('ALL');
  const [delScopeWorker, setDelScopeWorker] = useState<string>('ALL');

  // Explicit Delete Confirmation Modal
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (folderType !== 'ALL') params.set('folderType', folderType);
      if (siteFilter !== 'ALL') params.set('siteName', siteFilter);
      if (workerFilter !== 'ALL') params.set('workerName', workerFilter);
      if (formatFilter !== 'ALL') params.set('format', formatFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(`/api/gdt/cloud-files?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load cloud archive.');

      setFiles(data.files || []);
      setStats(
        data.stats || {
          total_files_all: 0,
          total_bytes_all: 0,
          filtered_files: 0,
          filtered_bytes: 0,
        }
      );
      setAvailableSites(data.available_sites || []);
      setAvailableWorkers(data.available_workers || []);
      setSelectedIds({});
    } catch (err: any) {
      onNotice('err', err?.message || 'Unable to load cloud files.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, folderType, siteFilter, workerFilter, formatFilter, search, onNotice]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  // Group files by Date / Date-Range folder key (mirrors PC folder structure)
  const groupedFolders = useMemo(() => {
    const map = new Map<string, CloudFileRow[]>();
    for (const f of files) {
      const key = f.report_date || 'Uncategorized';
      const arr = map.get(key) || [];
      arr.push(f);
      map.set(key, arr);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([folderKey, list]) => {
        const totalSize = list.reduce((s, x) => s + (Number(x.file_size_bytes) || 0), 0);
        const sitesInFolder = Array.from(new Set(list.map((x) => x.site_name)));
        const pcsInFolder = Array.from(
          new Set(list.map((x) => x.worker_name).filter(Boolean) as string[])
        );
        return {
          folderKey,
          isRange: isRangeFolderKey(folderKey),
          files: list,
          totalSize,
          sites: sitesInFolder,
          pcs: pcsInFolder,
        };
      });
  }, [files]);

  const checkedIds = useMemo(
    () => files.filter((f) => selectedIds[f.id]).map((f) => f.id),
    [files, selectedIds]
  );
  const allVisibleChecked = files.length > 0 && checkedIds.length === files.length;

  const toggleSelectAllVisible = () => {
    if (allVisibleChecked) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      files.forEach((f) => (next[f.id] = true));
      setSelectedIds(next);
    }
  };

  const toggleSelectFolder = (folderFiles: CloudFileRow[]) => {
    const allInFolderSelected =
      folderFiles.length > 0 && folderFiles.every((f) => Boolean(selectedIds[f.id]));
    setSelectedIds((prev) => {
      const next = { ...prev };
      folderFiles.forEach((f) => {
        if (allInFolderSelected) delete next[f.id];
        else next[f.id] = true;
      });
      return next;
    });
  };

  const handleDownloadSingle = async (file: CloudFileRow) => {
    setBusyKey(`dl:${file.id}`);
    try {
      const res = await fetch('/api/gdt/cloud-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'get_signed_url',
          masterPassword,
          payload: { storage_path: file.storage_path, file_name: file.file_name },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.signed_url) {
        throw new Error(data.error || 'Could not generate download link.');
      }
      const a = document.createElement('a');
      a.href = data.signed_url;
      a.download = file.file_name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: any) {
      onNotice('err', err?.message || 'File download failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadZip = async (
    params: { ids?: string[]; folder_key?: string; site_name?: string; worker_name?: string },
    busyTag: string
  ) => {
    setBusyKey(busyTag);
    try {
      const res = await fetch('/api/gdt/cloud-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'download_zip',
          masterPassword,
          payload: params,
        }),
      });

      if (!res.ok) {
        let errMsg = 'ZIP download failed.';
        try {
          const j = await res.json();
          if (j?.error) errMsg = j.error;
        } catch {
          // ignore
        }
        throw new Error(errMsg);
      }

      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const nameMatch = disp.match(/filename="([^"]+)"/i);
      const fileName = nameMatch ? nameMatch[1] : 'DP_Reports_Archive.zip';

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      onNotice('ok', `Downloaded ${fileName} successfully!`);
    } catch (err: any) {
      onNotice('err', err?.message || 'Could not create ZIP archive.');
    } finally {
      setBusyKey(null);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/gdt/cloud-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: confirmDelete.action,
          masterPassword,
          payload: { ...confirmDelete.payload, confirmed: true },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');

      setConfirmDelete(null);
      setRangeDeleteOpen(false);
      onNotice('ok', data.message || 'Deleted cloud files successfully.');
      await loadFiles();
    } catch (err: any) {
      onNotice('err', err?.message || 'Could not delete cloud files.');
    } finally {
      setDeleting(false);
    }
  };

  const freeTierLimitBytes = 1024 * 1024 * 1024; // 1 GB Free reference
  const usedPct = Math.min(100, (stats.total_bytes_all / freeTierLimitBytes) * 100);

  return (
    <div className="space-y-4">
      {/* Top Cloud Storage Meter + Auto-Backup Master Toggle */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-cyan-200 rounded-2xl p-4 shadow-sm space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud size={18} className="text-cyan-600" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Cloud Report Archive (PC-Offline Accessible)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Mirrors exact PC folders: <code>YYYY-MM-DD/Portal/</code> (1-day) &amp;{' '}
                  <code>FROM_to_TO/Portal/</code> (range summary)
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-black px-3 py-1 rounded-full bg-cyan-50 text-cyan-900 border border-cyan-200">
              {stats.total_files_all} File(s) • {formatBytes(stats.total_bytes_all)}
            </span>
          </div>

          <div className="space-y-1">
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
              <div
                className={`h-full rounded-full transition-all ${
                  usedPct > 80
                    ? 'bg-rose-500'
                    : usedPct > 50
                    ? 'bg-amber-500'
                    : 'bg-gradient-to-r from-cyan-500 to-indigo-600'
                }`}
                style={{ width: `${Math.max(usedPct, stats.total_files_all > 0 ? 1.5 : 0)}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-bold text-slate-500">
              <span>Used: {formatBytes(stats.total_bytes_all)}</span>
              <span>Free-Tier Reference: 1 GB ({usedPct.toFixed(1)}%)</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-indigo-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Auto-Save Copy to Cloud Server
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                When ON, every PDF/Excel/Word saved on any office PC is automatically mirrored here
                so you can download files even when office PCs are shut down.
              </p>
            </div>
            <button
              type="button"
              disabled={togglingBackup}
              onClick={async () => {
                setTogglingBackup(true);
                try {
                  await onToggleCloudBackup(!cloudBackupEnabled);
                } finally {
                  setTogglingBackup(false);
                }
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 transition cursor-pointer disabled:opacity-50 ${
                cloudBackupEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
              }`}
            >
              {togglingBackup
                ? 'Saving...'
                : cloudBackupEnabled
                ? '☁️ Backup: ON'
                : 'Backup: OFF'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                const today = getTodayGmt6();
                setDelFromDate(fromDate || today);
                setDelToDate(toDate || today);
                setDelScopeSite(siteFilter);
                setDelScopeWorker(workerFilter);
                setDelIncludeRanges(false);
                setRangeDeleteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black cursor-pointer"
            >
              <Calendar size={13} />
              <span>Delete by Date Range</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={loadFiles}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="relative z-20 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <SportyDatePicker
            label="Filter From Date (Optional)"
            value={fromDate}
            onChange={(d) => {
              setFromDate(d);
              if (toDate && d > toDate) setToDate(d);
            }}
          />
          <SportyDatePicker
            label="Filter To Date (Optional)"
            value={toDate}
            onChange={(d) => {
              setToDate(d);
              if (fromDate && d < fromDate) setFromDate(d);
            }}
            align="right"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Folder Type
            </label>
            <select
              value={folderType}
              onChange={(e) => setFolderType(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
            >
              <option value="ALL">All Folders</option>
              <option value="DAILY">1-Day Daily Folders</option>
              <option value="RANGE">Date-Range Summary</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Portal
            </label>
            <select
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
            >
              <option value="ALL">All Portals</option>
              {availableSites.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Uploaded PC
            </label>
            <select
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
            >
              <option value="ALL">All PCs</option>
              {availableWorkers.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              File Format
            </label>
            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
            >
              <option value="ALL">All Formats</option>
              <option value="pdf">PDF Only</option>
              <option value="excel">Excel Only</option>
              <option value="word">Word Only</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Search File / Folder
            </label>
            <div className="relative">
              <Search
                size={13}
                className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Manifest, date, filename..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white font-bold outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="lg:col-span-1">
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setFolderType('ALL');
                setSiteFilter('ALL');
                setWorkerFilter('ALL');
                setFormatFilter('ALL');
                setSearch('');
              }}
              className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold border border-slate-200 cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Action Strip */}
      <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 font-black cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allVisibleChecked}
              onChange={toggleSelectAllVisible}
              disabled={files.length === 0}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
            <span>
              Select All Visible ({checkedIds.length} / {files.length})
            </span>
          </label>
          <span className="text-[11px] text-slate-300 font-mono">
            Showing {groupedFolders.length} folder(s) • {formatBytes(stats.filtered_bytes)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={checkedIds.length === 0 || Boolean(busyKey)}
            onClick={() => handleDownloadZip({ ids: checkedIds }, 'zip:selected')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black disabled:opacity-40 cursor-pointer"
          >
            {busyKey === 'zip:selected' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <FileArchive size={13} />
            )}
            <span>Download Selected ZIP ({checkedIds.length})</span>
          </button>

          <button
            type="button"
            disabled={checkedIds.length === 0 || Boolean(busyKey)}
            onClick={() =>
              setConfirmDelete({
                title: `Delete ${checkedIds.length} Selected Cloud File(s)?`,
                description:
                  'These files will be permanently removed from Supabase Cloud Storage to free server space. Copies already saved on office PCs will NOT be affected.',
                action: 'delete_selected',
                payload: { ids: checkedIds },
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black disabled:opacity-40 cursor-pointer"
          >
            <Trash2 size={13} />
            <span>Delete Selected ({checkedIds.length})</span>
          </button>

          <button
            type="button"
            disabled={files.length === 0 || Boolean(busyKey)}
            onClick={() =>
              setConfirmDelete({
                title: `Delete All ${files.length} Filtered Cloud File(s)?`,
                description: `Permanently delete all ${files.length} file(s) (${formatBytes(
                  stats.filtered_bytes
                )}) matching your current filter from Cloud Storage? Office PC copies remain untouched.`,
                action: 'delete_all_filtered',
                payload: {
                  from_date: fromDate,
                  to_date: toDate,
                  site_name: siteFilter,
                  worker_name: workerFilter,
                  format: formatFilter,
                  folder_type: folderType,
                },
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-rose-600 text-white border border-white/20 font-extrabold disabled:opacity-35 cursor-pointer transition"
          >
            <Trash2 size={12} />
            <span>Delete All Filtered ({files.length})</span>
          </button>
        </div>
      </div>

      {/* Folder-Grouped File List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 flex flex-col items-center gap-2">
          <Loader2 size={24} className="animate-spin text-indigo-600" />
          <span className="text-xs font-bold">Loading Cloud Report Archive...</span>
        </div>
      ) : groupedFolders.length === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-200 p-12 text-center space-y-2">
          <p className="text-3xl">☁️</p>
          <p className="text-sm font-black text-slate-800">No cloud-backed report files found</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Whenever Daily Helper downloads a PDF, Excel, or Word report with{' '}
            <strong>Auto-Save Copy to Cloud Server</strong> enabled, it appears here automatically
            organized by date (<code>YYYY-MM-DD</code>) and range (<code>FROM_to_TO</code>).
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {groupedFolders.map((grp) => {
            const isCollapsed = Boolean(collapsedFolders[grp.folderKey]);
            const selectedInFolder = grp.files.filter((f) => selectedIds[f.id]).length;
            const allInFolderChecked =
              grp.files.length > 0 && selectedInFolder === grp.files.length;

            return (
              <div
                key={grp.folderKey}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                {/* Date / Range Folder Header */}
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={allInFolderChecked}
                      onChange={() => toggleSelectFolder(grp.files)}
                      className="w-4 h-4 accent-indigo-600 cursor-pointer"
                      title="Select all files in this folder"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedFolders((prev) => ({
                          ...prev,
                          [grp.folderKey]: !prev[grp.folderKey],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 font-black text-slate-900 cursor-pointer"
                    >
                      {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                      <Folder
                        size={16}
                        className={grp.isRange ? 'text-violet-600' : 'text-amber-500'}
                      />
                      <span className="font-mono text-sm">{grp.folderKey}</span>
                    </button>

                    <span
                      className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full border ${
                        grp.isRange
                          ? 'bg-violet-100 text-violet-900 border-violet-200'
                          : 'bg-emerald-100 text-emerald-900 border-emerald-200'
                      }`}
                    >
                      {grp.isRange ? 'Range Summary' : '1-Day Daily'}
                    </span>

                    <span className="text-[11px] font-bold text-slate-600">
                      {grp.files.length} file{grp.files.length === 1 ? '' : 's'} (
                      {formatBytes(grp.totalSize)})
                    </span>

                    {grp.sites.map((st) => (
                      <span
                        key={st}
                        className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200"
                      >
                        {st}
                      </span>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        handleDownloadZip(
                          {
                            folder_key: grp.folderKey,
                            site_name: siteFilter,
                            worker_name: workerFilter,
                          },
                          `zip:${grp.folderKey}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] disabled:opacity-45 cursor-pointer"
                    >
                      {busyKey === `zip:${grp.folderKey}` ? (
                        <Loader2 size={11} className="animate-spin" />
                      ) : (
                        <FileArchive size={11} />
                      )}
                      <span>Download Folder ZIP</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        setConfirmDelete({
                          title: `Delete Cloud Folder "${grp.folderKey}"?`,
                          description: `Permanently delete ${grp.files.length} file(s) (${formatBytes(
                            grp.totalSize
                          )}) inside "${grp.folderKey}" from Cloud Storage? Copies on office PCs remain safe.`,
                          action: 'delete_folder',
                          payload: {
                            folder_key: grp.folderKey,
                            site_name: siteFilter,
                            worker_name: workerFilter,
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-black text-[11px] transition disabled:opacity-45 cursor-pointer"
                    >
                      <Trash2 size={11} />
                      <span>Delete Folder</span>
                    </button>
                  </div>
                </div>

                {/* Files Table Inside Folder */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs min-w-[740px]">
                      <thead className="bg-slate-100/70 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                        <tr>
                          <th className="py-2 px-3 w-10 text-center">Sel</th>
                          <th className="py-2 px-3">Portal &amp; File Name</th>
                          <th className="py-2 px-3 w-24">Format</th>
                          <th className="py-2 px-3 w-36">Uploaded PC</th>
                          <th className="py-2 px-3 text-right w-24">Size</th>
                          <th className="py-2 px-3 w-36">Synced (GMT+6)</th>
                          <th className="py-2 px-3 text-right w-36">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {grp.files.map((f) => (
                          <tr
                            key={f.id}
                            className={selectedIds[f.id] ? 'bg-indigo-50/50' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedIds[f.id])}
                                onChange={() =>
                                  setSelectedIds((prev) => ({
                                    ...prev,
                                    [f.id]: !prev[f.id],
                                  }))
                                }
                                className="accent-indigo-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <span className="text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 mr-1.5">
                                {f.site_name}
                              </span>
                              <span className="font-bold text-slate-900 break-all">
                                {f.file_name}
                              </span>
                            </td>
                            <td className="py-2 px-3">{renderFormatBadge(f.file_format)}</td>
                            <td className="py-2 px-3">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                                <Monitor size={11} className="text-indigo-500 shrink-0" />
                                <span className="truncate max-w-[115px]">
                                  {f.worker_name || 'Unknown PC'}
                                </span>
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-slate-600">
                              {formatBytes(f.file_size_bytes)}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                              {formatDhakaShort(f.created_at)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() => handleDownloadSingle(f)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-600 text-cyan-800 hover:text-white border border-cyan-200 font-black text-[10.5px] transition disabled:opacity-40 cursor-pointer"
                                >
                                  {busyKey === `dl:${f.id}` ? (
                                    <Loader2 size={11} className="animate-spin" />
                                  ) : (
                                    <Download size={11} />
                                  )}
                                  <span>Download</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() =>
                                    setConfirmDelete({
                                      title: 'Delete Cloud File?',
                                      description: `Permanently delete "${f.file_name}" (${formatBytes(
                                        f.file_size_bytes
                                      )}) from Cloud Storage?`,
                                      action: 'delete_selected',
                                      payload: { ids: [f.id] },
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Delete this cloud file"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* DATE-RANGE CLEANUP MODAL */}
      {rangeDeleteOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => !deleting && setRangeDeleteOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-rose-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-rose-700 to-red-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar size={18} />
                <h3 className="text-base font-black">Delete Cloud Files by Date Range</h3>
              </div>
              <button
                type="button"
                onClick={() => setRangeDeleteOpen(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 font-medium">
                Free up server storage by removing cloud-backed files between two dates. Local
                copies stored on your office PCs will remain completely untouched.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SportyDatePicker
                  label="Delete From Date *"
                  value={delFromDate}
                  onChange={setDelFromDate}
                  required
                />
                <SportyDatePicker
                  label="Delete To Date *"
                  value={delToDate}
                  onChange={setDelToDate}
                  align="right"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Portal Scope
                  </label>
                  <select
                    value={delScopeSite}
                    onChange={(e) => setDelScopeSite(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                  >
                    <option value="ALL">All Portals</option>
                    {availableSites.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    PC Scope
                  </label>
                  <select
                    value={delScopeWorker}
                    onChange={(e) => setDelScopeWorker(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                  >
                    <option value="ALL">All PCs</option>
                    {availableWorkers.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={delIncludeRanges}
                  onChange={(e) => setDelIncludeRanges(e.target.checked)}
                  className="accent-rose-600"
                />
                <span>Also delete multi-day Summary folders (FROM_to_TO) inside this range</span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRangeDeleteOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!delFromDate || !delToDate}
                  onClick={() =>
                    setConfirmDelete({
                      title: `Confirm Date-Range Delete (${delFromDate} → ${delToDate})`,
                      description: `Permanently delete all matching Cloud files from ${delFromDate} to ${delToDate} (Portal: ${delScopeSite}, PC: ${delScopeWorker})?`,
                      action: 'delete_date_range',
                      payload: {
                        from_date: delFromDate,
                        to_date: delToDate,
                        site_name: delScopeSite,
                        worker_name: delScopeWorker,
                        format: formatFilter,
                        include_range_folders: delIncludeRanges,
                      },
                    })
                  }
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-45 cursor-pointer"
                >
                  Review &amp; Delete Range
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EXPLICIT DELETE CONFIRMATION MODAL */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-rose-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-900 font-black text-sm">
                <AlertTriangle size={17} className="text-rose-600" />
                <span>{confirmDelete.title}</span>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="text-rose-700 font-bold cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <p className="leading-relaxed">{confirmDelete.description}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={executeConfirmedDelete}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-50 cursor-pointer"
                >
                  {deleting && <Loader2 size={13} className="animate-spin" />}
                  <span>{deleting ? 'Deleting...' : 'Yes, Delete Permanently'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}