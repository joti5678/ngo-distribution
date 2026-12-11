'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Minus,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Warehouse,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { exportStyledExcelWorkbook } from '@/lib/styledExcel';
import { getUserCardAccent, resolveUserBadge } from '@/lib/userBadges';
import { UserBadge, UserBadgePickerModal } from '@/app/components/UserBadge';
import {
  GlobalAuditLogModal,
  SessionLogItem,
  UserLogsCacheEntry,
  UserSessionsLogsPanel,
  formatGmt6DateTime,
  formatRelativeTime,
} from './components/UserSessionsLogsPanel';

const STATUS_OPTIONS = ['Active', 'Pending', 'Hold', 'Inactive'] as const;

interface RoleItem {
  id: string;
  role_name: string;
  description?: string | null;
}

interface FacilityItem {
  id: string;
  name: string;
  code: string | null;
}

interface UserRecord {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  designation: string;
  role_id: string;
  badge_key?: string | null;
  legacy_role?: string | null;
  is_role_mismatched?: boolean;
  status: string;
  created_at: string;
  user_roles: { id?: string; role_name: string } | null;
  assigned_wh_ids: string[];
  assigned_dp_ids: string[];
  active_device_count?: number;
  total_login_count?: number;
  last_login_at?: string | null;
  last_active_at?: string | null;
  last_login_ip?: string | null;
  last_device_label?: string | null;
}

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getGmt6NowDisplay(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh24 = nowGmt6.getUTCHours();
  const min = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm} (GMT+6)`;
}

function formatGmt6Date(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function toExcelGmt6Date(iso?: string | null): Date | string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '-';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), 0, 0, 0)
  );
}

function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const nums = '23456789';
  const syms = '@#$%&*!';
  const all = upper + lower + nums + syms;
  const chars = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    nums[Math.floor(Math.random() * nums.length)],
    syms[Math.floor(Math.random() * syms.length)],
  ];
  while (chars.length < length) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

export default function UserManagementPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [dps, setDps] = useState<FacilityItem[]>([]);
  const [whs, setWhs] = useState<FacilityItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [staleRoleCount, setStaleRoleCount] = useState<number>(0);
  const [isSyncingRoles, setIsSyncingRoles] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [onlineOnly, setOnlineOnly] = useState(false);

  // Sporty Badge Studio Picker Modal
  const [badgePickerUser, setBadgePickerUser] = useState<UserRecord | null>(null);
  const [savingBadge, setSavingBadge] = useState(false);

  // Folding Device Sessions & Audit Logs Cache
  const [expandedUserIds, setExpandedUserIds] = useState<Record<string, boolean>>({});
  const [userLogsCache, setUserLogsCache] = useState<Record<string, UserLogsCacheEntry>>({});
  const [globalLogsModalOpen, setGlobalLogsModalOpen] = useState(false);

  // Create User Popup Modal States
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDesignation, setCreateDesignation] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [createRole, setCreateRole] = useState('');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Edit User Modal States (Common Master Password Verified)
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editStatus, setEditStatus] = useState('Active');
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [editNewPassword, setEditNewPassword] = useState('');
  const [showEditPwd, setShowEditPwd] = useState(false);
  const [editMasterPwd, setEditMasterPwd] = useState('');
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Master Password Modal for Status Change, Force Logout (All / Single Device) & Delete
  const [secureAction, setSecureAction] = useState<{
    type: 'DELETE' | 'STATUS' | 'FORCE_LOGOUT' | 'FORCE_LOGOUT_DEVICE';
    user: UserRecord;
    nextStatus?: string;
    targetSession?: SessionLogItem;
  } | null>(null);
  const [secureMasterPwd, setSecureMasterPwd] = useState('');
  const [deleteDoubleConfirm, setDeleteDoubleConfirm] = useState(false);
  const [secureError, setSecureError] = useState('');
  const [isExecutingSecure, setIsExecutingSecure] = useState(false);

  // Facility Access Modal States (DP & WH)
  const [facilityUser, setFacilityUser] = useState<UserRecord | null>(null);
  const [selectedDPs, setSelectedDPs] = useState<string[]>([]);
  const [selectedWHs, setSelectedWHs] = useState<string[]>([]);
  const [dpSearch, setDpSearch] = useState('');
  const [whSearch, setWhSearch] = useState('');
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  // Bulk Upload & Export States
  const [isBulkPreviewOpen, setIsBulkPreviewOpen] = useState(false);
  const [bulkUsers, setBulkUsers] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Toast Notice
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  }, []);

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/admin/users', {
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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qRoleId = params.get('roleId');
    if (qRoleId) setFilterRole(qRoleId);
  }, []);

  const fetchInitialData = useCallback(async () => {
    setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/users', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load user registry.');

      setCurrentUserId(data.current_user_id || '');
      setStaleRoleCount(Number(data.stale_role_count || 0));
      setUsers(data.users || []);
      const loadedRoles: RoleItem[] = data.roles || [];
      setRoles(loadedRoles);
      setCreateRole((prev) => prev || (loadedRoles[0]?.id ?? ''));
      setDps(data.distribution_points || []);
      setWhs(data.warehouses || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load users.');
    } finally {
      setIsLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // Lazy Load Per-User Device Sessions & Audit Logs
  const loadUserLogs = useCallback(
    async (userId: string, force = false) => {
      if (
        !force &&
        userLogsCache[userId] &&
        !userLogsCache[userId].loading &&
        !userLogsCache[userId].error
      ) {
        return;
      }

      setUserLogsCache((prev) => ({
        ...prev,
        [userId]: {
          loading: true,
          active_sessions: prev[userId]?.active_sessions || [],
          sessions: prev[userId]?.sessions || [],
          audit_logs: prev[userId]?.audit_logs || [],
        },
      }));

      try {
        const res = await fetch(
          `/api/admin/users?mode=user_logs&userId=${encodeURIComponent(userId)}`,
          { cache: 'no-store' }
        );
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load user session logs.');

        const activeList: SessionLogItem[] = data.active_sessions || [];
        const allSessions: SessionLogItem[] = data.sessions || [];
        const auditList = data.audit_logs || [];

        setUserLogsCache((prev) => ({
          ...prev,
          [userId]: {
            loading: false,
            active_sessions: activeList,
            sessions: allSessions,
            audit_logs: auditList,
          },
        }));

        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId
              ? {
                  ...u,
                  active_device_count: activeList.length,
                  total_login_count: allSessions.length,
                  last_login_at: allSessions[0]?.created_at || u.last_login_at,
                }
              : u
          )
        );
      } catch (err: any) {
        setUserLogsCache((prev) => ({
          ...prev,
          [userId]: {
            loading: false,
            error: err?.message || 'Unable to load session logs.',
            active_sessions: [],
            sessions: [],
            audit_logs: [],
          },
        }));
      }
    },
    [userLogsCache]
  );

  const handleToggleUserLogs = (userId: string) => {
    const nextOpen = !expandedUserIds[userId];
    setExpandedUserIds((prev) => ({ ...prev, [userId]: nextOpen }));
    if (nextOpen) loadUserLogs(userId, false);
  };

  // Save Sporty Badge from Badge Studio Modal
  const handleSaveUserBadge = async (badgeKey: string | null) => {
    if (!badgePickerUser) return;
    setSavingBadge(true);
    try {
      const targetId = badgePickerUser.id;
      const res = await callApi('update_badge', { id: targetId, badge_key: badgeKey });
      setUsers((prev) =>
        prev.map((u) => (u.id === targetId ? { ...u, badge_key: res.badge_key ?? null } : u))
      );
      setBadgePickerUser(null);
      showNotice('ok', res.message || 'User badge updated!');
      if (expandedUserIds[targetId]) {
        await loadUserLogs(targetId, true);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update badge.');
    } finally {
      setSavingBadge(false);
    }
  };

  const dpById = useMemo(() => {
    const map = new Map<string, FacilityItem>();
    dps.forEach((d) => map.set(String(d.id), d));
    return map;
  }, [dps]);

  const whById = useMemo(() => {
    const map = new Map<string, FacilityItem>();
    whs.forEach((w) => map.set(String(w.id), w));
    return map;
  }, [whs]);

  const handleSyncProfileRoles = async () => {
    setIsSyncingRoles(true);
    try {
      const res = await callApi('sync_profile_roles');
      showNotice('ok', res.message || 'All user profiles synced!');
      await fetchInitialData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Role sync failed.');
    } finally {
      setIsSyncingRoles(false);
    }
  };

  const openCreateModal = () => {
    setCreateName('');
    setCreateDesignation('');
    setCreatePhone('');
    setCreateEmail('');
    setCreatePassword('');
    setShowCreatePwd(false);
    setCreateRole(filterRole !== 'ALL' ? filterRole : roles[0]?.id || '');
    setCreateError('');
    setCreateModalOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (!createName.trim() || !createEmail.trim() || !createRole) {
      setCreateError('Full Name, Email Address, and Role are required.');
      return;
    }
    if (createPassword.length < 8) {
      setCreateError('Password must be at least 8 characters long.');
      return;
    }

    setIsCreating(true);
    try {
      const res = await callApi('create_user', {
        full_name: createName.trim(),
        designation: createDesignation.trim(),
        phone: createPhone.trim(),
        email: createEmail.trim().toLowerCase(),
        role_id: createRole,
        status: 'Active',
        password: createPassword,
      });

      showNotice('ok', res.message || 'New secured user created successfully!');
      setCreateModalOpen(false);
      await fetchInitialData();
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create user.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (user: UserRecord) => {
    setEditUser(user);
    setEditName(user.full_name || '');
    setEditDesignation(user.designation || '');
    setEditPhone(user.phone || '');
    setEditRole(user.role_id || roles[0]?.id || '');
    setEditStatus(user.status || 'Active');
    setIsResetPassword(false);
    setEditNewPassword('');
    setShowEditPwd(false);
    setEditMasterPwd('');
    setEditError('');
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setEditError('');

    if (!editName.trim() || !editRole) {
      setEditError('Full Name and Role are required.');
      return;
    }
    if (isResetPassword && editNewPassword.length < 8) {
      setEditError('New password must be at least 8 characters long.');
      return;
    }
    if (!editMasterPwd.trim()) {
      setEditError('Common Master Password is required to save changes.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await callApi(
        'update_user',
        {
          id: editUser.id,
          full_name: editName.trim(),
          designation: editDesignation.trim(),
          phone: editPhone.trim(),
          role_id: editRole,
          status: editStatus,
          reset_password: isResetPassword,
          password: isResetPassword ? editNewPassword : '',
        },
        editMasterPwd
      );

      const editedId = editUser.id;
      showNotice('ok', res.message || 'User updated successfully!');
      setEditUser(null);
      await fetchInitialData();
      if (expandedUserIds[editedId]) await loadUserLogs(editedId, true);
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update user.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const openSecureAction = (
    type: 'DELETE' | 'STATUS' | 'FORCE_LOGOUT' | 'FORCE_LOGOUT_DEVICE',
    user: UserRecord,
    nextStatus?: string,
    targetSession?: SessionLogItem
  ) => {
    setSecureAction({ type, user, nextStatus, targetSession });
    setSecureMasterPwd('');
    setDeleteDoubleConfirm(false);
    setSecureError('');
  };

  const handleConfirmSecureAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secureAction) return;
    setSecureError('');

    if (!secureMasterPwd.trim()) {
      setSecureError('Please enter the Common Master Password.');
      return;
    }
    if (secureAction.type === 'DELETE' && !deleteDoubleConfirm) {
      setSecureError('Please tick the confirmation checkbox first.');
      return;
    }

    setIsExecutingSecure(true);
    try {
      const targetUid = secureAction.user.id;
      if (secureAction.type === 'DELETE') {
        const res = await callApi('delete_user', { id: targetUid }, secureMasterPwd);
        setUsers((prev) => prev.filter((u) => u.id !== targetUid));
        setExpandedUserIds((prev) => {
          const next = { ...prev };
          delete next[targetUid];
          return next;
        });
        showNotice('ok', res.message || 'User deleted permanently.');
      } else if (secureAction.type === 'FORCE_LOGOUT_DEVICE' && secureAction.targetSession) {
        const res = await callApi(
          'force_logout_device',
          { session_id: secureAction.targetSession.id, user_id: targetUid },
          secureMasterPwd
        );
        showNotice('ok', res.message || 'Device force logged out.');
        await loadUserLogs(targetUid, true);
      } else if (secureAction.type === 'FORCE_LOGOUT') {
        const res = await callApi('force_logout', { id: targetUid }, secureMasterPwd);
        setUsers((prev) =>
          prev.map((u) => (u.id === targetUid ? { ...u, active_device_count: 0 } : u))
        );
        showNotice('ok', res.message || 'All active user sessions revoked.');
        if (expandedUserIds[targetUid] || userLogsCache[targetUid]) {
          await loadUserLogs(targetUid, true);
        }
      } else {
        const res = await callApi(
          'update_status',
          { id: targetUid, status: secureAction.nextStatus },
          secureMasterPwd
        );
        setUsers((prev) =>
          prev.map((u) =>
            u.id === targetUid
              ? {
                  ...u,
                  status: secureAction.nextStatus || u.status,
                  active_device_count:
                    secureAction.nextStatus !== 'Active' ? 0 : u.active_device_count,
                }
              : u
          )
        );
        showNotice('ok', res.message || `User status updated to ${secureAction.nextStatus}.`);
        if (expandedUserIds[targetUid]) await loadUserLogs(targetUid, true);
      }
      setSecureAction(null);
    } catch (err: any) {
      setSecureError(err?.message || 'Verification failed.');
    } finally {
      setIsExecutingSecure(false);
    }
  };

  const openFacilityModal = (user: UserRecord) => {
    setFacilityUser(user);
    setSelectedDPs(user.assigned_dp_ids || []);
    setSelectedWHs(user.assigned_wh_ids || []);
    setDpSearch('');
    setWhSearch('');
  };

  const toggleDP = (id: string) => {
    setSelectedDPs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleWH = (id: string) => {
    setSelectedWHs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveFacilities = async () => {
    if (!facilityUser) return;
    setIsSavingAccess(true);
    try {
      const res = await callApi('save_facilities', {
        user_id: facilityUser.id,
        dp_ids: selectedDPs,
        wh_ids: selectedWHs,
      });

      const targetUid = facilityUser.id;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === targetUid
            ? {
                ...u,
                assigned_dp_ids: res.assigned_dp_ids || selectedDPs,
                assigned_wh_ids: res.assigned_wh_ids || selectedWHs,
              }
            : u
        )
      );
      showNotice('ok', res.message || 'Facility access saved securely!');
      setFacilityUser(null);
      if (expandedUserIds[targetUid]) await loadUserLogs(targetUid, true);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save facility access.');
    } finally {
      setIsSavingAccess(false);
    }
  };

  const handleDownloadTemplate = async () => {
    await exportStyledExcelWorkbook('Bulk_User_Upload_Template.xlsx', [
      {
        sheetName: 'Users_Template',
        title: 'System Users Bulk Upload Template',
        subtitle:
          'Fill all required columns. Initial Password must be at least 8 characters and Role Name must match an existing system role.',
        columns: [
          { key: 'Email Address', header: 'Email Address', width: 28, align: 'left' },
          { key: 'Full Name', header: 'Full Name', width: 24, align: 'left' },
          { key: 'Designation', header: 'Designation', width: 22, align: 'left' },
          { key: 'Phone Number', header: 'Phone Number', width: 16, align: 'center' },
          { key: 'Role Name', header: 'Role Name', width: 20, align: 'center' },
          { key: 'Initial Password', header: 'Initial Password', width: 20, align: 'center' },
        ],
        rows: [
          {
            'Email Address': 'officer1@example.com',
            'Full Name': 'Field Officer One',
            Designation: 'DP Focal',
            'Phone Number': '01700000000',
            'Role Name': roles[0]?.role_name || 'Distribution Officer',
            'Initial Password': 'Password@123',
          },
        ],
      },
    ]);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buf = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];

        const headerIdx = matrix.findIndex(
          (row) =>
            Array.isArray(row) &&
            row.some((c) => String(c || '').trim().toLowerCase() === 'email address')
        );
        const data: any[] =
          headerIdx > 0
            ? XLSX.utils.sheet_to_json(sheet, { range: headerIdx })
            : XLSX.utils.sheet_to_json(sheet);

        if (data.length === 0) {
          showNotice('err', 'Excel file is empty.');
          return;
        }

        const parsedUsers = data
          .map((row: any, idx: number) => {
            const email = String(row['Email Address'] || '').trim().toLowerCase();
            const fullName = String(row['Full Name'] || '').trim();
            const pass = String(row['Initial Password'] || '');
            const roleName = String(row['Role Name'] || '').trim();

            if (!email || !fullName) return null;

            const existingUser = users.find((u) => u.email.toLowerCase() === email);
            const roleObj = roles.find(
              (r) => r.role_name.toLowerCase() === roleName.toLowerCase()
            );

            let errorMsg: string | null = null;
            if (!existingUser && pass.length < 8) errorMsg = 'Min 8 chars pass required';
            if (!roleObj) errorMsg = 'Role not found in DB';

            return {
              _ui_id: idx,
              email,
              full_name: fullName,
              designation: row['Designation'] ? String(row['Designation']).trim() : '',
              phone: row['Phone Number'] ? String(row['Phone Number']).trim() : '',
              role_id: roleObj ? roleObj.id : null,
              role_name: roleObj ? roleObj.role_name : `Invalid (${roleName || 'Empty'})`,
              password: pass,
              is_existing: Boolean(existingUser),
              action: existingUser ? 'Skip' : errorMsg ? 'Skip' : 'Insert',
              has_error: errorMsg,
            };
          })
          .filter(Boolean);

        setBulkUsers(parsedUsers);
        setIsBulkPreviewOpen(true);
      } catch {
        showNotice('err', 'Failed to process Excel file.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmBulkUpload = async () => {
    const actionable = bulkUsers.filter((u) => u.action !== 'Skip' && !u.has_error);
    if (actionable.length === 0) return;

    setIsUploading(true);
    try {
      const res = await callApi('bulk_upload', { rows: actionable });
      setIsBulkPreviewOpen(false);
      showNotice('ok', res.message || 'Bulk upload completed!');
      await fetchInitialData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Bulk upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (onlineOnly && (u.active_device_count || 0) <= 0) return false;
      const matchRole = filterRole === 'ALL' || u.role_id === filterRole;
      const matchStatus =
        filterStatus === 'ALL'
          ? true
          : filterStatus === 'RESTRICTED'
          ? u.status === 'Hold' || u.status === 'Inactive'
          : u.status === filterStatus;

      const dpNames = (u.assigned_dp_ids || [])
        .map((id) => dpById.get(id)?.name || '')
        .join(' ')
        .toLowerCase();
      const whNames = (u.assigned_wh_ids || [])
        .map((id) => whById.get(id)?.name || '')
        .join(' ')
        .toLowerCase();
      const badgeLabel = resolveUserBadge(u.badge_key, u.user_roles?.role_name).label.toLowerCase();

      const matchSearch =
        !q ||
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.user_roles?.role_name || '').toLowerCase().includes(q) ||
        badgeLabel.includes(q) ||
        (u.phone || '').includes(q) ||
        (u.last_login_ip || '').toLowerCase().includes(q) ||
        (u.last_device_label || '').toLowerCase().includes(q) ||
        dpNames.includes(q) ||
        whNames.includes(q);
      return matchRole && matchStatus && matchSearch;
    });
  }, [users, onlineOnly, filterRole, filterStatus, searchTerm, dpById, whById]);

  const stats = useMemo(() => {
    const active = users.filter((u) => u.status === 'Active').length;
    const pending = users.filter((u) => u.status === 'Pending').length;
    const restricted = users.filter((u) => u.status === 'Hold' || u.status === 'Inactive').length;
    const onlineDevices = users.reduce((sum, u) => sum + (Number(u.active_device_count) || 0), 0);
    const onlineUsers = users.filter((u) => (u.active_device_count || 0) > 0).length;
    return { total: users.length, active, pending, restricted, onlineDevices, onlineUsers };
  }, [users]);

  const filteredModalDps = useMemo(() => {
    const q = dpSearch.trim().toLowerCase();
    if (!q) return dps;
    return dps.filter(
      (d) => d.name.toLowerCase().includes(q) || (d.code || '').toLowerCase().includes(q)
    );
  }, [dps, dpSearch]);

  const filteredModalWhs = useMemo(() => {
    const q = whSearch.trim().toLowerCase();
    if (!q) return whs;
    return whs.filter(
      (w) => w.name.toLowerCase().includes(q) || (w.code || '').toLowerCase().includes(q)
    );
  }, [whs, whSearch]);

  const handleExportExcel = async () => {
    if (filteredUsers.length === 0) return;
    setExportingExcel(true);
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'NGO Distribution System';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('System Users', {
        views: [{ state: 'frozen', ySplit: 3 }],
        pageSetup: {
          paperSize: 9,
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });

      const thinBorder: any = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
      const strongBorder: any = {
        top: { style: 'medium', color: { argb: 'FF0F172A' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      };

      sheet.columns = [
        { key: 'sl', width: 6 },
        { key: 'full_name', width: 24 },
        { key: 'badge', width: 20 },
        { key: 'email', width: 26 },
        { key: 'phone', width: 14 },
        { key: 'role', width: 19 },
        { key: 'dp_list', width: 24 },
        { key: 'wh_list', width: 24 },
        { key: 'active_dev', width: 13 },
        { key: 'last_login', width: 21 },
        { key: 'status', width: 11 },
        { key: 'joined', width: 14 },
      ];

      const r1 = sheet.addRow(['SYSTEM USERS, BADGES, ACTIVE DEVICES & FACILITY ACCESS REGISTRY']);
      sheet.mergeCells('A1:L1');
      r1.height = 26;
      sheet.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      sheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const r2 = sheet.addRow([
        `Total Listed: ${filteredUsers.length}  |  Online Devices: ${stats.onlineDevices}  |  Generated: ${getGmt6NowDisplay()}`,
      ]);
      sheet.mergeCells('A2:L2');
      r2.height = 19;
      sheet.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FFE2E8F0' } };
      sheet.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      sheet.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const head = sheet.addRow([
        'SL',
        'Full Name',
        'Badge',
        'Email',
        'Phone',
        'Role',
        'Assigned DPs',
        'Assigned Warehouses',
        'Active Devices',
        'Last Login (GMT+6)',
        'Status',
        'Joined Date',
      ]);
      head.height = 28;
      head.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = strongBorder;
      });

      filteredUsers.forEach((u, idx) => {
        const dpText =
          (u.assigned_dp_ids || [])
            .map((id) => dpById.get(id)?.name)
            .filter(Boolean)
            .join(', ') || '-';
        const whText =
          (u.assigned_wh_ids || [])
            .map((id) => whById.get(id)?.name)
            .filter(Boolean)
            .join(', ') || '-';
        const badgeObj = resolveUserBadge(u.badge_key, u.user_roles?.role_name);

        const row = sheet.addRow([
          idx + 1,
          u.full_name || 'N/A',
          badgeObj.label,
          u.email,
          u.phone || '-',
          u.user_roles?.role_name || 'Unassigned',
          dpText,
          whText,
          Number(u.active_device_count || 0),
          u.last_login_at ? formatGmt6DateTime(u.last_login_at) : 'Never',
          u.status || 'Active',
          toExcelGmt6Date(u.created_at),
        ]);
        row.height = 22;
        const isEven = idx % 2 === 0;
        row.eachCell((cell, cn) => {
          cell.border = thinBorder;
          let bg = isEven ? 'FFFFFFFF' : 'FFF8FAFC';
          let color = 'FF0F172A';
          if (cn === 9 && (u.active_device_count || 0) > 0) {
            bg = 'FFECFDF5';
            color = 'FF047857';
          } else if (cn === 11) {
            if (u.status === 'Active') {
              bg = 'FFECFDF5';
              color = 'FF047857';
            } else if (u.status === 'Pending') {
              bg = 'FFF0F9FF';
              color = 'FF0369A1';
            } else {
              bg = 'FFFFF1F2';
              color = 'FFBE123C';
            }
          }
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
          cell.font = {
            name: cn === 4 ? 'Consolas' : 'Calibri',
            size: 10,
            bold: cn === 2 || cn === 3 || cn === 6 || cn === 9 || cn === 11,
            color: { argb: color },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal:
              cn === 1 || cn === 3 || cn === 5 || cn === 6 || cn === 9 || cn === 10 || cn === 11 || cn === 12
                ? 'center'
                : 'left',
            wrapText: true,
          };
          if (cn === 9) cell.numFmt = '#,##0';
          if (cn === 12 && cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy';
        });
      });

      sheet.autoFilter = {
        from: { row: 3, column: 1 },
        to: { row: 3 + filteredUsers.length, column: 12 },
      };

      const buffer = await workbook.xlsx.writeBuffer();
      saveAs(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        `System_Users_${getTodayGmt6()}.xlsx`
      );
      showNotice('ok', 'Users registry Excel exported with native Excel dates!');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredUsers.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('System Users, Badges, Devices & Access Registry', 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Generated: ${getGmt6NowDisplay()} | Total: ${filteredUsers.length} | Active Devices: ${stats.onlineDevices}`,
      14,
      21
    );

    autoTable(doc, {
      head: [['SL', 'Full Name', 'Badge', 'Email', 'Role', 'DPs / WHs', 'Devices', 'Last Login (GMT+6)', 'Status']],
      body: filteredUsers.map((u, idx) => [
        idx + 1,
        u.full_name || 'N/A',
        resolveUserBadge(u.badge_key, u.user_roles?.role_name).label,
        u.email,
        u.user_roles?.role_name || 'Unassigned',
        `${u.assigned_dp_ids?.length || 0} DP / ${u.assigned_wh_ids?.length || 0} WH`,
        `${u.active_device_count || 0} active`,
        u.last_login_at ? formatGmt6DateTime(u.last_login_at) : 'Never',
        u.status || 'Active',
      ]),
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.4, cellPadding: 2.1, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    doc.save(`System_Users_${getTodayGmt6()}.pdf`);
  };

  const getStatusBadge = (status: string) => {
    if (status === 'Active')
      return (
        <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase">
          Active
        </span>
      );
    if (status === 'Pending')
      return (
        <span className="bg-sky-100 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase">
          Pending
        </span>
      );
    if (status === 'Hold')
      return (
        <span className="bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase">
          On Hold
        </span>
      );
    return (
      <span className="bg-rose-100 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase">
        Inactive
      </span>
    );
  };

  const hasActiveFilters =
    searchTerm.trim() !== '' || filterRole !== 'ALL' || filterStatus !== 'ALL' || onlineOnly;

  const copyToClipboard = (text: string) => {
    if (!text) return;
    navigator.clipboard
      ?.writeText(text)
      .then(() => showNotice('ok', 'Password copied to clipboard!'));
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/user-page-management"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Back to Access Control Hub"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="w-9 h-9 rounded-xl bg-violet-500/25 border border-violet-400/50 flex items-center justify-center text-violet-200 shrink-0">
              <Users size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                User Management &amp; Security Hub
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Sporty animated badges, logged-in devices, forensic .log archives &amp; facility
                access
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGlobalLogsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:brightness-110 text-white text-xs font-black shadow-sm transition active:scale-95 cursor-pointer"
              title="Inspect global security audit logs & download .log file"
            >
              <Terminal size={14} />
              <span>Security Logs (.log)</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:brightness-110 text-white text-xs font-black shadow-md transition active:scale-95 cursor-pointer"
            >
              <UserPlus size={15} />
              <span>New User</span>
            </button>

            <Link
              href="/admin/user-page-management/roles"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition"
            >
              <ShieldCheck size={14} />
              <span className="hidden sm:inline">Roles</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setUserLogsCache({});
                fetchInitialData();
              }}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition disabled:opacity-50 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1640px] mx-auto p-3.5 sm:p-5 space-y-5">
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
              Only Super Admin / Admin accounts can create, modify, or manage user accounts.
            </p>
          </div>
        ) : (
          <>
            {/* Stale Role Sync Banner */}
            {staleRoleCount > 0 && (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border-2 border-amber-300 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                    <AlertTriangle size={18} />
                  </span>
                  <div className="text-xs">
                    <p className="font-black text-amber-950">
                      {staleRoleCount} User Profile{staleRoleCount === 1 ? '' : 's'} have an
                      outdated legacy role name in DB
                    </p>
                    <p className="text-amber-900/85 font-semibold">
                      Syncing aligns{' '}
                      <code className="font-mono bg-white/80 px-1 rounded">profiles.role</code> with
                      each user&apos;s current assigned role everywhere.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSyncingRoles}
                  onClick={handleSyncProfileRoles}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-sm shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {isSyncingRoles ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  <span>{isSyncingRoles ? 'Syncing...' : 'Sync All Roles Now'}</span>
                </button>
              </div>
            )}

            {/* 5 Interactive Click-to-Filter KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <button
                type="button"
                onClick={() => {
                  setFilterStatus('ALL');
                  setOnlineOnly(false);
                }}
                className={`p-3.5 rounded-2xl border-2 text-left transition flex items-center justify-between cursor-pointer ${
                  filterStatus === 'ALL' && !onlineOnly
                    ? 'bg-white border-indigo-500 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-indigo-300'
                }`}
              >
                <div>
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Total Users
                  </span>
                  <p className="text-2xl font-black text-slate-900 tabular-nums mt-0.5">
                    {stats.total}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Users size={18} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOnlineOnly((v) => !v)}
                className={`p-3.5 rounded-2xl border-2 text-left transition flex items-center justify-between cursor-pointer ${
                  onlineOnly
                    ? 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white border-emerald-700 shadow-md'
                    : 'bg-emerald-50/60 border-emerald-200 hover:border-emerald-400'
                }`}
              >
                <div>
                  <span
                    className={`text-[10px] font-black uppercase ${
                      onlineOnly ? 'text-emerald-100' : 'text-emerald-700'
                    }`}
                  >
                    Online Devices {onlineOnly ? '• On' : ''}
                  </span>
                  <p
                    className={`text-2xl font-black tabular-nums mt-0.5 ${
                      onlineOnly ? 'text-white' : 'text-emerald-700'
                    }`}
                  >
                    {stats.onlineDevices}
                    <span
                      className={`text-[11px] font-bold ml-1 ${
                        onlineOnly ? 'text-emerald-100' : 'text-emerald-600/80'
                      }`}
                    >
                      ({stats.onlineUsers}u)
                    </span>
                  </p>
                </div>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    onlineOnly ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  <Wifi size={18} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus(filterStatus === 'Active' ? 'ALL' : 'Active')}
                className={`p-3.5 rounded-2xl border-2 text-left transition flex items-center justify-between cursor-pointer ${
                  filterStatus === 'Active'
                    ? 'bg-emerald-50/70 border-emerald-500 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-emerald-300'
                }`}
              >
                <div>
                  <span className="text-[10px] font-black uppercase text-emerald-600">
                    Active Accounts
                  </span>
                  <p className="text-2xl font-black text-emerald-700 tabular-nums mt-0.5">
                    {stats.active}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <UserCheck size={18} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus(filterStatus === 'Pending' ? 'ALL' : 'Pending')}
                className={`p-3.5 rounded-2xl border-2 text-left transition flex items-center justify-between cursor-pointer ${
                  filterStatus === 'Pending'
                    ? 'bg-sky-50/70 border-sky-500 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-sky-300'
                }`}
              >
                <div>
                  <span className="text-[10px] font-black uppercase text-sky-600">
                    Pending Approval
                  </span>
                  <p className="text-2xl font-black text-sky-700 tabular-nums mt-0.5">
                    {stats.pending}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <ShieldCheck size={18} />
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFilterStatus(filterStatus === 'RESTRICTED' ? 'ALL' : 'RESTRICTED')
                }
                className={`p-3.5 rounded-2xl border-2 text-left transition flex items-center justify-between cursor-pointer ${
                  filterStatus === 'RESTRICTED'
                    ? 'bg-rose-50/70 border-rose-500 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-rose-300'
                }`}
              >
                <div>
                  <span className="text-[10px] font-black uppercase text-rose-600">
                    Hold / Inactive
                  </span>
                  <p className="text-2xl font-black text-rose-700 tabular-nums mt-0.5">
                    {stats.restricted}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Lock size={18} />
                </div>
              </button>
            </div>

            {/* FULL-WIDTH USER DIRECTORY */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              {/* Toolbar */}
              <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={openCreateModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-2xs cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Add User</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadTemplate}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-extrabold shadow-2xs cursor-pointer"
                    >
                      <Download size={14} />
                      <span>Template</span>
                    </button>

                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-extrabold shadow-2xs cursor-pointer"
                    >
                      <Upload size={14} />
                      <span>Bulk Upload</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500 mr-1 hidden sm:inline">
                      Showing {filteredUsers.length} / {users.length}
                    </span>
                    <button
                      type="button"
                      disabled={filteredUsers.length === 0 || exportingExcel}
                      onClick={handleExportExcel}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold disabled:opacity-40 cursor-pointer"
                    >
                      <FileSpreadsheet size={13} />
                      <span>{exportingExcel ? '...' : 'Excel'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={filteredUsers.length === 0}
                      onClick={handleExportPDF}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold disabled:opacity-40 cursor-pointer"
                    >
                      <FileText size={13} />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>

                {/* Filters Row */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-5 relative">
                    <Search
                      size={15}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search name, email, role, badge, IP, device, DP or WH..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <select
                    value={filterRole}
                    onChange={(e) => setFilterRole(e.target.value)}
                    className="sm:col-span-3 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="ALL">All Roles ({roles.length})</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.role_name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="sm:col-span-3 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="ALL">All Status</option>
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                    <option value="RESTRICTED">Hold + Inactive</option>
                  </select>
                  <div className="sm:col-span-1 flex justify-end">
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setFilterRole('ALL');
                          setFilterStatus('ALL');
                          setOnlineOnly(false);
                        }}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black cursor-pointer"
                        title="Reset filters"
                      >
                        <RotateCcw size={12} />
                        <span className="sm:hidden">Reset</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Sporty User Cards List + Animated Prestige Borders + Folding Devices & Logs */}
              <div className="p-3 sm:p-4 space-y-3 bg-slate-100/55">
                {isLoading ? (
                  <div className="p-14 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2 bg-white rounded-2xl border border-slate-200">
                    <Loader2 size={18} className="animate-spin text-indigo-600" />
                    <span>Loading user directory, sporty badges &amp; live device sessions...</span>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="p-14 text-center text-sm font-bold text-slate-400 bg-white rounded-2xl border border-slate-200">
                    No users found matching your current filters.
                  </div>
                ) : (
                  filteredUsers.map((user) => {
                    const isSelf = user.id === currentUserId;
                    const isExpanded = Boolean(expandedUserIds[user.id]);
                    const activeDevCount = Number(user.active_device_count || 0);
                    const initial = (user.full_name || user.email || 'U').charAt(0).toUpperCase();
                    const dpLabels = (user.assigned_dp_ids || [])
                      .map((id) => dpById.get(id))
                      .filter(Boolean) as FacilityItem[];
                    const whLabels = (user.assigned_wh_ids || [])
                      .map((id) => whById.get(id))
                      .filter(Boolean) as FacilityItem[];

                    const resolvedBadge = resolveUserBadge(
                      user.badge_key,
                      user.user_roles?.role_name
                    );
                    const cardAccent = getUserCardAccent(resolvedBadge);
                    const isMythic = resolvedBadge.tier === 'MYTHIC';

                    return (
                      <div
                        key={user.id}
                        className={
                          cardAccent.isPrestige
                            ? cardAccent.frameClass
                            : 'rounded-2xl border border-slate-200 shadow-2xs'
                        }
                      >
                        <div
                          className={`overflow-hidden ${
                            cardAccent.isPrestige ? 'rounded-[14px]' : 'rounded-2xl'
                          } ${
                            isExpanded
                              ? 'bg-indigo-50/40'
                              : isMythic
                              ? 'bg-gradient-to-r from-slate-950/[0.03] via-white to-amber-50/40'
                              : 'bg-white'
                          }`}
                        >
                          <div className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
                            {/* Left User Identity + Animated Badge + Live Status + Facilities */}
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <div className="relative shrink-0">
                                <div className={cardAccent.avatarRingClass}>
                                  <div
                                    className={`w-10 h-10 rounded-[10px] font-black text-sm flex items-center justify-center ${
                                      isMythic
                                        ? 'bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-amber-300'
                                        : 'bg-gradient-to-br from-indigo-600 to-cyan-600 text-white'
                                    }`}
                                  >
                                    {initial}
                                  </div>
                                </div>
                                <span
                                  className={`w-3 h-3 rounded-full border-2 border-white absolute -bottom-0.5 -right-0.5 ${
                                    activeDevCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                                  }`}
                                  title={
                                    activeDevCount > 0
                                      ? `${activeDevCount} active device(s) online`
                                      : 'Offline'
                                  }
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-black text-slate-950 text-sm leading-tight">
                                    {user.full_name || 'N/A'}
                                  </p>

                                  {/* Clickable Sporty Animated Badge */}
                                  <UserBadge
                                    badgeKey={user.badge_key}
                                    roleName={user.user_roles?.role_name}
                                    size="sm"
                                    showTier={
                                      resolvedBadge.tier === 'MYTHIC' ||
                                      resolvedBadge.tier === 'LEGENDARY'
                                    }
                                    onClick={() => setBadgePickerUser(user)}
                                  />

                                  {isSelf && (
                                    <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                                      You
                                    </span>
                                  )}
                                  {getStatusBadge(user.status || 'Active')}

                                  <button
                                    type="button"
                                    onClick={() => handleToggleUserLogs(user.id)}
                                    className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border transition cursor-pointer ${
                                      activeDevCount > 0
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                        : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                                    }`}
                                    title="Click to inspect logged-in devices & login history"
                                  >
                                    <Monitor size={10} />
                                    <span>
                                      {activeDevCount > 0
                                        ? `${activeDevCount} Active Device${
                                            activeDevCount === 1 ? '' : 's'
                                          }`
                                        : 'Offline'}
                                    </span>
                                  </button>

                                  {user.is_role_mismatched && (
                                    <span
                                      className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                                      title={`Stored legacy role: "${user.legacy_role || 'Empty'}"`}
                                    >
                                      Role Sync Needed
                                    </span>
                                  )}
                                </div>

                                {/* Email + Phone + Last Login */}
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                                  <span className="font-mono break-all">{user.email}</span>
                                  {user.phone && <span>• {user.phone}</span>}
                                  <span
                                    className="inline-flex items-center gap-1 font-semibold text-slate-600"
                                    title={
                                      user.last_login_at
                                        ? `Last Login: ${formatGmt6DateTime(user.last_login_at)}${
                                            user.last_login_ip ? ` | IP: ${user.last_login_ip}` : ''
                                          }${
                                            user.last_device_label
                                              ? ` | ${user.last_device_label}`
                                              : ''
                                          }`
                                        : 'User has not logged in yet'
                                    }
                                  >
                                    <Clock size={11} className="text-indigo-500 shrink-0" />
                                    <span>
                                      Last login:{' '}
                                      <strong className="text-slate-800">
                                        {user.last_login_at
                                          ? formatRelativeTime(user.last_login_at)
                                          : 'Never'}
                                      </strong>
                                    </span>
                                  </span>
                                </div>

                                {/* System Role + Designation + DP & WH Chips */}
                                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                                  <span className="font-black px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
                                    Role: {user.user_roles?.role_name || 'Unassigned'}
                                  </span>
                                  {user.designation && (
                                    <span className="font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                                      {user.designation}
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => openFacilityModal(user)}
                                    className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 transition cursor-pointer"
                                    title={
                                      dpLabels.length > 0
                                        ? dpLabels.map((d) => d.name).join(', ')
                                        : 'No DPs assigned — click to assign'
                                    }
                                  >
                                    <Building2 size={11} />
                                    <span>
                                      {dpLabels.length === 0
                                        ? '0 DPs'
                                        : dpLabels.length === 1
                                        ? dpLabels[0].name
                                        : `${dpLabels[0].name} +${dpLabels.length - 1} DPs`}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openFacilityModal(user)}
                                    className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition cursor-pointer"
                                    title={
                                      whLabels.length > 0
                                        ? whLabels.map((w) => w.name).join(', ')
                                        : 'No Warehouses assigned — click to assign'
                                    }
                                  >
                                    <Warehouse size={11} />
                                    <span>
                                      {whLabels.length === 0
                                        ? '0 WHs'
                                        : whLabels.length === 1
                                        ? whLabels[0].name
                                        : `${whLabels[0].name} +${whLabels.length - 1} WHs`}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Right Actions */}
                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 xl:pt-0 border-t xl:border-t-0 border-slate-100">
                              <button
                                type="button"
                                onClick={() => setBadgePickerUser(user)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500/15 to-fuchsia-500/15 hover:from-amber-500/25 hover:to-fuchsia-500/25 text-amber-900 border border-amber-300 text-[11px] font-black transition cursor-pointer"
                                title="Change Sporty Animated Badge"
                              >
                                <Sparkles size={12} className="text-amber-600" />
                                <span>Badge</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleUserLogs(user.id)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black shadow-2xs transition cursor-pointer ${
                                  isExpanded
                                    ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white'
                                    : 'bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white'
                                }`}
                                title={
                                  isExpanded
                                    ? 'Hide Devices & Login Logs'
                                    : 'Show Logged-In Devices & Login History'
                                }
                              >
                                {isExpanded ? (
                                  <Minus size={13} strokeWidth={3} />
                                ) : (
                                  <Plus size={13} strokeWidth={3} />
                                )}
                                <span>Logs ({user.total_login_count || 0})</span>
                              </button>

                              {!isSelf && (
                                <select
                                  aria-label="Quick change status"
                                  value={user.status || 'Active'}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    if (next !== user.status) {
                                      openSecureAction('STATUS', user, next);
                                    }
                                  }}
                                  className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-[11px] font-bold text-slate-700 outline-none focus:border-indigo-500 cursor-pointer"
                                >
                                  {STATUS_OPTIONS.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                              )}

                              <button
                                type="button"
                                onClick={() => openFacilityModal(user)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-[11px] font-extrabold transition cursor-pointer"
                                title="Manage DP & Warehouse Access"
                              >
                                <Building2 size={13} />
                                <span>Facilities</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditModal(user)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-extrabold transition cursor-pointer"
                                title="Edit User"
                              >
                                <Edit3 size={13} />
                                <span>Edit</span>
                              </button>

                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => openSecureAction('FORCE_LOGOUT', user)}
                                  className="p-2 rounded-lg bg-violet-50 hover:bg-violet-600 text-violet-700 hover:text-white border border-violet-200 transition cursor-pointer"
                                  title="Force Logout All Active Devices"
                                >
                                  <LogOut size={14} />
                                </button>
                              )}

                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => openSecureAction('DELETE', user)}
                                  className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                                  title="Delete User"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* FOLDING DEVICES, PAGINATED LOGIN HISTORY & SECURITY AUDIT LOGS */}
                          {isExpanded && (
                            <UserSessionsLogsPanel
                              userName={user.full_name || user.email}
                              userEmail={user.email}
                              isSelf={isSelf}
                              entry={userLogsCache[user.id]}
                              onReload={() => loadUserLogs(user.id, true)}
                              onForceLogoutDevice={(sess) =>
                                openSecureAction('FORCE_LOGOUT_DEVICE', user, undefined, sess)
                              }
                              onForceLogoutAll={() => openSecureAction('FORCE_LOGOUT', user)}
                              onNotice={showNotice}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* SPORTY BADGE STUDIO PICKER MODAL */}
      <UserBadgePickerModal
        open={Boolean(badgePickerUser)}
        userName={badgePickerUser?.full_name || badgePickerUser?.email || 'User'}
        userEmail={badgePickerUser?.email}
        roleName={badgePickerUser?.user_roles?.role_name}
        currentBadgeKey={badgePickerUser?.badge_key}
        saving={savingBadge}
        onClose={() => setBadgePickerUser(null)}
        onSave={handleSaveUserBadge}
      />

      {/* GLOBAL FORENSIC SECURITY AUDIT LOGS & DB PRUNE MODAL */}
      <GlobalAuditLogModal
        open={globalLogsModalOpen}
        onClose={() => setGlobalLogsModalOpen(false)}
        onNotice={showNotice}
      />

      {/* CREATE NEW SECURED USER POPUP MODAL */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isCreating && setCreateModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 text-cyan-300 flex items-center justify-center">
                  <UserPlus size={18} />
                </span>
                <div>
                  <h3 className="text-base font-black">Create Secured User</h3>
                  <p className="text-[11px] text-indigo-200/85 font-semibold">
                    Server-side bcrypt password hashing &amp; synced role assignment
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isCreating}
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleCreateUser}
              className="p-5 space-y-3.5 overflow-y-auto custom-scrollbar text-xs"
            >
              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  ⚠️ {createError}
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Rahim Uddin"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={createDesignation}
                    onChange={(e) => setCreateDesignation(e.target.value)}
                    placeholder="e.g. DP Focal"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="017xxxxxxxx"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="user@organization.org"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10.5px] font-black uppercase text-slate-500">
                    Initial Password * (Min 8 chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const pwd = generateStrongPassword(12);
                      setCreatePassword(pwd);
                      setShowCreatePwd(true);
                    }}
                    className="inline-flex items-center gap-1 text-[10.5px] font-black text-indigo-700 hover:underline cursor-pointer"
                  >
                    <Sparkles size={11} /> Generate Strong
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showCreatePwd ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Enter strong password"
                    className="w-full pl-3.5 pr-20 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {createPassword && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(createPassword)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                        title="Copy Password"
                      >
                        <Copy size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCreatePwd((v) => !v)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                    >
                      {showCreatePwd ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Assign System Role *
                </label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-indigo-50/70 border-2 border-indigo-200 rounded-xl text-sm font-black text-indigo-950 outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="" disabled>
                    -- Select Role --
                  </option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.role_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => setCreateModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isCreating ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={15} />
                      <span>Create User</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL (COMMON MASTER PASSWORD VERIFIED) */}
      {editUser && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setEditUser(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <h3 className="font-black text-base">Edit User Configuration</h3>
                <p className="text-xs text-indigo-300 font-mono truncate mt-0.5">
                  {editUser.email}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditUser(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleSaveEditUser}
              className="p-5 space-y-3.5 overflow-y-auto custom-scrollbar text-xs"
            >
              {editError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  ⚠️ {editError}
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Role *
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    disabled={editUser.id === currentUserId}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-black text-indigo-950 outline-none disabled:opacity-60"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.role_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    disabled={editUser.id === currentUserId}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 outline-none disabled:opacity-60"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isResetPassword}
                      onChange={(e) => setIsResetPassword(e.target.checked)}
                      className="w-4 h-4 accent-rose-600 rounded"
                    />
                    <span className="font-extrabold text-rose-600">
                      Hard Reset Password (Forces logout)
                    </span>
                  </label>

                  {isResetPassword && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditNewPassword(generateStrongPassword(12));
                        setShowEditPwd(true);
                      }}
                      className="inline-flex items-center gap-1 text-[10.5px] font-black text-indigo-700 hover:underline cursor-pointer"
                    >
                      <Sparkles size={11} /> Generate
                    </button>
                  )}
                </div>

                {isResetPassword && (
                  <div className="relative">
                    <input
                      type={showEditPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={editNewPassword}
                      onChange={(e) => setEditNewPassword(e.target.value)}
                      placeholder="Enter new password (min 8 chars)"
                      className="w-full pl-3.5 pr-20 py-2.5 rounded-xl border-2 border-rose-200 focus:border-rose-500 text-sm font-mono font-bold text-slate-900 outline-none"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {editNewPassword && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(editNewPassword)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                        >
                          <Copy size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowEditPwd((v) => !v)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                      >
                        {showEditPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-amber-900">
                  <KeyRound size={13} /> Common Master Password *
                </label>
                <input
                  type="password"
                  required
                  value={editMasterPwd}
                  onChange={(e) => {
                    setEditMasterPwd(e.target.value);
                    setEditError('');
                  }}
                  placeholder="Enter Common Master Password to authorize"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 focus:border-indigo-500 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingEdit}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSavingEdit ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Verifying &amp; Saving...</span>
                  </>
                ) : (
                  'Save User Changes'
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* FACILITY ACCESS MODAL (DP & WAREHOUSE) */}
      {facilityUser && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !isSavingAccess && setFacilityUser(null)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[86vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-black text-base sm:text-lg">Facility Access Management</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Assigning DPs &amp; Warehouses for{' '}
                  <strong className="text-cyan-300">{facilityUser.full_name}</strong> (
                  {facilityUser.user_roles?.role_name || 'User'})
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingAccess}
                onClick={() => setFacilityUser(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-600 transition cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-100 overflow-hidden">
              <div className="flex flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="p-3.5 bg-indigo-50 border-b border-indigo-100 space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-black text-indigo-950 text-xs uppercase flex items-center gap-1.5">
                      <Building2 size={15} className="text-indigo-600" />
                      Distribution Points ({selectedDPs.length}/{dps.length})
                    </h4>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedDPs(dps.map((d) => d.id))}
                        className="text-[10px] font-extrabold bg-white text-indigo-700 border border-indigo-200 px-2 py-1 rounded-md hover:bg-indigo-100 cursor-pointer"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDPs([])}
                        className="text-[10px] font-extrabold bg-white text-slate-600 border border-slate-200 px-2 py-1 rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={dpSearch}
                    onChange={(e) => setDpSearch(e.target.value)}
                    placeholder="Filter DPs..."
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs font-bold outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
                  {filteredModalDps.map((dp) => {
                    const checked = selectedDPs.includes(dp.id);
                    return (
                      <label
                        key={dp.id}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-indigo-50 border-indigo-300'
                            : 'bg-white border-slate-200 hover:border-indigo-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDP(dp.id)}
                          className="w-4 h-4 accent-indigo-600 rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {dp.name}
                          </p>
                          {dp.code && (
                            <p className="text-[10px] font-mono text-slate-500">{dp.code}</p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="p-3.5 bg-emerald-50 border-b border-emerald-100 space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-black text-emerald-950 text-xs uppercase flex items-center gap-1.5">
                      <Warehouse size={15} className="text-emerald-600" />
                      Warehouses ({selectedWHs.length}/{whs.length})
                    </h4>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedWHs(whs.map((w) => w.id))}
                        className="text-[10px] font-extrabold bg-white text-emerald-700 border border-emerald-200 px-2 py-1 rounded-md hover:bg-emerald-100 cursor-pointer"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedWHs([])}
                        className="text-[10px] font-extrabold bg-white text-slate-600 border border-slate-200 px-2 py-1 rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={whSearch}
                    onChange={(e) => setWhSearch(e.target.value)}
                    placeholder="Filter warehouses..."
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs font-bold outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
                  {filteredModalWhs.map((wh) => {
                    const checked = selectedWHs.includes(wh.id);
                    return (
                      <label
                        key={wh.id}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-emerald-50 border-emerald-300'
                            : 'bg-white border-slate-200 hover:border-emerald-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleWH(wh.id)}
                          className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {wh.name}
                          </p>
                          {wh.code && (
                            <p className="text-[10px] font-mono text-slate-500">{wh.code}</p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isSavingAccess}
                onClick={() => setFacilityUser(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingAccess}
                onClick={handleSaveFacilities}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white font-black text-xs shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isSavingAccess ? 'Saving...' : 'Save Facility Access'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK UPLOAD PREVIEW MODAL */}
      {isBulkPreviewOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isUploading && setIsBulkPreviewOpen(false)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-black text-base sm:text-lg">Bulk User Upload Preview</h3>
                <p className="text-xs text-slate-400">
                  Passwords will be encrypted with bcrypt and role names synced on the server
                </p>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setIsBulkPreviewOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-600 cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-50 custom-scrollbar">
              <table className="w-full text-left border-collapse bg-white rounded-xl border border-slate-200 min-w-[650px] text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                  <tr>
                    <th className="p-3">Status</th>
                    <th className="p-3">User Info</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Validation</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bulkUsers.map((row, idx) => (
                    <tr key={idx} className={row.is_existing ? 'bg-amber-50/40' : ''}>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            row.is_existing
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {row.is_existing ? 'Existing' : 'New'}
                        </span>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{row.full_name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{row.email}</p>
                      </td>
                      <td className="p-3 font-bold text-slate-700">{row.role_name}</td>
                      <td className="p-3">
                        {row.has_error ? (
                          <span className="text-rose-600 font-bold">{row.has_error}</span>
                        ) : (
                          <span className="text-emerald-700 font-bold">Valid</span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {row.is_existing && !row.has_error ? (
                            <select
                              value={row.action}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBulkUsers((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, action: val } : r))
                                );
                              }}
                              className="border border-slate-300 rounded px-2 py-1 text-xs font-bold bg-white"
                            >
                              <option value="Skip">Skip</option>
                              <option value="Update">Update</option>
                            </select>
                          ) : !row.has_error ? (
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                              Insert
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              setBulkUsers((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 flex flex-wrap justify-between items-center gap-3 shrink-0 text-xs">
              <span className="font-bold text-slate-600">
                Insert: {bulkUsers.filter((u) => u.action === 'Insert' && !u.has_error).length} •
                Update: {bulkUsers.filter((u) => u.action === 'Update' && !u.has_error).length}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setIsBulkPreviewOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    isUploading ||
                    bulkUsers.filter((u) => u.action !== 'Skip' && !u.has_error).length === 0
                  }
                  onClick={handleConfirmBulkUpload}
                  className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isUploading ? 'Uploading...' : 'Confirm & Upload'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD MODAL (DELETE / STATUS / FORCE LOGOUT) */}
      {secureAction && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isExecutingSecure && setSecureAction(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`p-5 text-white flex items-center justify-between ${
                secureAction.type === 'DELETE'
                  ? 'bg-gradient-to-r from-rose-700 to-red-700'
                  : secureAction.type === 'FORCE_LOGOUT' ||
                    secureAction.type === 'FORCE_LOGOUT_DEVICE'
                  ? 'bg-gradient-to-r from-violet-800 to-indigo-900'
                  : 'bg-gradient-to-r from-slate-900 to-indigo-900'
              }`}
            >
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest opacity-80">
                  Common Master Password
                </p>
                <h3 className="text-base font-black mt-0.5">
                  {secureAction.type === 'DELETE'
                    ? 'Confirm Permanent Delete'
                    : secureAction.type === 'FORCE_LOGOUT_DEVICE'
                    ? 'Force Logout Single Device'
                    : secureAction.type === 'FORCE_LOGOUT'
                    ? 'Force Logout All Devices'
                    : `Change Status → ${secureAction.nextStatus}`}
                </h3>
              </div>
              <button
                type="button"
                disabled={isExecutingSecure}
                onClick={() => setSecureAction(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmSecureAction} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[10px] font-black uppercase text-slate-400">Target User</p>
                <p className="font-black text-slate-900 text-sm mt-0.5">
                  {secureAction.user.full_name || secureAction.user.email}
                </p>
                <p className="text-[11px] font-mono text-slate-500">{secureAction.user.email}</p>
              </div>

              {secureAction.type === 'FORCE_LOGOUT_DEVICE' && secureAction.targetSession && (
                <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-violet-950 space-y-1">
                  <p className="font-black text-xs">{secureAction.targetSession.device_label}</p>
                  <p className="font-mono text-[11px] text-violet-700">
                    IP: {secureAction.targetSession.ip_address} • In:{' '}
                    {formatGmt6DateTime(secureAction.targetSession.created_at)}
                  </p>
                  <p className="text-[11px] font-semibold">
                    Only this specific device session will be terminated immediately.
                  </p>
                </div>
              )}

              {secureAction.type === 'FORCE_LOGOUT' && (
                <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-violet-950 font-semibold leading-relaxed">
                  All active desktop &amp; mobile sessions for this user will be immediately
                  revoked. They will have to sign in again.
                </div>
              )}

              {secureAction.type === 'DELETE' && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteDoubleConfirm}
                    onChange={(e) => setDeleteDoubleConfirm(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-rose-600 rounded shrink-0"
                  />
                  <span className="font-bold text-rose-900 leading-snug">
                    I confirm I want to permanently delete this user, their sessions, and facility
                    links.
                  </span>
                </label>
              )}

              {secureError && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold">
                  ⚠️ {secureError}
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
                  value={secureMasterPwd}
                  onChange={(e) => {
                    setSecureMasterPwd(e.target.value);
                    setSecureError('');
                  }}
                  placeholder="Enter Common Master Password"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-500 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isExecutingSecure}
                  onClick={() => setSecureAction(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isExecutingSecure ||
                    !secureMasterPwd.trim() ||
                    (secureAction.type === 'DELETE' && !deleteDoubleConfirm)
                  }
                  className={`flex-1 py-2.5 rounded-xl text-white font-black shadow-md disabled:opacity-45 cursor-pointer ${
                    secureAction.type === 'DELETE'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : secureAction.type === 'FORCE_LOGOUT' ||
                        secureAction.type === 'FORCE_LOGOUT_DEVICE'
                      ? 'bg-violet-600 hover:bg-violet-700'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {isExecutingSecure ? 'Verifying...' : 'Verify & Proceed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}