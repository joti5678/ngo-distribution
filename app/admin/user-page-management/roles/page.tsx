'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Edit3,
  FileText,
  Folder,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';

interface AssignedUserLite {
  id: string;
  full_name: string;
  email: string;
  status: string;
  legacy_role: string | null;
  is_role_mismatched: boolean;
}

interface RoleRecord {
  id: string;
  role_name: string;
  description: string | null;
  created_at: string;
  is_core_admin?: boolean;
  user_count: number;
  mismatched_user_count?: number;
  permission_count: number;
  allowed_menu_ids?: string[];
  assigned_users?: AssignedUserLite[];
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

interface StaleProfileItem {
  id: string;
  full_name: string;
  email: string;
  role_id: string;
  expected_role_name: string;
  stored_legacy_role: string | null;
}

function isCoreAdminRole(roleName?: string | null): boolean {
  const up = String(roleName || '').trim().toUpperCase();
  return up.includes('SUPER ADMIN') || up === 'ADMIN' || up.includes('WEB ADMIN');
}

export default function RoleManagementPage() {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [appMenus, setAppMenus] = useState<MenuRecord[]>([]);
  const [staleProfiles, setStaleProfiles] = useState<StaleProfileItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STANDARD' | 'CORE' | 'WITH_USERS'>('ALL');

  // Interactive Create / Edit / Clone Popup Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [modalTab, setModalTab] = useState<'details' | 'permissions' | 'users'>('details');
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [formRoleName, setFormRoleName] = useState('');
  const [formRoleDesc, setFormRoleDesc] = useState('');
  const [formAllowedMenuIds, setFormAllowedMenuIds] = useState<Set<string>>(new Set());
  const [permSearch, setPermSearch] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [modalError, setModalError] = useState('');
  const [isSavingModal, setIsSavingModal] = useState(false);

  // Common Master Password Delete Modal
  const [roleToDelete, setRoleToDelete] = useState<RoleRecord | null>(null);
  const [masterPwd, setMasterPwd] = useState('');
  const [deleteErr, setDeleteErr] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Toast Notice
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  }, []);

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

  const fetchRolesData = useCallback(async () => {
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
      if (!res.ok) throw new Error(data.error || 'Failed to load roles.');
      setRoles(data.roles || []);
      setAppMenus((data.menus || []).filter((m: MenuRecord) => m.is_active));
      setStaleProfiles(data.stale_profiles || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load roles.');
    } finally {
      setIsLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    fetchRolesData();
  }, [fetchRolesData]);

  // Active Menu Tree for Inline Permission Editor inside Modal
  const parentMenus = useMemo(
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

  const filteredModalParents = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return parentMenus;
    return parentMenus.filter((p) => {
      const children = childrenByParent.get(p.id) || [];
      return (
        p.title.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q) ||
        children.some(
          (c) => c.title.toLowerCase().includes(q) || c.path.toLowerCase().includes(q)
        )
      );
    });
  }, [parentMenus, childrenByParent, permSearch]);

  // Open Create / Edit / Clone Modal
  const openCreateModal = (cloneFrom?: RoleRecord) => {
    setModalMode('create');
    setEditingRole(null);
    setModalTab('details');
    setFormRoleName(cloneFrom ? `${cloneFrom.role_name} (Copy)` : '');
    setFormRoleDesc(cloneFrom?.description || '');
    setFormAllowedMenuIds(
      new Set<string>(cloneFrom && !isCoreAdminRole(cloneFrom.role_name) ? cloneFrom.allowed_menu_ids || [] : [])
    );
    setPermSearch('');
    setExpandedFolders(new Set(parentMenus.map((p) => p.id)));
    setModalError('');
    setModalOpen(true);
  };

  const openEditModal = (
    role: RoleRecord,
    initialTab: 'details' | 'permissions' | 'users' = 'details'
  ) => {
    setModalMode('edit');
    setEditingRole(role);
    setModalTab(initialTab);
    setFormRoleName(role.role_name);
    setFormRoleDesc(role.description || '');
    setFormAllowedMenuIds(new Set<string>(role.allowed_menu_ids || []));
    setPermSearch('');
    setExpandedFolders(new Set(parentMenus.map((p) => p.id)));
    setModalError('');
    setModalOpen(true);
  };

  const editingIsCore =
    modalMode === 'edit' && Boolean(editingRole && isCoreAdminRole(editingRole.role_name));

  // Permission Toggles inside Modal
  const toggleParentPerm = (parentId: string, childIds: string[]) => {
    if (editingIsCore) return;
    setFormAllowedMenuIds((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) {
        next.delete(parentId);
        childIds.forEach((cid) => next.delete(cid));
      } else {
        next.add(parentId);
        childIds.forEach((cid) => next.delete(cid));
      }
      return next;
    });
  };

  const toggleChildPerm = (childId: string, parentId: string, siblingIds: string[]) => {
    if (editingIsCore) return;
    setFormAllowedMenuIds((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) {
        next.delete(parentId);
        siblingIds.forEach((sid) => {
          if (sid !== childId) next.add(sid);
        });
        return next;
      }
      if (next.has(childId)) next.delete(childId);
      else next.add(childId);
      return next;
    });
  };

  const handleSaveRoleModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');
    const cleanName = formRoleName.trim();
    if (!cleanName) {
      setModalError('Role Name is required.');
      setModalTab('details');
      return;
    }

    setIsSavingModal(true);
    try {
      const menuIdsArray = Array.from(formAllowedMenuIds);
      if (modalMode === 'create') {
        const res = await callApi('create_role', {
          role_name: cleanName,
          description: formRoleDesc.trim(),
          menu_ids: menuIdsArray,
        });
        showNotice('ok', res.message || `Role "${cleanName}" created!`);
      } else if (editingRole) {
        const payload: Record<string, any> = {
          id: editingRole.id,
          role_name: cleanName,
          description: formRoleDesc.trim(),
        };
        if (!editingIsCore) {
          payload.menu_ids = menuIdsArray;
        }
        const res = await callApi('update_role', payload);
        showNotice('ok', res.message || `Role "${cleanName}" saved & synced!`);
      }

      setModalOpen(false);
      await fetchRolesData();
      window.dispatchEvent(new Event('dp-nav-updated'));
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save role.');
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleSyncAllProfiles = async () => {
    setIsSyncing(true);
    try {
      const res = await callApi('sync_all_profile_roles');
      showNotice('ok', res.message || 'All user profiles synced with latest role names!');
      await fetchRolesData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Sync failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleToDelete) return;
    setDeleteErr('');

    if (!masterPwd.trim()) {
      setDeleteErr('Common Master Password is required.');
      return;
    }

    setIsDeleting(true);
    try {
      const res = await callApi('delete_role', { id: roleToDelete.id }, masterPwd);
      setRoles((prev) => prev.filter((r) => r.id !== roleToDelete.id));
      setRoleToDelete(null);
      showNotice('ok', res.message || 'Role deleted successfully.');
    } catch (err: any) {
      setDeleteErr(err?.message || 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredRoles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roles.filter((r) => {
      const core = isCoreAdminRole(r.role_name);
      if (roleFilter === 'CORE' && !core) return false;
      if (roleFilter === 'STANDARD' && core) return false;
      if (roleFilter === 'WITH_USERS' && (r.user_count || 0) === 0) return false;
      if (!q) return true;
      const userHit = (r.assigned_users || []).some(
        (u) =>
          u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
      return (
        r.role_name.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        userHit
      );
    });
  }, [roles, searchQuery, roleFilter]);

  const kpi = useMemo(() => {
    const coreCount = roles.filter((r) => isCoreAdminRole(r.role_name)).length;
    const totalUsers = roles.reduce((sum, r) => sum + (Number(r.user_count) || 0), 0);
    const totalSubPages = appMenus.filter((m) => !m.is_parent).length;
    return { totalRoles: roles.length, coreCount, totalUsers, totalSubPages };
  }, [roles, appMenus]);

  const effectiveAllowedPagesCount = useMemo(() => {
    if (editingIsCore) return appMenus.filter((m) => !m.is_parent).length;
    let count = 0;
    for (const parent of parentMenus) {
      const kids = childrenByParent.get(parent.id) || [];
      if (formAllowedMenuIds.has(parent.id)) {
        count += kids.length;
      } else {
        count += kids.filter((c) => formAllowedMenuIds.has(c.id)).length;
      }
    }
    return count;
  }, [editingIsCore, appMenus, parentMenus, childrenByParent, formAllowedMenuIds]);

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/user-page-management"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Back to Access Control Hub"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="w-9 h-9 rounded-xl bg-blue-500/25 border border-blue-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Role Management Studio
              </h1>
              <p className="text-[11px] font-semibold text-blue-200/85 truncate">
                Create, edit, clone roles, configure permissions &amp; keep user profiles synced
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:brightness-110 text-white text-xs font-black shadow-md transition active:scale-95 cursor-pointer"
            >
              <Plus size={15} />
              <span>New Role</span>
            </button>

            <Link
              href="/admin/user-page-management/access"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-xs transition"
            >
              <KeyRound size={14} />
              <span className="hidden sm:inline">Full Matrix</span>
            </Link>

            <button
              type="button"
              onClick={fetchRolesData}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition cursor-pointer"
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
            className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-black cursor-pointer"
            >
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
              Only Super Admin / Admin accounts can create or modify system roles.
            </p>
          </div>
        ) : (
          <>
            {/* DATABASE ROLE MISMATCH AUTO-DETECTOR BANNER */}
            {staleProfiles.length > 0 && (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border-2 border-amber-300 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <AlertTriangle size={20} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xs sm:text-sm font-black text-amber-950">
                      Legacy Role Name Mismatch Detected ({staleProfiles.length} User Profile
                      {staleProfiles.length === 1 ? '' : 's'})
                    </h3>
                    <p className="text-[11px] font-semibold text-amber-900/90 leading-relaxed">
                      Some user profiles still store an older text role in{' '}
                      <code className="font-mono bg-white/80 px-1 rounded">profiles.role</code>{' '}
                      (e.g.{' '}
                      <strong>
                        {staleProfiles[0]?.full_name}: &ldquo;
                        {staleProfiles[0]?.stored_legacy_role || 'Empty'}&rdquo; → should be &ldquo;
                        {staleProfiles[0]?.expected_role_name}&rdquo;
                      </strong>
                      ). Click Sync to fix everywhere instantly.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={handleSyncAllProfiles}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-md shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {isSyncing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  <span>{isSyncing ? 'Syncing Database...' : 'Sync All Profiles Now'}</span>
                </button>
              </div>
            )}

            {/* 4 Interactive KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <button
                type="button"
                onClick={() => setRoleFilter('ALL')}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                  roleFilter === 'ALL'
                    ? 'bg-white border-indigo-500 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-indigo-300'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-slate-400">Total Roles</span>
                <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 tabular-nums">
                  {kpi.totalRoles}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter(roleFilter === 'CORE' ? 'ALL' : 'CORE')}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                  roleFilter === 'CORE'
                    ? 'bg-rose-50/60 border-rose-400 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-rose-300'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-rose-600">
                  Core Protected
                </span>
                <p className="text-2xl sm:text-3xl font-black text-rose-700 mt-1 tabular-nums">
                  {kpi.coreCount}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter(roleFilter === 'WITH_USERS' ? 'ALL' : 'WITH_USERS')}
                className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                  roleFilter === 'WITH_USERS'
                    ? 'bg-emerald-50/60 border-emerald-400 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-emerald-300'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-emerald-700">
                  Assigned Users
                </span>
                <p className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1 tabular-nums">
                  {kpi.totalUsers}
                </p>
              </button>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white border border-indigo-800 shadow-sm">
                <span className="text-[10px] font-black uppercase text-indigo-300">
                  Active App Pages
                </span>
                <p className="text-2xl sm:text-3xl font-black text-cyan-300 mt-1 tabular-nums">
                  {kpi.totalSubPages}
                </p>
              </div>
            </div>

            {/* Directory Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All Roles (${roles.length})` },
                      {
                        id: 'STANDARD',
                        label: `Standard (${roles.length - kpi.coreCount})`,
                      },
                      { id: 'CORE', label: `Core Admin (${kpi.coreCount})` },
                      { id: 'WITH_USERS', label: 'Has Users' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRoleFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                        roleFilter === tab.id
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative md:w-72">
                  <Search
                    size={14}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search role, description, or user..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4">
                {isLoading ? (
                  <div className="p-14 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 size={18} className="animate-spin text-indigo-600" />
                    <span>Loading system roles, permissions &amp; user assignments...</span>
                  </div>
                ) : filteredRoles.length === 0 ? (
                  <div className="p-12 text-center space-y-2">
                    <p className="text-sm font-black text-slate-600">
                      No roles match your current filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => openCreateModal()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black cursor-pointer"
                    >
                      <Plus size={14} /> Create New Role
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredRoles.map((role) => {
                      const isCore = isCoreAdminRole(role.role_name);
                      const assignedUsers = role.assigned_users || [];
                      const mismatchedCnt = role.mismatched_user_count || 0;

                      return (
                        <div
                          key={role.id}
                          className={`rounded-2xl border-2 p-4 flex flex-col justify-between gap-4 transition-all ${
                            isCore
                              ? 'bg-gradient-to-br from-indigo-50/75 via-white to-violet-50/60 border-indigo-200 hover:border-indigo-400'
                              : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-md'
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h4 className="font-black text-slate-950 text-base leading-tight">
                                    {role.role_name}
                                  </h4>
                                  {isCore && (
                                    <span className="bg-rose-100 text-rose-700 border border-rose-200 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                      Core Protected
                                    </span>
                                  )}
                                  {mismatchedCnt > 0 && (
                                    <span
                                      className="bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-full"
                                      title="Legacy profiles.role out of sync"
                                    >
                                      {mismatchedCnt} Sync Needed
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <p className="text-xs font-medium text-slate-500 leading-relaxed min-h-[32px]">
                              {role.description || 'No description provided yet.'}
                            </p>

                            {/* Interactive Quick-Jump Badges */}
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => openEditModal(role, 'users')}
                                className="inline-flex items-center gap-1 font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 border border-slate-200 transition cursor-pointer"
                                title="Inspect assigned users"
                              >
                                <Users size={11} />
                                <span>
                                  {role.user_count} User{role.user_count === 1 ? '' : 's'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditModal(role, 'permissions')}
                                className="inline-flex items-center gap-1 font-extrabold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition cursor-pointer"
                                title="View or edit route permissions"
                              >
                                <KeyRound size={11} />
                                <span>
                                  {isCore
                                    ? 'Full Wildcard Access'
                                    : `${role.permission_count} Route Rule${
                                        role.permission_count === 1 ? '' : 's'
                                      }`}
                                </span>
                              </button>
                            </div>

                            {/* Assigned Users Preview Chips */}
                            {assignedUsers.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pt-1">
                                {assignedUsers.slice(0, 3).map((u) => (
                                  <span
                                    key={u.id}
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border truncate max-w-[140px] ${
                                      u.is_role_mismatched
                                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                                        : 'bg-indigo-50/70 text-indigo-900 border-indigo-200/70'
                                    }`}
                                    title={
                                      u.is_role_mismatched
                                        ? `${u.full_name} — Legacy DB role: "${u.legacy_role || 'Empty'}"`
                                        : `${u.full_name} (${u.email})`
                                    }
                                  >
                                    {u.full_name}
                                  </span>
                                ))}
                                {assignedUsers.length > 3 && (
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(role, 'users')}
                                    className="text-[10px] font-black text-indigo-700 hover:underline px-1 cursor-pointer"
                                  >
                                    +{assignedUsers.length - 3} more
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Card Action Footer */}
                          <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
                            <Link
                              href={`/admin/user-page-management/users?roleId=${encodeURIComponent(
                                role.id
                              )}`}
                              className="text-[11px] font-extrabold text-indigo-700 hover:underline"
                            >
                              View Users →
                            </Link>

                            <div className="flex items-center gap-1.5">
                              {!isCore && (
                                <button
                                  type="button"
                                  onClick={() => openCreateModal(role)}
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-cyan-50 text-slate-600 hover:text-cyan-700 border border-slate-200 transition cursor-pointer"
                                  title="Clone Role & Permissions"
                                >
                                  <Copy size={13} />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => openEditModal(role, 'details')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black shadow-2xs transition cursor-pointer"
                              >
                                <Edit3 size={12} />
                                <span>Edit Role</span>
                              </button>

                              {!isCore && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRoleToDelete(role);
                                    setMasterPwd('');
                                    setDeleteErr('');
                                  }}
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                                  title="Delete Role"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* INTERACTIVE CREATE / EDIT ROLE POPUP MODAL (3 TABS)               */}
      {/* ================================================================= */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !isSavingModal && setModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-2xl bg-indigo-500/25 border border-indigo-400/40 text-cyan-300 flex items-center justify-center shrink-0">
                  {modalMode === 'create' ? <Plus size={20} /> : <Edit3 size={18} />}
                </span>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-black truncate">
                    {modalMode === 'create'
                      ? 'Create New System Role'
                      : `Edit Role: ${editingRole?.role_name || ''}`}
                  </h3>
                  <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                    Configure role identity, page access permissions &amp; inspect assigned users
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingModal}
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Tab Switcher */}
            <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalTab('details')}
                className={`px-4 py-2 rounded-t-xl text-xs font-black border-b-2 transition cursor-pointer ${
                  modalTab === 'details'
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                1. Role Details
              </button>

              <button
                type="button"
                onClick={() => setModalTab('permissions')}
                className={`px-4 py-2 rounded-t-xl text-xs font-black border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer ${
                  modalTab === 'permissions'
                    ? 'border-emerald-600 text-emerald-700 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <KeyRound size={13} />
                <span>2. Route Permissions</span>
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                  {editingIsCore ? 'All' : effectiveAllowedPagesCount}
                </span>
              </button>

              {modalMode === 'edit' && editingRole && (
                <button
                  type="button"
                  onClick={() => setModalTab('users')}
                  className={`px-4 py-2 rounded-t-xl text-xs font-black border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer ${
                    modalTab === 'users'
                      ? 'border-violet-600 text-violet-700 bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Users size={13} />
                  <span>3. Assigned Users</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-violet-100 text-violet-800 text-[10px]">
                    {editingRole.user_count}
                  </span>
                </button>
              )}
            </div>

            {/* Modal Body */}
            <form
              id="role-studio-form"
              onSubmit={handleSaveRoleModal}
              className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar"
            >
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-extrabold">
                  ⚠️ {modalError}
                </div>
              )}

              {/* TAB 1: DETAILS */}
              {modalTab === 'details' && (
                <div className="space-y-4">
                  {editingIsCore && (
                    <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs font-bold text-purple-900 flex items-center gap-2">
                      <Lock size={15} className="text-purple-600 shrink-0" />
                      <span>
                        This is a <strong>Core Protected Admin Role</strong>. Its name and wildcard
                        access are locked for system safety, but you can update its description.
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1.5">
                      Role Name *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={editingIsCore}
                      value={formRoleName}
                      onChange={(e) => {
                        setFormRoleName(e.target.value);
                        setModalError('');
                      }}
                      placeholder="e.g. Distribution Officer / Warehouse Focal"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border-2 border-slate-300 focus:border-indigo-500 focus:bg-white text-sm font-black text-slate-900 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    {modalMode === 'edit' && !editingIsCore && (
                      <p className="text-[11px] font-semibold text-emerald-700 mt-1.5">
                        ✓ Renaming this role automatically syncs every assigned user&apos;s{' '}
                        <code className="font-mono bg-emerald-50 px-1 rounded">profiles.role</code>{' '}
                        across all pages.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1.5">
                      Description / Operational Responsibility
                    </label>
                    <textarea
                      rows={4}
                      value={formRoleDesc}
                      onChange={(e) => setFormRoleDesc(e.target.value)}
                      placeholder="Describe the pages, reports, and warehouse/DP operations this role manages..."
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-xs font-semibold text-slate-800 outline-none resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-black uppercase text-emerald-700">
                          Accessible Pages
                        </span>
                        <p className="text-xl font-black text-emerald-800 tabular-nums">
                          {editingIsCore ? 'All Active Pages' : `${effectiveAllowedPagesCount} Page(s)`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setModalTab('permissions')}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-black cursor-pointer"
                      >
                        Configure →
                      </button>
                    </div>

                    {modalMode === 'edit' && editingRole && (
                      <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-black uppercase text-indigo-700">
                            Assigned Users
                          </span>
                          <p className="text-xl font-black text-indigo-900 tabular-nums">
                            {editingRole.user_count} User{editingRole.user_count === 1 ? '' : 's'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setModalTab('users')}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-black cursor-pointer"
                        >
                          View List →
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: INLINE ROUTE PERMISSIONS MATRIX */}
              {modalTab === 'permissions' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search
                        size={13}
                        className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      />
                      <input
                        type="text"
                        value={permSearch}
                        onChange={(e) => setPermSearch(e.target.value)}
                        placeholder="Filter folders or sub-pages..."
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    {!editingIsCore && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFormAllowedMenuIds(new Set(parentMenus.map((p) => p.id)))}
                          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black cursor-pointer"
                        >
                          Grant All
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormAllowedMenuIds(new Set())}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                    {filteredModalParents.map((parent) => {
                      const children = childrenByParent.get(parent.id) || [];
                      const childIds = children.map((c) => c.id);
                      const isParentAllowed = editingIsCore || formAllowedMenuIds.has(parent.id);
                      const allowedChildCount = isParentAllowed
                        ? children.length
                        : children.filter((c) => formAllowedMenuIds.has(c.id)).length;
                      const isPartial = !isParentAllowed && allowedChildCount > 0;
                      const isExpanded =
                        permSearch.trim().length > 0 || expandedFolders.has(parent.id);

                      return (
                        <div
                          key={parent.id}
                          className={`rounded-2xl border-2 overflow-hidden bg-white ${
                            isParentAllowed
                              ? 'border-emerald-400'
                              : isPartial
                              ? 'border-indigo-400'
                              : 'border-slate-200'
                          }`}
                        >
                          <div
                            className={`px-3 py-2.5 flex items-center justify-between gap-2 border-b ${
                              isParentAllowed
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : isPartial
                                ? 'bg-indigo-50/60 border-indigo-100'
                                : 'bg-slate-50 border-slate-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFolders((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(parent.id)) next.delete(parent.id);
                                  else next.add(parent.id);
                                  return next;
                                })
                              }
                              className="p-1 rounded-lg bg-white border border-slate-200 text-slate-600 cursor-pointer"
                            >
                              <ChevronDown
                                size={13}
                                className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                              />
                            </button>

                            <div
                              onClick={() => toggleParentPerm(parent.id, childIds)}
                              className={`flex-1 min-w-0 flex items-center gap-2 ${
                                editingIsCore ? 'cursor-default' : 'cursor-pointer'
                              }`}
                            >
                              <Folder
                                size={15}
                                className={
                                  isParentAllowed
                                    ? 'text-emerald-600 shrink-0'
                                    : isPartial
                                    ? 'text-indigo-600 shrink-0'
                                    : 'text-slate-400 shrink-0'
                                }
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-black text-slate-900 truncate">
                                  {parent.title}
                                </p>
                                <p className="text-[9.5px] font-bold text-slate-500">
                                  {isParentAllowed
                                    ? `Wildcard (${children.length}/${children.length})`
                                    : `${allowedChildCount}/${children.length} selected`}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={editingIsCore}
                              onClick={() => toggleParentPerm(parent.id, childIds)}
                              className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 ${
                                isParentAllowed
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : isPartial
                                  ? 'bg-indigo-100 border-indigo-500 text-indigo-700'
                                  : 'bg-white border-slate-300'
                              } ${editingIsCore ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              {(isParentAllowed || isPartial) && <Check size={12} strokeWidth={3} />}
                            </button>
                          </div>

                          {isExpanded && children.length > 0 && (
                            <div className="divide-y divide-slate-100 p-1.5">
                              {children.map((child) => {
                                const checked = isParentAllowed || formAllowedMenuIds.has(child.id);
                                return (
                                  <button
                                    key={child.id}
                                    type="button"
                                    disabled={editingIsCore}
                                    onClick={() => toggleChildPerm(child.id, parent.id, childIds)}
                                    className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition ${
                                      editingIsCore
                                        ? 'opacity-75 cursor-not-allowed'
                                        : 'hover:bg-slate-50 cursor-pointer'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FileText
                                        size={13}
                                        className={
                                          checked ? 'text-indigo-600 shrink-0' : 'text-slate-400 shrink-0'
                                        }
                                      />
                                      <div className="min-w-0">
                                        <p
                                          className={`text-[11.5px] font-extrabold truncate ${
                                            checked ? 'text-slate-900' : 'text-slate-500'
                                          }`}
                                        >
                                          {child.title}
                                        </p>
                                        <p className="text-[9.5px] font-mono text-slate-400 truncate">
                                          {child.path}
                                        </p>
                                      </div>
                                    </div>

                                    <span
                                      className={`relative inline-flex h-4 w-8 items-center rounded-full transition-colors shrink-0 ${
                                        checked ? 'bg-emerald-500' : 'bg-slate-300'
                                      }`}
                                    >
                                      <span
                                        className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                          checked ? 'translate-x-4' : 'translate-x-0.5'
                                        }`}
                                      />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: ASSIGNED USERS LIST */}
              {modalTab === 'users' && editingRole && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-600">
                      Users currently assigned to{' '}
                      <strong className="text-slate-950">{editingRole.role_name}</strong>:
                    </p>
                    <Link
                      href={`/admin/user-page-management/users?roleId=${encodeURIComponent(
                        editingRole.id
                      )}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-black"
                    >
                      <span>Open in User Management →</span>
                    </Link>
                  </div>

                  {(editingRole.assigned_users || []).length === 0 ? (
                    <div className="p-10 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-xs font-bold text-slate-500">
                      No users are currently assigned to this role.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                      {(editingRole.assigned_users || []).map((u) => (
                        <div
                          key={u.id}
                          className="p-3 bg-white flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 truncate">{u.full_name}</p>
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {u.email}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {u.is_role_mismatched && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                                Legacy: {u.legacy_role || 'Empty'} (Will Sync on Save)
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                u.status === 'Active'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {u.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </form>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-bold text-slate-500">
                {editingIsCore
                  ? 'Core Admin access stays full wildcard.'
                  : `${effectiveAllowedPagesCount} sub-page(s) allowed for this role.`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSavingModal}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="role-studio-form"
                  disabled={isSavingModal}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isSavingModal ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Save size={14} />
                  )}
                  <span>
                    {isSavingModal
                      ? 'Saving...'
                      : modalMode === 'create'
                      ? 'Create Role & Permissions'
                      : 'Save Changes & Sync'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Common Master Password Delete Modal */}
      {roleToDelete && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setRoleToDelete(null)}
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
                <h3 className="text-base font-black mt-0.5">Delete Role Permanently</h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setRoleToDelete(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950">
                Delete role <strong>{roleToDelete.role_name}</strong>?
                {roleToDelete.user_count > 0 && (
                  <p className="mt-1.5 text-[11px] font-bold text-rose-700">
                    Blocked: {roleToDelete.user_count} user(s) still have this role. Reassign them
                    in User Management before deleting.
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
                  onClick={() => setRoleToDelete(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeleting || !masterPwd.trim() || roleToDelete.user_count > 0}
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