'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Edit3,
  FileText,
  Folder,
  FolderPlus,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

interface MenuRecord {
  id: string;
  title: string;
  path: string;
  is_parent: boolean;
  parent_id: string | null;
  icon_name: string | null;
  sort_order: number;
  is_active: boolean;
}

const ICON_OPTIONS = [
  'Dashboard',
  'Users',
  'Shield',
  'Database',
  'Manifest',
  'Catalog',
  'Filter',
  'Plus',
  'Folder',
];

export default function RouteManagementPage() {
  const [appMenus, setAppMenus] = useState<MenuRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit Modal States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [modalType, setModalType] = useState<'folder' | 'page'>('page');
  const [editId, setEditId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    path: '',
    parent_id: '',
    icon_name: 'Folder',
  });

  // Common Master Password Delete Modal
  const [menuToDelete, setMenuToDelete] = useState<MenuRecord | null>(null);
  const [masterPwd, setMasterPwd] = useState('');
  const [deleteErr, setDeleteErr] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Toast Notice
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/admin/access-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed.');
    return data;
  };

  const fetchMenus = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/access-control', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load menus.');
      setAppMenus(data.menus || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load route architecture.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMenus(false);
  }, [fetchMenus]);

  const parents = useMemo(
    () =>
      appMenus
        .filter((m) => m.is_parent)
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)),
    [appMenus]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string, MenuRecord[]>();
    for (const m of appMenus) {
      if (m.is_parent || !m.parent_id) continue;
      const list = map.get(m.parent_id) || [];
      list.push(m);
      map.set(m.parent_id, list);
    }
    for (const [key, list] of map.entries()) {
      list.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
      map.set(key, list);
    }
    return map;
  }, [appMenus]);

  const filteredParents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return parents;
    return parents.filter((p) => {
      const children = childrenByParent.get(p.id) || [];
      const parentHit =
        p.title.toLowerCase().includes(q) || p.path.toLowerCase().includes(q);
      const childHit = children.some(
        (c) => c.title.toLowerCase().includes(q) || c.path.toLowerCase().includes(q)
      );
      return parentHit || childHit;
    });
  }, [parents, childrenByParent, searchQuery]);

  const openModal = (
    mode: 'add' | 'edit',
    type: 'folder' | 'page',
    menuData: MenuRecord | null = null,
    defaultParentId?: string
  ) => {
    setModalMode(mode);
    setModalType(type);
    setEditId(menuData ? menuData.id : null);

    if (mode === 'edit' && menuData) {
      setFormData({
        title: menuData.title || '',
        path: menuData.path || '',
        parent_id: menuData.parent_id || '',
        icon_name: menuData.icon_name || 'Folder',
      });
    } else {
      setFormData({
        title: '',
        path: '',
        parent_id:
          type === 'page'
            ? defaultParentId || (parents.length > 0 ? parents[0].id : '')
            : '',
        icon_name: 'Folder',
      });
    }
    setIsModalOpen(true);
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.path.trim()) return;

    setIsSaving(true);
    try {
      const payload = {
        id: editId,
        title: formData.title.trim(),
        path: formData.path.trim(),
        is_parent: modalType === 'folder',
        parent_id: modalType === 'page' ? formData.parent_id : null,
        icon_name: modalType === 'folder' ? formData.icon_name : null,
      };

      const res = await callApi(modalMode === 'add' ? 'create_menu' : 'update_menu', payload);
      showNotice('ok', res.message || 'Saved successfully!');
      setIsModalOpen(false);
      await fetchMenus(true);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save menu.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (menu: MenuRecord) => {
    const nextState = !menu.is_active;
    setAppMenus((prev) =>
      prev.map((m) => (m.id === menu.id ? { ...m, is_active: nextState } : m))
    );
    try {
      const res = await callApi('toggle_menu_active', {
        id: menu.id,
        is_active: nextState,
      });
      showNotice('ok', res.message || 'Status updated.');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update status.');
      await fetchMenus(true);
    }
  };

  const handleMoveItems = async (list: MenuRecord[], idx: number, direction: 'up' | 'down') => {
    if (isReordering) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const reordered = [...list];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const orderMap = new Map<string, number>();
    reordered.forEach((item, i) => orderMap.set(item.id, (i + 1) * 10));

    setAppMenus((prev) =>
      prev.map((m) => (orderMap.has(m.id) ? { ...m, sort_order: orderMap.get(m.id)! } : m))
    );

    setIsReordering(true);
    try {
      await callApi('reorder_menus', { ordered_ids: reordered.map((m) => m.id) });
      showNotice('ok', 'Sidebar sequence saved!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to reorder menus.');
      await fetchMenus(true);
    } finally {
      setIsReordering(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!menuToDelete) return;
    setDeleteErr('');

    if (!masterPwd.trim()) {
      setDeleteErr('Common Master Password is required.');
      return;
    }

    setIsDeleting(true);
    try {
      const res = await callApi('delete_menu', { id: menuToDelete.id }, masterPwd);
      setMenuToDelete(null);
      showNotice('ok', res.message || 'Menu item deleted permanently.');
      await fetchMenus(true);
    } catch (err: any) {
      setDeleteErr(err?.message || 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const totalSubPages = appMenus.filter((m) => !m.is_parent).length;
  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-sky-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/user-page-management"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Back to Access Control Hub"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="w-9 h-9 rounded-xl bg-sky-500/25 border border-sky-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Link2 size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Route &amp; Menu Builder
              </h1>
              <p className="text-[11px] font-semibold text-sky-200/85 truncate">
                Dynamic sidebar folders, sub-pages, visibility &amp; display sequence
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openModal('add', 'page')}
              disabled={parents.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-extrabold transition disabled:opacity-40 cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Sub-Page</span>
            </button>

            <button
              type="button"
              onClick={() => openModal('add', 'folder')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black shadow-sm transition cursor-pointer"
            >
              <FolderPlus size={14} />
              <span>New Menu Folder</span>
            </button>

            <button
              type="button"
              onClick={() => fetchMenus(false)}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition"
              title="Refresh"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto p-3.5 sm:p-5 space-y-5">
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
              <span>{notice.text}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)} className="font-black">
              ✕
            </button>
          </div>
        )}

        {accessDenied ? (
          <div className="bg-white border-2 border-dashed border-rose-300 rounded-3xl p-12 text-center space-y-3 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
              <Lock size={30} />
            </div>
            <h2 className="text-lg font-black text-slate-900">Super Admin Access Required</h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Only Super Admin / Admin accounts can modify sidebar routes and navigation menus.
            </p>
          </div>
        ) : (
          <>
            {/* Top Summary & Search Strip */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-3 py-1 rounded-full bg-slate-900 text-white font-black">
                  {parents.length} Menu Folders
                </span>
                <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-extrabold">
                  {totalSubPages} Sub-Pages
                </span>
                <Link
                  href="/admin/user-page-management/access"
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-extrabold transition"
                >
                  <KeyRound size={12} />
                  <span>Assign to Roles →</span>
                </Link>
              </div>

              <div className="relative sm:w-72">
                <Search
                  size={14}
                  className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search menu title or /path..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>

            {isLoading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                <Loader2 size={18} className="animate-spin text-indigo-600" />
                <span>Loading dynamic navigation architecture...</span>
              </div>
            ) : filteredParents.length === 0 ? (
              <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-12 text-center space-y-2">
                <p className="text-sm font-black text-slate-700">No menu folders found</p>
                <p className="text-xs text-slate-500">
                  Clear your search filter or create a new parent menu folder above.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredParents.map((parent, pIdx) => {
                  const allChildren = childrenByParent.get(parent.id) || [];
                  const q = searchQuery.trim().toLowerCase();
                  const visibleChildren = q
                    ? allChildren.filter(
                        (c) =>
                          c.title.toLowerCase().includes(q) ||
                          c.path.toLowerCase().includes(q) ||
                          parent.title.toLowerCase().includes(q)
                      )
                    : allChildren;

                  return (
                    <div
                      key={parent.id}
                      className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden"
                    >
                      {/* Folder Header */}
                      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 px-4 py-3.5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {!isSearching && (
                            <div className="flex flex-col gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={pIdx === 0 || isReordering}
                                onClick={() => handleMoveItems(parents, pIdx, 'up')}
                                className="p-0.5 rounded bg-white/10 hover:bg-indigo-500 text-slate-200 disabled:opacity-25 cursor-pointer"
                                title="Move Folder Up"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={pIdx === parents.length - 1 || isReordering}
                                onClick={() => handleMoveItems(parents, pIdx, 'down')}
                                className="p-0.5 rounded bg-white/10 hover:bg-indigo-500 text-slate-200 disabled:opacity-25 cursor-pointer"
                                title="Move Folder Down"
                              >
                                <ArrowDown size={12} />
                              </button>
                            </div>
                          )}

                          <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-cyan-300 shrink-0">
                            <Folder size={18} />
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3
                                className={`font-black text-sm sm:text-base truncate ${
                                  !parent.is_active ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {parent.title}
                              </h3>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-indigo-200">
                                {allChildren.length} page{allChildren.length === 1 ? '' : 's'}
                              </span>
                              {parent.icon_name && (
                                <span className="text-[9.5px] font-mono px-2 py-0.5 rounded bg-black/30 text-cyan-200">
                                  Icon: {parent.icon_name}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                              {parent.path}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openModal('add', 'page', null, parent.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500/80 hover:bg-indigo-500 text-white text-[11px] font-extrabold transition cursor-pointer"
                          >
                            <Plus size={12} />
                            <span>Add Page</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleActive(parent)}
                            className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-black uppercase border transition cursor-pointer ${
                              parent.is_active
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 hover:bg-emerald-500/30'
                                : 'bg-slate-700 text-slate-300 border-slate-600 hover:bg-slate-600'
                            }`}
                          >
                            {parent.is_active ? 'Active' : 'Hidden'}
                          </button>

                          <button
                            type="button"
                            onClick={() => openModal('edit', 'folder', parent)}
                            className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-white border border-amber-400/30 transition cursor-pointer"
                            title="Edit Folder"
                          >
                            <Edit3 size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setMenuToDelete(parent);
                              setMasterPwd('');
                              setDeleteErr('');
                            }}
                            className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-400/30 transition cursor-pointer"
                            title="Delete Folder"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Sub-Pages List */}
                      <div className="divide-y divide-slate-100 bg-slate-50/40">
                        {visibleChildren.length === 0 ? (
                          <div className="px-5 py-6 text-center text-xs font-semibold text-slate-400">
                            No sub-pages inside this folder yet.
                          </div>
                        ) : (
                          visibleChildren.map((child, cIdx) => (
                            <div
                              key={child.id}
                              className="px-4 py-3 hover:bg-white transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-3 min-w-0 sm:pl-4">
                                {!isSearching && (
                                  <div className="flex flex-col gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={cIdx === 0 || isReordering}
                                      onClick={() => handleMoveItems(allChildren, cIdx, 'up')}
                                      className="p-0.5 rounded bg-slate-200/80 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 disabled:opacity-25 cursor-pointer"
                                      title="Move Up"
                                    >
                                      <ArrowUp size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={cIdx === allChildren.length - 1 || isReordering}
                                      onClick={() => handleMoveItems(allChildren, cIdx, 'down')}
                                      className="p-0.5 rounded bg-slate-200/80 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 disabled:opacity-25 cursor-pointer"
                                      title="Move Down"
                                    >
                                      <ArrowDown size={11} />
                                    </button>
                                  </div>
                                )}

                                <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                                  <FileText size={15} />
                                </div>

                                <div className="min-w-0">
                                  <p
                                    className={`text-sm font-extrabold truncate ${
                                      child.is_active
                                        ? 'text-slate-900'
                                        : 'text-slate-400 line-through'
                                    }`}
                                  >
                                    {child.title}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-500 truncate">
                                    {child.path}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center justify-end gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleActive(child)}
                                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition cursor-pointer ${
                                    child.is_active
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                      : 'bg-slate-200 text-slate-600 border-slate-300 hover:bg-slate-300'
                                  }`}
                                >
                                  {child.is_active ? 'Active' : 'Hidden'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openModal('edit', 'page', child)}
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition cursor-pointer"
                                  title="Edit Sub-Page"
                                >
                                  <Edit3 size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuToDelete(child);
                                    setMasterPwd('');
                                    setDeleteErr('');
                                  }}
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                                  title="Delete Sub-Page"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* ADD / EDIT MENU MODAL */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSaving && setIsModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  Navigation Builder
                </p>
                <h3 className="text-base font-black mt-0.5">
                  {modalMode === 'add' ? 'Create New' : 'Edit'}{' '}
                  {modalType === 'folder' ? 'Menu Folder' : 'Sub-Page'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveMenu} className="p-5 space-y-4 text-xs">
              {modalType === 'page' && (
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Parent Menu Folder *
                  </label>
                  <select
                    value={formData.parent_id}
                    onChange={(e) => setFormData({ ...formData, parent_id: e.target.value })}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-sm font-black text-indigo-950 outline-none focus:border-indigo-500"
                  >
                    {parents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Title / Display Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder={modalType === 'folder' ? 'e.g. Warehouse Operations' : 'e.g. Daily Report'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  URL Path *
                </label>
                <input
                  type="text"
                  required
                  value={formData.path}
                  onChange={(e) => setFormData({ ...formData, path: e.target.value })}
                  placeholder={
                    modalType === 'folder' ? '/distribution' : '/distribution/report'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-mono font-bold text-slate-900 outline-none"
                />
                <p className="text-[10.5px] text-slate-400 mt-1">
                  Must start with <code className="font-mono font-bold">/</code> (e.g.{' '}
                  <code className="font-mono">/warehouse/stock</code>)
                </p>
              </div>

              {modalType === 'folder' && (
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Sidebar Icon
                  </label>
                  <select
                    value={formData.icon_name}
                    onChange={(e) => setFormData({ ...formData, icon_name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-bold text-slate-900 outline-none"
                  >
                    {ICON_OPTIONS.map((icon) => (
                      <option key={icon} value={icon}>
                        {icon}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isSaving
                    ? 'Saving...'
                    : modalMode === 'add'
                    ? 'Create Now'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD DELETE MODAL */}
      {menuToDelete && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setMenuToDelete(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-rose-700 to-red-700 text-white flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest opacity-80">
                  Common Master Password
                </p>
                <h3 className="text-base font-black mt-0.5">Delete Navigation Item</h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setMenuToDelete(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-1">
                <p className="font-black text-sm">{menuToDelete.title}</p>
                <p className="font-mono text-[11px] text-rose-700">{menuToDelete.path}</p>
                {menuToDelete.is_parent && (
                  <p className="text-[11px] font-bold text-rose-700 pt-1">
                    Warning: Deleting this parent folder will also delete all sub-pages inside it!
                  </p>
                )}
              </div>

              {deleteErr && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold">
                  ⚠️ {deleteErr}
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Common Master Password *
                </label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={masterPwd}
                  onChange={(e) => {
                    setMasterPwd(e.target.value);
                    setDeleteErr('');
                  }}
                  placeholder="Enter Common Master Password"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-rose-500 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setMenuToDelete(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeleting || !masterPwd.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black shadow-md disabled:opacity-45 cursor-pointer"
                >
                  {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}