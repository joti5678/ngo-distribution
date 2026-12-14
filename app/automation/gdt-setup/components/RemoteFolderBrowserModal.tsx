'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Download,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';

interface RemoteFolderEntry {
  name: string;
  path: string;
}

interface RemoteFileEntry {
  name: string;
  path: string;
  size: number;
  mtime?: string;
}

interface RemoteShortcutEntry {
  label: string;
  path: string;
}

interface RemoteDirResult {
  current_path: string;
  parent_path: string | null;
  drives: string[];
  shortcuts?: RemoteShortcutEntry[];
  folders: RemoteFolderEntry[];
  files?: RemoteFileEntry[];
  file_count?: number;
  created_path?: string;
}

interface RemoteDownloadResult {
  storage_path: string;
  signed_url: string;
  file_name: string;
  size_bytes: number;
  file_count?: number;
}

interface RemoteFolderBrowserModalProps {
  open: boolean;
  worker: {
    worker_id: string;
    worker_name: string;
    status: string;
    pdf_base_dir: string | null;
  } | null;
  masterPassword: string;
  fallbackPath: string;
  onClose: () => void;
  onSelectFolder: (folderPath: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderFileIcon(fileName: string) {
  const low = fileName.toLowerCase();
  if (low.endsWith('.xlsx') || low.endsWith('.xls') || low.endsWith('.csv')) {
    return <FileSpreadsheet size={15} className="text-emerald-600 shrink-0" />;
  }
  if (low.endsWith('.pdf')) {
    return <FileText size={15} className="text-rose-600 shrink-0" />;
  }
  if (low.endsWith('.docx') || low.endsWith('.doc')) {
    return <FileText size={15} className="text-blue-600 shrink-0" />;
  }
  if (low.endsWith('.zip')) {
    return <FileArchive size={15} className="text-amber-600 shrink-0" />;
  }
  return <File size={15} className="text-slate-500 shrink-0" />;
}

export default function RemoteFolderBrowserModal({
  open,
  worker,
  masterPassword,
  fallbackPath,
  onClose,
  onSelectFolder,
}: RemoteFolderBrowserModalProps) {
  const [addressInput, setAddressInput] = useState<string>('');
  const [currentPath, setCurrentPath] = useState<string>('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [drives, setDrives] = useState<string[]>([]);
  const [shortcuts, setShortcuts] = useState<RemoteShortcutEntry[]>([]);
  const [folders, setFolders] = useState<RemoteFolderEntry[]>([]);
  const [files, setFiles] = useState<RemoteFileEntry[]>([]);
  const [fileCount, setFileCount] = useState<number>(0);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');

  // Create New Folder inline state
  const [showNewFolderBox, setShowNewFolderBox] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [isCreatingFolder, setIsCreatingFolder] = useState<boolean>(false);

  const abortPollRef = useRef<boolean>(false);

  const sendAndWaitCommand = useCallback(
    async <T = any,>(
      command:
        | 'list_directory'
        | 'create_directory'
        | 'remote_download_file'
        | 'remote_download_folder',
      commandPayload: Record<string, any>,
      timeoutMs = 25000
    ): Promise<T | null> => {
      if (!worker) throw new Error('No worker PC selected.');

      const postRes = await fetch('/api/gdt/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'send_worker_command',
          masterPassword,
          payload: {
            worker_id: worker.worker_id,
            command,
            command_payload: commandPayload,
            issued_by: 'Remote Folder Browser',
          },
        }),
      });

      const postData = await postRes.json();
      if (!postRes.ok || !postData.command?.id) {
        throw new Error(postData.error || 'Could not contact remote PC.');
      }

      const cmdId = postData.command.id;
      const startedAt = Date.now();

      while (!abortPollRef.current && Date.now() - startedAt < timeoutMs) {
        await new Promise((r) => setTimeout(r, 750));
        if (abortPollRef.current) return null;

        const pollRes = await fetch(
          `/api/gdt/vault?commandId=${encodeURIComponent(cmdId)}`,
          { cache: 'no-store' }
        );
        if (!pollRes.ok) continue;
        const pollData = await pollRes.json();
        const cmd = pollData.command;
        if (!cmd) continue;

        if (cmd.status === 'done') {
          return (cmd.result_data || null) as T | null;
        }
        if (cmd.status === 'error') {
          throw new Error(cmd.result_message || 'Remote PC returned an error.');
        }
      }

      if (abortPollRef.current) return null;
      throw new Error(
        'Timed out waiting for PC response. Make sure Daily Helper on that PC is updated and online.'
      );
    },
    [worker, masterPassword]
  );

