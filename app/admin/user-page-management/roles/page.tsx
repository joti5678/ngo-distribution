'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';

interface RoleRecord {
  id: string;
  role_name: string;
  description: string | null;
  created_at: string;
  user_count: number;
  permission_count: number;
}

export default function RoleManagementPage() {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Create / Edit Form States
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Common Master Password Delete Modal
  const [roleToDelete, setRoleToDelete] = useState<RoleRecord | null>(null);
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

  const fetchRoles = useCallback(async () => {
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
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load roles.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  const resetForm = () => {
    setIsEditing(false);
    setEditId('');
    setRoleName('');
    setRoleDesc('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;

    setIsSubmitting(true);
    try {
      if (isEditing && editId) {
        const res = await callApi('update_role', {
          id: editId,
          role_name: roleName.trim(),
          description: roleDesc.trim(),
        });
        setRoles((prev) =>
          prev.map((r) =>
            r.id === editId
              ? { ...r, role_name: roleName.trim(), description: roleDesc.trim() || null }
              : r
          )
        );
        showNotice('ok', res.message || 'Role updated successfully!');
        resetForm();
      } else {
        const res = await callApi('create_role', {
          role_name: roleName.trim(),
          description: roleDesc.trim(),
        });
        if (res.role) setRoles((prev) => [...prev, res.role]);
        showNotice('ok', res.message || 'New role created successfully!');
        resetForm();
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save role.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (role: RoleRecord) => {
    setIsEditing(true);
    setEditId(role.id);
    setRoleName(role.role_name);
    setRoleDesc(role.description || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      if (isEditing && editId === roleToDelete.id) resetForm();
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
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.role_name.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
    );
  }, [roles, searchQuery]);

  const totalAssignedUsers = useMemo(
    () => roles.reduce((sum, r) => sum + (Number(r.user_count) || 0), 0),
    [roles]
  );

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/user-page-management"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Back to Hub"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="w-9 h-9 rounded-xl bg-blue-500/25 border border-blue-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Role Management
              </h1>
              <p className="text-[11px] font-semibold text-blue-200/85 truncate">
                Define system roles &amp; inspect assigned user counts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/admin/user-page-management/access"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-xs transition"
            >
              <KeyRound size={14} />
              <span>Access Matrix</span>
            </Link>
            <button
              type="button"
              onClick={fetchRoles}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition"
              title="Refresh"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1520px] mx-auto p-3.5 sm:p-5 space-y-5">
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
              Only Super Admin / Admin accounts can create or modify system roles.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Create / Edit Role Form */}
            <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 xl:sticky xl:top-20">
              <h2 className="text-base font-black text-slate-900 mb-4 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                  {isEditing ? <Edit3 size={16} /> : <Plus size={17} />}
                </span>
                {isEditing ? 'Edit System Role' : 'Create New Role'}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1.5">
                    Role Name *
                  </label>
                  <input
                    type="text"
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    required
                    placeholder="e.g. Field Officer / Warehouse Manager"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1.5">
                    Description / Responsibility
                  </label>
                  <textarea
                    value={roleDesc}
                    onChange={(e) => setRoleDesc(e.target.value)}
                    rows={4}
                    placeholder="Briefly describe what pages and operations this role handles..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 focus:bg-white resize-none"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-black text-sm shadow-md transition disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting
                      ? 'Saving...'
                      : isEditing
                      ? 'Save Role Changes'
                      : 'Create Role'}
                  </button>
                  {isEditing && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* RIGHT: Roles Directory */}
            <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                    System Roles ({filteredRoles.length})
                  </h3>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {totalAssignedUsers} Assigned Users
                  </span>
                </div>

                <div className="relative sm:w-60">
                  <Search
                    size={14}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search roles..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="p-4 space-y-3">
                {isLoading ? (
                  <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 size={18} className="animate-spin text-indigo-600" />
                    <span>Loading roles...</span>
                  </div>
                ) : filteredRoles.length === 0 ? (
                  <div className="p-12 text-center text-sm font-bold text-slate-400">
                    No roles found.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {filteredRoles.map((role) => {
                      const isCore = role.role_name.trim().toUpperCase() === 'SUPER ADMIN';
                      return (
                        <div
                          key={role.id}
                          className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-3.5 ${
                            isCore
                              ? 'bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/60 border-indigo-200'
                              : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="font-black text-slate-900 text-base leading-tight">
                                  {role.role_name}
                                </h4>
                                {isCore && (
                                  <span className="bg-rose-100 text-rose-700 border border-rose-200 text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full">
                                    Core Protected
                                  </span>
                                )}
                              </div>
                            </div>

                            <p className="text-xs font-medium text-slate-500 leading-relaxed min-h-[34px]">
                              {role.description || 'No description provided.'}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                              <span className="inline-flex items-center gap-1 font-extrabold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                                <Users size={11} />
                                {role.user_count} User{role.user_count === 1 ? '' : 's'}
                              </span>
                              <span className="inline-flex items-center gap-1 font-extrabold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <KeyRound size={11} />
                                {isCore
                                  ? 'Full Wildcard Access'
                                  : `${role.permission_count} Route Rules`}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
                            <Link
                              href="/admin/user-page-management/access"
                              className="text-[11px] font-extrabold text-indigo-700 hover:underline"
                            >
                              Configure Access →
                            </Link>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEdit(role)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 text-[11px] font-extrabold transition cursor-pointer"
                              >
                                <Edit3 size={12} />
                                <span>Edit</span>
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
          </div>
        )}
      </div>

      {/* Common Master Password Delete Modal */}
      {roleToDelete && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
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
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950">
                Delete role <strong>{roleToDelete.role_name}</strong>?
                {roleToDelete.user_count > 0 && (
                  <p className="mt-1 text-[11px] font-bold text-rose-700">
                    Warning: {roleToDelete.user_count} user(s) currently have this role assigned.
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