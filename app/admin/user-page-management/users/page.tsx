'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Warehouse,
  X,
  XCircle,
} from 'lucide-react';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';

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
  status: string;
  created_at: string;
  user_roles: { id?: string; role_name: string } | null;
  assigned_wh_ids: string[];
  assigned_dp_ids: string[];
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
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return '-';
    return dt.toLocaleDateString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '-';
  }
}

export default function UserManagementPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [dps, setDps] = useState<FacilityItem[]>([]);
  const [whs, setWhs] = useState<FacilityItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  // Create Form States
  const [createName, setCreateName] = useState('');
  const [createDesignation, setCreateDesignation] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [showCreateMobile, setShowCreateMobile] = useState(false);

  // Edit User Modal States (Verified with Common Master Password on Submit)
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editStatus, setEditStatus] = useState('Active');
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [editNewPassword, setEditNewPassword] = useState('');
  const [editMasterPwd, setEditMasterPwd] = useState('');
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Master Password Modal for Status Change & Delete
  const [secureAction, setSecureAction] = useState<{
    type: 'DELETE' | 'STATUS';
    user: UserRecord;
    nextStatus?: string;
  } | null>(null);
  const [secureMasterPwd, setSecureMasterPwd] = useState('');
  const [deleteDoubleConfirm, setDeleteDoubleConfirm] = useState(false);
  const [secureError, setSecureError] = useState('');
  const [isExecutingSecure, setIsExecutingSecure] = useState(false);

  // Facility Access Modal States (WH & DP with Live Search)
  const [facilityUser, setFacilityUser] = useState<UserRecord | null>(null);
  const [selectedDPs, setSelectedDPs] = useState<string[]>([]);
  const [selectedWHs, setSelectedWHs] = useState<string[]>([]);
  const [dpSearch, setDpSearch] = useState('');
  const [whSearch, setWhSearch] = useState('');
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  // Bulk Upload States
  const [isBulkPreviewOpen, setIsBulkPreviewOpen] = useState(false);
  const [bulkUsers, setBulkUsers] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Toast Message
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  };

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
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // Create User Handler
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !createEmail.trim() || !createRole) {
      showNotice('err', 'Full Name, Email Address, and Role are required.');
      return;
    }
    if (createPassword.length < 8) {
      showNotice('err', 'Password must be at least 8 characters long.');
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
      setCreateName('');
      setCreateDesignation('');
      setCreatePhone('');
      setCreateEmail('');
      setCreatePassword('');
      setShowCreateMobile(false);
      await fetchInitialData();
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create user.');
    } finally {
      setIsCreating(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (user: UserRecord) => {
    setEditUser(user);
    setEditName(user.full_name || '');
    setEditDesignation(user.designation || '');
    setEditPhone(user.phone || '');
    setEditRole(user.role_id || roles[0]?.id || '');
    setEditStatus(user.status || 'Active');
    setIsResetPassword(false);
    setEditNewPassword('');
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

      showNotice('ok', res.message || 'User updated successfully!');
      setEditUser(null);
      await fetchInitialData();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update user.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Secure Status / Delete Action Handler
  const openSecureAction = (type: 'DELETE' | 'STATUS', user: UserRecord, nextStatus?: string) => {
    setSecureAction({ type, user, nextStatus });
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
      if (secureAction.type === 'DELETE') {
        const res = await callApi(
          'delete_user',
          { id: secureAction.user.id },
          secureMasterPwd
        );
        setUsers((prev) => prev.filter((u) => u.id !== secureAction.user.id));
        showNotice('ok', res.message || 'User deleted permanently.');
      } else {
        const res = await callApi(
          'update_status',
          { id: secureAction.user.id, status: secureAction.nextStatus },
          secureMasterPwd
        );
        setUsers((prev) =>
          prev.map((u) =>
            u.id === secureAction.user.id
              ? { ...u, status: secureAction.nextStatus || u.status }
              : u
          )
        );
        showNotice('ok', res.message || `User status updated to ${secureAction.nextStatus}.`);
      }
      setSecureAction(null);
    } catch (err: any) {
      setSecureError(err?.message || 'Verification failed.');
    } finally {
      setIsExecutingSecure(false);
    }
  };

  // Facility Access Modal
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

      setUsers((prev) =>
        prev.map((u) =>
          u.id === facilityUser.id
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
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save facility access.');
    } finally {
      setIsSavingAccess(false);
    }
  };

  // Bulk Upload Template & Parser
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
            'Role Name': roles[0]?.role_name || 'Field Worker',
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

        // StyledExcel বা প্লেইন এক্সেল উভয় থেকেই হেডার রো খুঁজে নেওয়া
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

  // Filtered Users & KPI Stats
  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      const matchRole = filterRole === 'ALL' || u.role_id === filterRole;
      const matchStatus = filterStatus === 'ALL' || u.status === filterStatus;
      const matchSearch =
        !q ||
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q);
      return matchRole && matchStatus && matchSearch;
    });
  }, [users, filterRole, filterStatus, searchTerm]);

  const stats = useMemo(() => {
    const active = users.filter((u) => u.status === 'Active').length;
    const pending = users.filter((u) => u.status === 'Pending').length;
    const restricted = users.filter((u) => u.status === 'Hold' || u.status === 'Inactive').length;
    return { total: users.length, active, pending, restricted };
  }, [users]);

  const filteredModalDps = useMemo(() => {
    const q = dpSearch.trim().toLowerCase();
    if (!q) return dps;
    return dps.filter(
      (d) =>
        d.name.toLowerCase().includes(q) || (d.code || '').toLowerCase().includes(q)
    );
  }, [dps, dpSearch]);

  const filteredModalWhs = useMemo(() => {
    const q = whSearch.trim().toLowerCase();
    if (!q) return whs;
    return whs.filter(
      (w) =>
        w.name.toLowerCase().includes(q) || (w.code || '').toLowerCase().includes(q)
    );
  }, [whs, whSearch]);

  // Styled Excel Export
  const handleExportExcel = async () => {
    if (filteredUsers.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 6, align: 'center' },
        { key: 'full_name', header: 'Full Name', width: 24, align: 'left' },
        { key: 'designation', header: 'Designation', width: 20, align: 'left' },
        { key: 'email', header: 'Email', width: 28, align: 'left' },
        { key: 'phone', header: 'Phone', width: 15, align: 'center' },
        { key: 'role', header: 'Role', width: 18, align: 'center' },
        { key: 'dps', header: 'Assigned DPs', width: 14, align: 'right', numFmt: '#,##0' },
        { key: 'whs', header: 'Assigned WHs', width: 14, align: 'right', numFmt: '#,##0' },
        { key: 'status', header: 'Status', width: 12, align: 'center' },
        { key: 'joined', header: 'Joined Date', width: 15, align: 'center' },
      ];

      const rows = filteredUsers.map((u, idx) => ({
        sl: idx + 1,
        full_name: u.full_name || 'N/A',
        designation: u.designation || '-',
        email: u.email,
        phone: u.phone || '-',
        role: u.user_roles?.role_name || 'Unassigned',
        dps: u.assigned_dp_ids?.length || 0,
        whs: u.assigned_wh_ids?.length || 0,
        status: u.status || 'Active',
        joined: formatGmt6Date(u.created_at),
      }));

      await exportStyledExcelWorkbook(`System_Users_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'System Users',
          title: 'System Users & Facility Access Registry',
          subtitle: `Total Listed: ${rows.length}  |  Generated: ${getGmt6NowDisplay()}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  // PDF Export
  const handleExportPDF = () => {
    if (filteredUsers.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('System Users & Access Registry', 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated: ${getGmt6NowDisplay()} | Total: ${filteredUsers.length}`, 14, 21);

    autoTable(doc, {
      head: [['SL', 'Full Name', 'Designation', 'Email', 'Role', 'DPs', 'WHs', 'Status']],
      body: filteredUsers.map((u, idx) => [
        idx + 1,
        u.full_name || 'N/A',
        u.designation || '-',
        u.email,
        u.user_roles?.role_name || 'Unassigned',
        `${u.assigned_dp_ids?.length || 0} DPs`,
        `${u.assigned_wh_ids?.length || 0} WHs`,
        u.status || 'Active',
      ]),
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    doc.save(`System_Users_${getTodayGmt6()}.pdf`);
  };

  const getStatusBadge = (status: string) => {
    if (status === 'Active')
      return (
        <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase">
          Active
        </span>
      );
    if (status === 'Pending')
      return (
        <span className="bg-sky-100 text-sky-800 border border-sky-200 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase">
          Pending
        </span>
      );
    if (status === 'Hold')
      return (
        <span className="bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase">
          On Hold
        </span>
      );
    return (
      <span className="bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase">
        Inactive
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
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
                User Management &amp; Security
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Server-side bcrypt encryption, facility access &amp; Common Master Password guard
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreateMobile((v) => !v)}
              className="xl:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-extrabold shadow-xs"
            >
              <UserPlus size={14} />
              <span>{showCreateMobile ? 'Hide Form' : 'New User'}</span>
            </button>

            <button
              type="button"
              onClick={fetchInitialData}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition disabled:opacity-50"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1640px] mx-auto p-3.5 sm:p-5 space-y-5">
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
              Only Super Admin / Admin accounts can create, modify, or manage user accounts.
            </p>
          </div>
        ) : (
          <>
            {/* Compact 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Total Users
                  </span>
                  <p className="text-2xl font-black text-slate-900 tabular-nums">{stats.total}</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Users size={19} />
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-emerald-600">
                    Active Accounts
                  </span>
                  <p className="text-2xl font-black text-emerald-700 tabular-nums">
                    {stats.active}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <UserCheck size={19} />
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-sky-600">
                    Pending Approval
                  </span>
                  <p className="text-2xl font-black text-sky-700 tabular-nums">{stats.pending}</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <ShieldCheck size={19} />
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-rose-600">
                    Hold / Inactive
                  </span>
                  <p className="text-2xl font-black text-rose-700 tabular-nums">
                    {stats.restricted}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Lock size={19} />
                </div>
              </div>
            </div>

            {/* Main Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* LEFT: Create User Form */}
              <div
                className={`xl:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm xl:sticky xl:top-20 ${
                  showCreateMobile ? 'block' : 'hidden xl:block'
                }`}
              >
                <h2 className="text-base font-black text-slate-900 mb-4 flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                    <UserPlus size={17} />
                  </span>
                  Create Secured User
                </h2>

                <form onSubmit={handleCreateUser} className="space-y-3.5">
                  <div>
                    <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      value={createName}
                      onChange={(e) => setCreateName(e.target.value)}
                      required
                      placeholder="e.g. Rahim Uddin"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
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
                      <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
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
                    <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      value={createEmail}
                      onChange={(e) => setCreateEmail(e.target.value)}
                      required
                      placeholder="user@organization.org"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1 flex justify-between">
                      <span>Password *</span>
                      <span className="text-rose-500 normal-case font-semibold">
                        Min 8 chars (Server hashed)
                      </span>
                    </label>
                    <input
                      type="password"
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      required
                      minLength={8}
                      placeholder="Enter strong password"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                      Assign Role *
                    </label>
                    <select
                      value={createRole}
                      onChange={(e) => setCreateRole(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 bg-indigo-50/70 border-2 border-indigo-200 rounded-xl text-sm font-black text-indigo-950 outline-none focus:border-indigo-500"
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

                  <button
                    type="submit"
                    disabled={isCreating}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Encrypting &amp; Saving...</span>
                      </>
                    ) : (
                      <>
                        <Plus size={16} />
                        <span>Create Secured User</span>
                      </>
                    )}
                  </button>
                </form>
              </div>

              {/* RIGHT: User Registry & Bulk Tools */}
              <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                {/* Toolbar */}
                <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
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
                      <button
                        type="button"
                        disabled={filteredUsers.length === 0 || exportingExcel}
                        onClick={handleExportExcel}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold disabled:opacity-40 cursor-pointer"
                      >
                        <Download size={13} />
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
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-6 relative">
                      <Search
                        size={15}
                        className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search name, email, designation, phone..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                      />
                    </div>
                    <select
                      value={filterRole}
                      onChange={(e) => setFilterRole(e.target.value)}
                      className="sm:col-span-3 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    >
                      <option value="ALL">All Roles</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.role_name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="sm:col-span-3 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                    >
                      <option value="ALL">All Status</option>
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Responsive User Cards / Table */}
                <div className="divide-y divide-slate-100">
                  {isLoading ? (
                    <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                      <Loader2 size={18} className="animate-spin text-indigo-600" />
                      <span>Loading users...</span>
                    </div>
                  ) : filteredUsers.length === 0 ? (
                    <div className="p-12 text-center text-sm font-bold text-slate-400">
                      No users found matching your filters.
                    </div>
                  ) : (
                    filteredUsers.map((user) => {
                      const isSelf = user.id === currentUserId;
                      const initial = (user.full_name || user.email || 'U').charAt(0).toUpperCase();

                      return (
                        <div
                          key={user.id}
                          className="p-4 hover:bg-slate-50/90 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-600 text-white font-black text-sm flex items-center justify-center shrink-0 shadow-xs">
                              {initial}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-black text-slate-900 text-sm leading-tight truncate">
                                  {user.full_name || 'N/A'}
                                </p>
                                {isSelf && (
                                  <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                                    You
                                  </span>
                                )}
                                {getStatusBadge(user.status || 'Active')}
                              </div>

                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                {user.email}
                                {user.phone ? ` • ${user.phone}` : ''}
                              </p>

                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px]">
                                <span className="font-extrabold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
                                  {user.user_roles?.role_name || 'Unassigned Role'}
                                </span>
                                {user.designation && (
                                  <span className="font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                                    {user.designation}
                                  </span>
                                )}
                                <span className="font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  {user.assigned_dp_ids?.length || 0} DPs •{' '}
                                  {user.assigned_wh_ids?.length || 0} WHs
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Actions (Mobile & Desktop Accessible) */}
                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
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
                                    Status: {s}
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
                              className="p-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition cursor-pointer"
                              title="Edit User"
                            >
                              <Edit3 size={14} />
                            </button>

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
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* EDIT USER MODAL (COMMON MASTER PASSWORD VERIFIED)                 */}
      {/* ================================================================= */}
      {editUser && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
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
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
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
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-xs font-bold text-slate-900 outline-none"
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
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-xs font-bold text-slate-900 outline-none"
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
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-black text-indigo-950 outline-none"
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
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 outline-none disabled:opacity-50"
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
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isResetPassword}
                    onChange={(e) => setIsResetPassword(e.target.checked)}
                    className="w-4 h-4 accent-rose-600 rounded"
                  />
                  <span className="font-extrabold text-rose-600">
                    Hard Reset Password (Forces user logout)
                  </span>
                </label>

                {isResetPassword && (
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={editNewPassword}
                    onChange={(e) => setEditNewPassword(e.target.value)}
                    placeholder="Enter new password (min 8 chars)"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-rose-200 focus:border-rose-500 text-sm font-bold text-slate-900 outline-none"
                  />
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

      {/* ================================================================= */}
      {/* FACILITY ACCESS MODAL (DP & WAREHOUSE)                            */}
      {/* ================================================================= */}
      {facilityUser && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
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
                className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-600 transition"
              >
                <X size={17} />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-100 overflow-hidden">
              {/* Distribution Points Pane */}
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
                        className="text-[10px] font-extrabold bg-white text-indigo-700 border border-indigo-200 px-2 py-1 rounded-md hover:bg-indigo-100"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDPs([])}
                        className="text-[10px] font-extrabold bg-white text-slate-600 border border-slate-200 px-2 py-1 rounded-md hover:bg-slate-100"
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

              {/* Warehouses Pane */}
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
                        className="text-[10px] font-extrabold bg-white text-emerald-700 border border-emerald-200 px-2 py-1 rounded-md hover:bg-emerald-100"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedWHs([])}
                        className="text-[10px] font-extrabold bg-white text-slate-600 border border-slate-200 px-2 py-1 rounded-md hover:bg-slate-100"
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

      {/* ================================================================= */}
      {/* BULK UPLOAD PREVIEW MODAL                                         */}
      {/* ================================================================= */}
      {isBulkPreviewOpen && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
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
                  Passwords will be encrypted with bcrypt on the server
                </p>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setIsBulkPreviewOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-600"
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
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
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
                  className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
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
                  className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md disabled:opacity-50"
                >
                  {isUploading ? 'Uploading...' : 'Confirm & Upload'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* COMMON MASTER PASSWORD MODAL (DELETE / STATUS CHANGE)             */}
      {/* ================================================================= */}
      {secureAction && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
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
                    : `Change Status → ${secureAction.nextStatus}`}
                </h3>
              </div>
              <button
                type="button"
                disabled={isExecutingSecure}
                onClick={() => setSecureAction(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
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
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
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