  const applyDirResult = (data: RemoteDirResult | null) => {
    if (!data) return;
    setCurrentPath(data.current_path || '');
    setAddressInput(data.current_path || '');
    setParentPath(data.parent_path ?? null);
    setDrives(Array.isArray(data.drives) ? data.drives : []);
    setShortcuts(Array.isArray(data.shortcuts) ? data.shortcuts : []);
    setFolders(Array.isArray(data.folders) ? data.folders : []);
    setFiles(Array.isArray(data.files) ? data.files : []);
    setFileCount(Number(data.file_count) || (Array.isArray(data.files) ? data.files.length : 0));
  };

  const browseTo = useCallback(
    async (targetPath: string, fallbackIfMissing = false) => {
      if (!worker) return;
      setIsLoading(true);
      setErrorText('');
      setStatusBanner('');
      try {
        const resData = await sendAndWaitCommand<RemoteDirResult>('list_directory', {
          path: targetPath,
          fallback_if_missing: fallbackIfMissing,
        });
        applyDirResult(resData);
      } catch (err: any) {
        setErrorText(err?.message || 'Unable to read directory on PC.');
      } finally {
        setIsLoading(false);
      }
    },
    [worker, sendAndWaitCommand]
  );

  useEffect(() => {
    if (open && worker) {
      abortPollRef.current = false;
      const startDir = worker.pdf_base_dir || fallbackPath || '';
      setAddressInput(startDir);
      setCurrentPath(startDir);
      setShowNewFolderBox(false);
      setNewFolderName('');
      setErrorText('');
      setStatusBanner('');
      setDownloadingKey(null);
      if (worker.status !== 'offline') {
        browseTo(startDir, true);
      }
    }
    return () => {
      abortPollRef.current = true;
    };
  }, [open, worker, fallbackPath, browseTo]);

