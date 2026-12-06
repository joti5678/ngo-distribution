'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Folder,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';

interface RoleRecord {
  id: string;
  role_name: string;
  description: string | null;
  user_count: number;
  permission_count: number;
}

interface MenuRecord {
  id: string;
  title: string;
  path: string;
  is_parent: boolean;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
}

function isCoreAdminRole(roleName?: string | null): boolean {
  const up = String(roleName || '').trim().toUpperCase();
  return up.includes('SUPER ADMIN') || up === 'ADMIN' || up.includes('WEB ADMIN');
}

export default function PageAccessControl() {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [appMenus, setAppMenus] = useState<MenuRecord[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);

  const [allowedMenuIds, setAllowedMenuIds] = useState<Set<string>>(new Set());
  const [savedSnapshotKey, setSavedSnapshotKey] = useState<string>('');
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [menuSearch, setMenuSearch] = useState<string>('');

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingRole, setIsLoadingRole] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const serializeSet = (s: Set<string>) => Array.from(s).sort().join(',');

  const fetchInitialData = useCallback(async () => {
    setIsLoading(true);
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
      if (!res.ok) throw new Error(data.error || 'Failed to load access control data.');

      const loadedRoles: RoleRecord[] = data.roles || [];
      const activeMenus: MenuRecord[] = (data.menus || []).filter((m: MenuRecord) => m.is_active);
      setRoles(loadedRoles);
      setAppMenus(activeMenus);

      // প্রথমবার সব ফোল্ডার খোলা থাকবে যাতে সব সাব-পেজ এক নজরে দেখা যায়
      setExpandedFolders(new Set(activeMenus.filter((m) => m.is_parent).map((m) => m.id)));

      if (loadedRoles.length > 0) {
        setSelectedRoleId((prev) => {
          if (prev && loadedRoles.some((r) => r.id === prev)) return prev;
          const firstNonAdmin = loadedRoles.find((r) => !isCoreAdminRole(r.role_name));
          return firstNonAdmin ? firstNonAdmin.id : loadedRoles[0].id;
        });
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load access matrix.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const loadRoleAccess = useCallback(async (roleId: string) => {
    setIsLoadingRole(true);
    try {
      const res = await fetch(
        `/api/admin/access-control?roleId=${encodeURIComponent(roleId)}`,
        { cache: 'no-store' }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load role permissions.');

      const nextSet = new Set<string>((data.allowed_menu_ids || []).map(String));
      setAllowedMenuIds(nextSet);
      setSavedSnapshotKey(serializeSet(nextSet));
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load permissions for this role.');
    } finally {
      setIsLoadingRole(false);
    }
  }, []);

  useEffect(() => {
    if (selectedRoleId) {
      loadRoleAccess(selectedRoleId);
    } else {
      setAllowedMenuIds(new Set());
      setSavedSnapshotKey('');
    }
  }, [selectedRoleId, loadRoleAccess]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) || null,
    [roles, selectedRoleId]
  );

  const selectedIsCoreAdmin = isCoreAdminRole(selectedRole?.role_name);
  const hasUnsavedChanges =
    Boolean(selectedRoleId) &&
    !selectedIsCoreAdmin &&
    serializeSet(allowedMenuIds) !== savedSnapshotKey;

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
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
      map.set(k, list);
    }
    return map;
  }, [appMenus]);

  const filteredParents = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return parents;
    return parents.filter((p) => {
      const children = childrenByParent.get(p.id) || [];
      return (
        p.title.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q) ||
        children.some(
          (c) => c.title.toLowerCase().includes(q) || c.path.toLowerCase().includes(q)
        )
      );
    });
  }, [parents, childrenByParent, menuSearch]);

  // Access Toggles
  const toggleParentAccess = (parentId: string, childrenIds: string[]) => {
    if (selectedIsCoreAdmin) return;
    setAllowedMenuIds((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) {
        next.delete(parentId);
        childrenIds.forEach((cid) => next.delete(cid));
      } else {
        next.add(parentId);
        childrenIds.forEach((cid) => next.delete(cid));
      }
      return next;
    });
  };

  const toggleChildAccess = (childId: string, parentId: string, siblingIds: string[]) => {
    if (selectedIsCoreAdmin) return;
    setAllowedMenuIds((prev) => {
      const next = new Set(prev);
      // যদি প্যারেন্ট Wildcard চালু থাকে, তবে স্মার্টভাবে বাকি ভাই-বোন পেজগুলো রেখে শুধু এই পেজটিই বাদ দেওয়া
      if (next.has(parentId)) {
        next.delete(parentId);
        siblingIds.forEach((sid) => {
          if (sid !== childId) next.add(sid);
        });
        return next;
      }

      if (next.has(childId)) {
        next.delete(childId);
      } else {
        next.add(childId);
      }
      return next;
    });
  };

  const toggleFolderExpand = (folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const allExpanded = parents.length > 0 && parents.every((p) => expandedFolders.has(p.id));
  const toggleAllFolders = () => {
    if (allExpanded) setExpandedFolders(new Set());
    else setExpandedFolders(new Set(parents.map((p) => p.id)));
  };

  const handleSaveAccess = async () => {
    if (!selectedRoleId || selectedIsCoreAdmin) return;
    setIsSaving(true);
    try {
      const menuIdsArray = Array.from(allowedMenuIds);
      const res = await fetch('/api/admin/access-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_role_access',
          payload: { role_id: selectedRoleId, menu_ids: menuIdsArray },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save access matrix.');

      setSavedSnapshotKey(serializeSet(allowedMenuIds));
      setRoles((prev) =>
        prev.map((r) =>
          r.id === selectedRoleId ? { ...r, permission_count: menuIdsArray.length } : r
        )
      );
      showNotice('ok', data.message || 'Access configuration saved securely!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save access matrix.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950 text-white border-b border-emerald-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/user-page-management"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Back to Access Control Hub"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <KeyRound size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Page Access Control
              </h1>
              <p className="text-[11px] font-semibold text-emerald-200/85 truncate">
                Hierarchical wildcard folder &amp; per-page RBAC security matrix
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <span className="text-[10.5px] font-black px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 animate-pulse">
                Unsaved Changes
              </span>
            )}
            <button
              type="button"
              onClick={fetchInitialData}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition"
              title="Refresh"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1620px] mx-auto p-3.5 sm:p-5 space-y-5">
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
              Only Super Admin / Admin accounts can edit role route permissions.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT (3 cols): Role Selector */}
            <div className="xl:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden xl:sticky xl:top-20">
              <div className="p-4 bg-slate-900 text-white">
                <h2 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  1. Select User Role ({roles.length})
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Choose a role to configure its accessible pages
                </p>
              </div>

              <div className="p-3 space-y-2 max-h-[65vh] overflow-y-auto custom-scrollbar">
                {isLoading ? (
                  <div className="p-8 text-center text-xs font-bold text-slate-400">
                    Loading roles...
                  </div>
                ) : (
                  roles.map((role) => {
                    const isSelected = selectedRoleId === role.id;
                    const isAdmin = isCoreAdminRole(role.role_name);
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setSelectedRoleId(role.id)}
                        className={`w-full text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 border-indigo-700 text-white shadow-md'
                            : 'bg-slate-50/70 border-slate-200 hover:border-indigo-300 hover:bg-white text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-sm truncate">{role.role_name}</span>
                          {isAdmin && (
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              Full
                            </span>
                          )}
                        </div>
                        <div
                          className={`flex items-center gap-2 mt-1.5 text-[10.5px] font-bold ${
                            isSelected ? 'text-indigo-100' : 'text-slate-500'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Users size={11} /> {role.user_count}
                          </span>
                          <span>•</span>
                          <span>
                            {isAdmin ? 'All Routes' : `${role.permission_count} Rules`}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT (9 cols): Hierarchical Access Matrix */}
            <div className="xl:col-span-9 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              {!selectedRole ? (
                <div className="p-14 text-center text-slate-400 space-y-2">
                  <ShieldCheck size={40} className="mx-auto opacity-40" />
                  <p className="font-black text-base text-slate-600">Select a Role</p>
                </div>
              ) : (
                <>
                  {/* Matrix Action Header */}
                  <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm sm:text-base font-black text-slate-900">
                          2. Permissions for:{' '}
                          <span className="text-indigo-600">{selectedRole.role_name}</span>
                        </h2>
                        {selectedIsCoreAdmin && (
                          <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                            🔒 Full Access Locked
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                        {selectedIsCoreAdmin
                          ? 'Core Admin & Super Admin roles automatically have full access to all active routes.'
                          : 'Toggle folder for wildcard access, or toggle individual sub-pages below.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 sm:w-48">
                        <Search
                          size={13}
                          className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={menuSearch}
                          onChange={(e) => setMenuSearch(e.target.value)}
                          placeholder="Find page..."
                          className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={toggleAllFolders}
                        className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        {allExpanded ? 'Collapse All' : 'Expand All'}
                      </button>

                      {!selectedIsCoreAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAllowedMenuIds(new Set())}
                            className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                          >
                            Clear All
                          </button>

                          <button
                            type="button"
                            disabled={isSaving || isLoadingRole}
                            onClick={handleSaveAccess}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md transition disabled:opacity-50 cursor-pointer"
                          >
                            {isSaving ? (
                              <>
                                <Loader2 size={14} className="animate-spin" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <>
                                <Save size={14} />
                                <span>Save Security Matrix</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Folder & Sub-Page Cards */}
                  <div className="p-4 bg-slate-100/50">
                    {isLoadingRole ? (
                      <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                        <Loader2 size={18} className="animate-spin text-indigo-600" />
                        <span>Loading role permissions...</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                        {filteredParents.map((parent) => {
                          const children = childrenByParent.get(parent.id) || [];
                          const childrenIds = children.map((c) => c.id);
                          const isParentAllowed =
                            selectedIsCoreAdmin || allowedMenuIds.has(parent.id);
                          const allowedChildrenCount = isParentAllowed
                            ? children.length
                            : children.filter((c) => allowedMenuIds.has(c.id)).length;
                          const isPartiallyAllowed =
                            !isParentAllowed && allowedChildrenCount > 0;
                          const isExpanded =
                            menuSearch.trim().length > 0 || expandedFolders.has(parent.id);

                          return (
                            <div
                              key={parent.id}
                              className={`bg-white rounded-2xl border-2 overflow-hidden shadow-2xs transition-all ${
                                isParentAllowed
                                  ? 'border-emerald-400'
                                  : isPartiallyAllowed
                                  ? 'border-indigo-400'
                                  : 'border-slate-200'
                              }`}
                            >
                              {/* Parent Folder Bar */}
                              <div
                                className={`px-3.5 py-3 flex items-center justify-between gap-2 border-b ${
                                  isParentAllowed
                                    ? 'bg-emerald-50/70 border-emerald-200'
                                    : isPartiallyAllowed
                                    ? 'bg-indigo-50/60 border-indigo-100'
                                    : 'bg-slate-50 border-slate-100'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleFolderExpand(parent.id)}
                                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 transition shrink-0 cursor-pointer"
                                  title={isExpanded ? 'Collapse' : 'Expand'}
                                >
                                  <ChevronDown
                                    size={15}
                                    className={`transition-transform duration-200 ${
                                      isExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>

                                <div
                                  onClick={() => toggleParentAccess(parent.id, childrenIds)}
                                  className={`flex-1 min-w-0 flex items-center gap-2.5 ${
                                    selectedIsCoreAdmin ? 'cursor-default' : 'cursor-pointer'
                                  }`}
                                >
                                  <div
                                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                      isParentAllowed
                                        ? 'bg-emerald-600 text-white'
                                        : isPartiallyAllowed
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    <Folder size={16} />
                                  </div>
                                  <div className="min-w-0">
                                    <h3 className="font-black text-slate-900 text-sm truncate">
                                      {parent.title}
                                    </h3>
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider">
                                      {isParentAllowed ? (
                                        <span className="text-emerald-700">
                                          Wildcard Access (All {children.length} Pages)
                                        </span>
                                      ) : isPartiallyAllowed ? (
                                        <span className="text-indigo-700">
                                          Partial ({allowedChildrenCount}/{children.length} Pages)
                                        </span>
                                      ) : (
                                        <span className="text-slate-400">
                                          No Access ({children.length} Pages)
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={selectedIsCoreAdmin}
                                  onClick={() => toggleParentAccess(parent.id, childrenIds)}
                                  className={`w-6 h-6 rounded-md border-2 flex items-center justify-center transition shrink-0 ${
                                    isParentAllowed
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : isPartiallyAllowed
                                      ? 'bg-indigo-100 border-indigo-500 text-indigo-700'
                                      : 'bg-white border-slate-300'
                                  } ${
                                    selectedIsCoreAdmin
                                      ? 'opacity-60 cursor-not-allowed'
                                      : 'cursor-pointer'
                                  }`}
                                  title="Toggle Folder Wildcard Access"
                                >
                                  {(isParentAllowed || isPartiallyAllowed) && (
                                    <Check size={14} strokeWidth={3} />
                                  )}
                                </button>
                              </div>

                              {/* Sub-Pages List */}
                              {isExpanded && (
                                <div className="divide-y divide-slate-100 p-2 bg-white">
                                  {children.length === 0 ? (
                                    <p className="p-3 text-center text-xs font-semibold text-slate-400">
                                      No active sub-pages inside this folder.
                                    </p>
                                  ) : (
                                    children.map((child) => {
                                      const isChecked =
                                        isParentAllowed || allowedMenuIds.has(child.id);
                                      return (
                                        <button
                                          key={child.id}
                                          type="button"
                                          disabled={selectedIsCoreAdmin}
                                          onClick={() =>
                                            toggleChildAccess(child.id, parent.id, childrenIds)
                                          }
                                          className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition ${
                                            selectedIsCoreAdmin
                                              ? 'cursor-not-allowed opacity-75'
                                              : 'hover:bg-slate-50 cursor-pointer'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2.5 min-w-0 pl-2 border-l-2 border-slate-200">
                                            <FileText
                                              size={14}
                                              className={
                                                isChecked
                                                  ? 'text-indigo-600 shrink-0'
                                                  : 'text-slate-400 shrink-0'
                                              }
                                            />
                                            <div className="min-w-0">
                                              <p
                                                className={`text-xs font-extrabold truncate ${
                                                  isChecked
                                                    ? 'text-slate-900'
                                                    : 'text-slate-500'
                                                }`}
                                              >
                                                {child.title}
                                              </p>
                                              <p className="text-[10px] font-mono text-slate-400 truncate">
                                                {child.path}
                                              </p>
                                            </div>
                                          </div>

                                          <span
                                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0 ${
                                              isChecked ? 'bg-emerald-500' : 'bg-slate-300'
                                            }`}
                                          >
                                            <span
                                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                                                isChecked ? 'translate-x-4.5' : 'translate-x-1'
                                              }`}
                                            />
                                          </span>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}