  const scheduleTempCleanup = (storagePath: string) => {
    if (!storagePath || !storagePath.startsWith('_temp_transfers/')) return;
    setTimeout(() => {
      fetch('/api/gdt/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cleanup_temp_transfer',
          masterPassword,
          payload: { storage_path: storagePath },
        }),
      }).catch(() => {});
    }, 35000);
  };

  const triggerSignedDownload = (res: RemoteDownloadResult) => {
    const a = document.createElement('a');
    a.href = res.signed_url;
    a.download = res.file_name || 'download';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    scheduleTempCleanup(res.storage_path);
  };

  const handleRemoteDownloadFile = async (file: RemoteFileEntry) => {
    setDownloadingKey(`file:${file.path}`);
    setErrorText('');
    setStatusBanner(`Transferring "${file.name}" from ${worker?.worker_name}...`);
    try {
      const res = await sendAndWaitCommand<RemoteDownloadResult>(
        'remote_download_file',
        { file_path: file.path },
        45000
      );
      if (!res?.signed_url) {
        throw new Error('Remote PC did not return a download link.');
      }
      triggerSignedDownload(res);
      setStatusBanner(
        `Downloading "${res.file_name}" (${formatBytes(res.size_bytes)}) — temporary relay auto-cleans in 35s.`
      );
    } catch (err: any) {
      setErrorText(err?.message || 'Remote file download failed.');
      setStatusBanner('');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleRemoteDownloadFolderZip = async (folderPath: string, folderLabel: string) => {
    if (!folderPath) return;
    setDownloadingKey(`dir:${folderPath}`);
    setErrorText('');
    setStatusBanner(`Compressing folder "${folderLabel}" into ZIP on ${worker?.worker_name}...`);
    try {
      const res = await sendAndWaitCommand<RemoteDownloadResult>(
        'remote_download_folder',
        { folder_path: folderPath },
        60000
      );
      if (!res?.signed_url) {
        throw new Error('Remote PC did not return a ZIP download link.');
      }
      triggerSignedDownload(res);
      setStatusBanner(
        `Downloading "${res.file_name}" (${res.file_count || 0} file(s), ${formatBytes(
          res.size_bytes
        )}) — temporary relay auto-cleans in 35s.`
      );
    } catch (err: any) {
      setErrorText(err?.message || 'Remote folder ZIP download failed.');
      setStatusBanner('');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleCreateNewFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newFolderName.trim();
    if (!cleanName || !currentPath) return;

    setIsCreatingFolder(true);
    setErrorText('');
    try {
      const resData = await sendAndWaitCommand<RemoteDirResult>('create_directory', {
        parent_path: currentPath,
        folder_name: cleanName,
      });
      applyDirResult(resData);
      setNewFolderName('');
      setShowNewFolderBox(false);
      setStatusBanner(`Created folder "${cleanName}" on ${worker?.worker_name}.`);
    } catch (err: any) {
      setErrorText(err?.message || 'Could not create folder on remote PC.');
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleConfirmSelection = async (chosenPath: string) => {
    const clean = chosenPath.trim();
    if (!clean) return;
    setIsSaving(true);
    setErrorText('');
    try {
      await onSelectFolder(clean);
      onClose();
    } catch (err: any) {
      setErrorText(err?.message || 'Could not save folder for this PC.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!open || !worker) return null;

  const isOffline = worker.status === 'offline';
  const busyTransfer = Boolean(downloadingKey);

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => !isSaving && !busyTransfer && onClose()}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-indigo-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-cyan-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive size={19} className="text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-black truncate">
                Remote PC File &amp; Folder Explorer — {worker.worker_name}
              </h3>
              <p className="text-[11px] text-cyan-200/85 font-semibold truncate">
                Browse drives, create folders, set saving path, or download any file / folder ZIP
                live from this PC
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving || busyTransfer}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {/* Manual / Direct Path Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isOffline) browseTo(addressInput.trim(), false);
            }}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <button
              type="button"
              disabled={isOffline || isLoading || parentPath === null}
              onClick={() => parentPath !== null && browseTo(parentPath, false)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-bold disabled:opacity-40 cursor-pointer shrink-0"
              title="Go up one level"
            >
              <ArrowUp size={13} />
              <span>Up</span>
            </button>

            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="e.g. E:\Distribution\DP_Reports or D:\GDT_Files"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border-2 border-indigo-200 bg-white font-mono font-bold text-slate-900 outline-none focus:border-indigo-500"
            />

            <button
              type="submit"
              disabled={isOffline || isLoading}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black disabled:opacity-45 cursor-pointer shrink-0"
            >
              Open Path
            </button>

            <button
              type="button"
              disabled={isOffline || isLoading}
              onClick={() => browseTo(currentPath || '', false)}
              className="p-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer shrink-0"
              title="Refresh directory"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin text-indigo-600' : ''} />
            </button>
          </form>

          {/* Quick Drives & User Shortcuts */}
          {!isOffline && (drives.length > 0 || shortcuts.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => browseTo('', false)}
                className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer ${
                  !currentPath
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                💻 All Drives
              </button>
              {drives.map((drv) => (
                <button
                  key={drv}
                  type="button"
                  disabled={isLoading}
                  onClick={() => browseTo(drv, false)}
                  className={`px-2.5 py-1 rounded-lg border font-mono font-extrabold text-[11px] cursor-pointer ${
                    currentPath.toUpperCase().startsWith(drv.toUpperCase())
                      ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                  }`}
                >
                  {drv}
                </button>
              ))}
              {shortcuts.map((sc) => (
                <button
                  key={sc.label}
                  type="button"
                  disabled={isLoading}
                  onClick={() => browseTo(sc.path, false)}
                  className="px-2.5 py-1 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-900 hover:bg-cyan-100 font-bold text-[11px] cursor-pointer"
                >
                  ★ {sc.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Folder Toolbar: Info + Download Current Folder ZIP + New Folder */}
        {!isOffline && currentPath && (
          <div className="px-5 py-2.5 bg-indigo-50/50 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="text-[11px] text-slate-600 font-semibold">
              Inside <strong className="font-mono text-slate-900">{currentPath}</strong> (
              {folders.length} folder{folders.length === 1 ? '' : 's'}, {fileCount} file
              {fileCount === 1 ? '' : 's'})
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {!showNewFolderBox ? (
                <>
                  <button
                    type="button"
                    disabled={isLoading || busyTransfer}
                    onClick={() =>
                      handleRemoteDownloadFolderZip(
                        currentPath,
                        currentPath.split(/[\\/]/).filter(Boolean).pop() || 'Folder'
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] disabled:opacity-45 cursor-pointer"
                    title="Compress all files inside this folder on the remote PC and download as ZIP (up to 46 MB)"
                  >
                    {downloadingKey === `dir:${currentPath}` ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <FileArchive size={12} />
                    )}
                    <span>Download Current Folder ZIP</span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoading || busyTransfer}
                    onClick={() => setShowNewFolderBox(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] disabled:opacity-45 cursor-pointer"
                  >
                    <FolderPlus size={13} />
                    <span>+ New Folder</span>
                  </button>
                </>
              ) : (
                <form onSubmit={handleCreateNewFolder} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="New folder name..."
                    className="px-2.5 py-1 rounded-lg border border-emerald-400 bg-white font-bold text-xs outline-none w-44"
                  />
                  <button
                    type="submit"
                    disabled={isCreatingFolder || !newFolderName.trim()}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] disabled:opacity-45 cursor-pointer"
                  >
                    {isCreatingFolder ? 'Creating...' : 'Create'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewFolderBox(false);
                      setNewFolderName('');
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-600 font-bold text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {statusBanner && (
          <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center gap-2">
            {busyTransfer && <Loader2 size={13} className="animate-spin shrink-0" />}
            <span>{statusBanner}</span>
          </div>
        )}

        {errorText && (
          <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold">
            ⚠️ {errorText}
          </div>
        )}

        {/* Directory & Files Listing Body */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar text-xs space-y-4">
          {isOffline ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-2xl">🔌</p>
              <p className="font-black text-slate-800">
                {worker.worker_name} is currently OFFLINE
              </p>
              <p className="text-slate-500 max-w-md mx-auto">
                Live browsing &amp; direct PC downloads require Daily Helper to be online on that
                PC. You can still type a custom saving path above and save it, or use{' '}
                <strong>Tab 5: Cloud Report Archive</strong> to download backed-up files while this
                PC is off.
              </p>
            </div>
          ) : isLoading ? (
            <div className="py-14 text-center text-slate-500 flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-indigo-600" />
              <span className="font-bold">Reading files &amp; folders from {worker.worker_name}...</span>
            </div>
          ) : folders.length === 0 && files.length === 0 ? (
            <div className="py-12 text-center text-slate-500 space-y-1">
              <p className="text-2xl">📂</p>
              <p className="font-bold text-slate-700">This folder is currently empty.</p>
              <p className="text-[11px]">
                Click <strong>+ New Folder</strong> to create one, or click{' '}
                <strong>Use This Folder for PC</strong> below.
              </p>
            </div>
          ) : (
            <>
              {/* Subfolders Section */}
              {folders.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10.5px] font-black uppercase tracking-wider text-slate-500">
                    Folders ({folders.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {folders.map((f) => {
                      const isZippingThis = downloadingKey === `dir:${f.path}`;
                      return (
                        <div
                          key={f.path}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 transition"
                        >
                          <button
                            type="button"
                            onClick={() => browseTo(f.path, false)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <Folder size={16} className="text-amber-500 shrink-0" />
                            <span className="font-bold text-slate-800 truncate">{f.name}</span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {currentPath && (
                              <button
                                type="button"
                                disabled={busyTransfer || isSaving}
                                onClick={() => handleRemoteDownloadFolderZip(f.path, f.name)}
                                title={`Download "${f.name}" as ZIP`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-800 hover:text-white border border-indigo-200 font-black text-[10.5px] transition disabled:opacity-40 cursor-pointer"
                              >
                                {isZippingThis ? (
                                  <Loader2 size={11} className="animate-spin" />
                                ) : (
                                  <FileArchive size={11} />
                                )}
                                <span>ZIP</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isSaving || busyTransfer}
                              onClick={() => handleConfirmSelection(f.path)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 font-black text-[10.5px] transition disabled:opacity-40 cursor-pointer"
                            >
                              Set Path
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Files Section */}
              {files.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10.5px] font-black uppercase tracking-wider text-slate-500">
                    Files Inside Current Folder ({files.length})
                  </p>
                  <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
                    {files.map((file) => {
                      const isDlThis = downloadingKey === `file:${file.path}`;
                      return (
                        <div
                          key={file.path}
                          className="px-3 py-2 bg-white hover:bg-slate-50 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {renderFileIcon(file.name)}
                            <span className="font-bold text-slate-800 truncate">{file.name}</span>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[10.5px] font-mono text-slate-500">
                              {formatBytes(file.size)}
                            </span>
                            <button
                              type="button"
                              disabled={busyTransfer || isSaving}
                              onClick={() => handleRemoteDownloadFile(file)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-600 text-cyan-800 hover:text-white border border-cyan-200 font-black text-[10.5px] transition disabled:opacity-40 cursor-pointer"
                            >
                              {isDlThis ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <Download size={11} />
                              )}
                              <span>Download</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-black uppercase text-slate-500 block">
              Selected Saving Folder for {worker.worker_name} (Auto-created if needed)
            </span>
            <span className="font-mono font-bold text-indigo-900 truncate block">
              {addressInput.trim() || currentPath || '(No folder selected)'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isSaving || busyTransfer}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 font-bold cursor-pointer disabled:opacity-40"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isSaving || busyTransfer || !(addressInput.trim() || currentPath)}
              onClick={() => handleConfirmSelection(addressInput.trim() || currentPath)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-sm disabled:opacity-45 cursor-pointer"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{isSaving ? 'Saving...' : 'Use This Folder for PC'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}