'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';
import {
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const STATUS_OPTIONS = ['Active', 'Hold', 'Inactive'] as const;

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

function getTodayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatShortPrettyDate(iso?: string | null): string {
  if (!iso) return '?';
  const clean = String(iso).split('T')[0].trim();
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  return `${String(d).padStart(2, '0')} ${MONTHS_SHORT[m - 1] || ''} ${y}`;
}

function formatPrettyGmt6Date(iso?: string | null): string {
  if (!iso) return '';
  const clean = String(iso).split('T')[0].trim();
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(dt.getTime())) return clean;
  return `${WEEKDAYS_SHORT[dt.getUTCDay()]}, ${String(d).padStart(2, '0')} ${
    MONTHS_SHORT[m - 1] || ''
  } ${y}`;
}

function formatGmt6Timestamp(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  return (
    dt.toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' (GMT+6)'
  );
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
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`;
}

const sortManifestsBySequence = (list: any[]) => {
  return [...list].sort((a, b) => {
    const seqA = Number(a.sort_order) || 0;
    const seqB = Number(b.sort_order) || 0;
    if (seqA !== seqB) {
      if (seqA <= 0) return 1;
      if (seqB <= 0) return -1;
      return seqA - seqB;
    }
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
};

function isManifestActiveOnGmt6Date(m: any, todayGmt6: string): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  const statusLow = String(m.status || '').trim().toLowerCase();
  if (statusLow === 'hold' || statusLow === 'inactive') return false;
  if (!todayGmt6) return Boolean(m.is_active ?? statusLow === 'active');

  if (m.valid_from && m.valid_to) {
    const vf = String(m.valid_from).split('T')[0];
    const vt = String(m.valid_to).split('T')[0];
    return todayGmt6 >= vf && todayGmt6 <= vt;
  }
  if (m.valid_to) return todayGmt6 <= String(m.valid_to).split('T')[0];
  if (m.valid_from) return todayGmt6 >= String(m.valid_from).split('T')[0];
  return Boolean(m.is_active ?? statusLow === 'active');
}

function getManifestDisplayStatus(
  m: any,
  todayGmt6: string
): { label: string; cls: string } {
  const statusLow = String(m.status || '').trim().toLowerCase();
  if (m.status_override === 'force_active') {
    return { label: 'Active', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
  }
  if (m.status_override === 'force_inactive') {
    return { label: 'Inactive', cls: 'bg-slate-200 text-slate-700 border-slate-300' };
  }
  if (statusLow === 'hold') {
    return { label: 'Hold', cls: 'bg-amber-100 text-amber-800 border-amber-300' };
  }
  if (statusLow === 'inactive') {
    return { label: 'Inactive', cls: 'bg-slate-200 text-slate-700 border-slate-300' };
  }
  if (m.valid_to && todayGmt6 && String(m.valid_to).split('T')[0] < todayGmt6) {
    return { label: 'Expired', cls: 'bg-rose-100 text-rose-800 border-rose-300' };
  }
  if (m.valid_from && todayGmt6 && String(m.valid_from).split('T')[0] > todayGmt6) {
    return { label: 'Upcoming', cls: 'bg-sky-100 text-sky-800 border-sky-300' };
  }
  return { label: 'Active', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
}

function detectStreamLabel(m: any): 'LPG' | 'NFI' {
  const txt = `${m.manifest_type || ''} ${m.title || ''}`.toLowerCase();
  if (
    txt.includes('lpg') ||
    txt.includes('refill') ||
    txt.includes('pressure cooker') ||
    txt.includes('pcrep')
  ) {
    return 'LPG';
  }
  return 'NFI';
}

export default function UserManifestManagementPage() {
  const [authUserName, setAuthUserName] = useState<string>('User');
  const [noDpAssigned, setNoDpAssigned] = useState<boolean>(false);
  const [todayGmt6, setTodayGmt6] = useState<string>('');

  const [manifests, setManifests] = useState<any[]>([]);
  const [trashedManifests, setTrashedManifests] = useState<any[]>([]);
  const [showRecycleBin, setShowRecycleBin] = useState<boolean>(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const [distributionPoints, setDistributionPoints] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [allPackages, setAllPackages] = useState<any[]>([]);
  const [manifestTypes, setManifestTypes] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  // Unified Single DP Selector (Create & Filter)
  const [activeDpId, setActiveDpId] = useState<string>('');

  // Secondary Filters & Pagination
  const [filterMonth, setFilterMonth] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activePageSize, setActivePageSize] = useState<number>(0); // 0 = All on one page
  const [activePage, setActivePage] = useState<number>(1);
  const [inactivePage, setInactivePage] = useState<number>(1);
  const INACTIVE_PER_PAGE = 5;

  // Create Form States
  const [manifestCode, setManifestCode] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [validFrom, setValidFrom] = useState<string>('');
  const [validTo, setValidTo] = useState<string>('');
  const [manifestType, setManifestType] = useState<string>('');
  const [targetTotal, setTargetTotal] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Builder Modal States
  const [isBuilderOpen, setIsBuilderOpen] = useState<boolean>(false);
  const [isLoadingBuilder, setIsLoadingBuilder] = useState<boolean>(false);
  const [activeManifest, setActiveManifest] = useState<any>(null);
  const [bagItems, setBagItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'products' | 'packages'>('products');
  const [isSavingBagOrder, setIsSavingBagOrder] = useState<boolean>(false);

  // Sequence Modal States
  const [isSequenceModalOpen, setIsSequenceModalOpen] = useState<boolean>(false);
  const [sequenceModalDp, setSequenceModalDp] = useState<string>('ALL');
  const [sequenceModalItems, setSequenceModalItems] = useState<any[]>([]);
  const [isSavingManifestOrder, setIsSavingManifestOrder] = useState<boolean>(false);

  // Drag & Drop Refs
  const dragBagItem = useRef<number | null>(null);
  const dragBagOverItem = useRef<number | null>(null);
  const dragActiveManifestItem = useRef<number | null>(null);
  const dragActiveManifestOverItem = useRef<number | null>(null);
  const dragSeqModalItem = useRef<number | null>(null);
  const dragSeqModalOverItem = useRef<number | null>(null);

  // Details Modal
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState<boolean>(false);
  const [detailsItems, setDetailsItems] = useState<any[]>([]);

  // Edit Modal
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [manifestToEdit, setManifestToEdit] = useState<any>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editValidFrom, setEditValidFrom] = useState<string>('');
  const [editValidTo, setEditValidTo] = useState<string>('');
  const [editSelectedDp, setEditSelectedDp] = useState<string>('');
  const [editManifestType, setEditManifestType] = useState<string>('');
  const [editTargetTotal, setEditTargetTotal] = useState<string>('');
  const [editStatus, setEditStatus] = useState<string>('Active');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState<boolean>(false);

  // Master-Password Protected Delete Modal (Soft Trash OR Permanent Delete from Recycle Bin)
  const [deleteModalState, setDeleteModalState] = useState<{
    mode: 'soft_trash' | 'permanent';
    manifest: any;
  } | null>(null);
  const [deleteMasterPwd, setDeleteMasterPwd] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Toast & Big Green Tick Success Popup
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [successPopup, setSuccessPopup] = useState<{
    title: string;
    subtitle: string;
    highlight?: string;
  } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  };

  const generateAutoCode = (dateSeed?: string) => {
    const cleanDate = (dateSeed || getTodayGmt6()).replace(/-/g, '');
    const randomStr = Math.floor(1000 + Math.random() * 9000);
    setManifestCode(`MNF-${cleanDate}-${randomStr}`);
  };

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/dp/user-manifests', {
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
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  const fetchInitialData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch('/api/dp/user-manifests', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load manifests.');

      if (data.today_gmt6) setTodayGmt6(data.today_gmt6);
      if (data.auth_user) {
        setAuthUserName(data.auth_user.name || 'User');
        setNoDpAssigned(Boolean(data.auth_user.no_dp_assigned));
      }

      const types = data.manifest_types || [];
      setManifestTypes(types);
      const activeTypes = types.filter((t: any) => t.is_active !== false);
      if (activeTypes.length > 0) {
        setManifestType((prev) => prev || activeTypes[0].name);
      }

      const allowedDps = data.distribution_points || [];
      setDistributionPoints(allowedDps);
      setManifests(sortManifestsBySequence(data.manifests || []));
      setTrashedManifests(data.trashed_manifests || []);

      if (allowedDps.length > 0) {
        setActiveDpId((prev) => {
          if (prev === 'ALL' && allowedDps.length > 1) return 'ALL';
          if (prev && allowedDps.some((d: any) => d.id === prev)) return prev;
          return allowedDps[0].id;
        });
      } else {
        setActiveDpId('');
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load assigned Distribution Points.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    const today = getTodayGmt6();
    setTodayGmt6(today);
    setValidFrom(today);
    const [yr, mo] = today.split('-').map(Number);
    if (yr && mo) {
      const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
      setValidTo(`${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    }
    generateAutoCode(today);
    fetchInitialData(false);
  }, []);

  useEffect(() => {
    setActivePage(1);
    setInactivePage(1);
  }, [activeDpId, filterMonth, filterType, searchTerm, activePageSize]);

  const selectedDpObj =
    activeDpId && activeDpId !== 'ALL'
      ? distributionPoints.find((d) => d.id === activeDpId) || null
      : null;

  // Filtered Lists
  const filteredData = manifests.filter((m) => {
    const matchDp = !activeDpId || activeDpId === 'ALL' ? true : m.distribution_point_id === activeDpId;

    let matchMonth = true;
    if (filterMonth) {
      const [yearStr, monthStr] = filterMonth.split('-');
      const yr = parseInt(yearStr, 10);
      const mo = parseInt(monthStr, 10);
      if (yr && mo) {
        const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
        const mStartBound = `${yr}-${String(mo).padStart(2, '0')}-01`;
        const mEndBound = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        const vf = m.valid_from ? String(m.valid_from).split('T')[0] : '';
        const vt = m.valid_to ? String(m.valid_to).split('T')[0] : '';
        if (vf && vt) matchMonth = vf <= mEndBound && vt >= mStartBound;
        else if (vt) matchMonth = vt >= mStartBound;
        else if (vf) matchMonth = vf <= mEndBound;
      }
    }

    let matchSearch = true;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      matchSearch =
        (m.title || '').toLowerCase().includes(q) ||
        (m.manifest_code || '').toLowerCase().includes(q) ||
        (m.distribution_points?.name || '').toLowerCase().includes(q) ||
        (m.manifest_items &&
          m.manifest_items.some((mi: any) => (mi.products?.name || '').toLowerCase().includes(q)));
    }

    const matchType = filterType === 'ALL' ? true : m.manifest_type === filterType;
    return matchDp && matchMonth && matchSearch && matchType;
  });

  const filteredTrashed = trashedManifests.filter((m) => {
    const matchDp = !activeDpId || activeDpId === 'ALL' ? true : m.distribution_point_id === activeDpId;
    if (!matchDp) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.trim().toLowerCase();
    return (
      (m.title || '').toLowerCase().includes(q) ||
      (m.manifest_code || '').toLowerCase().includes(q) ||
      (m.distribution_points?.name || '').toLowerCase().includes(q)
    );
  });

  const activeSection = sortManifestsBySequence(
    filteredData.filter((m) => isManifestActiveOnGmt6Date(m, todayGmt6))
  );
  const inactiveSection = filteredData.filter((m) => !isManifestActiveOnGmt6Date(m, todayGmt6));

  const totalActivePages =
    activePageSize > 0 ? Math.max(1, Math.ceil(activeSection.length / activePageSize)) : 1;
  const safeActivePage = Math.min(activePage, totalActivePages);
  const paginatedActive =
    activePageSize > 0
      ? activeSection.slice(
          (safeActivePage - 1) * activePageSize,
          safeActivePage * activePageSize
        )
      : activeSection;

  const totalInactivePages = Math.max(1, Math.ceil(inactiveSection.length / INACTIVE_PER_PAGE));
  const safeInactivePage = Math.min(inactivePage, totalInactivePages);
  const paginatedInactive = inactiveSection.slice(
    (safeInactivePage - 1) * INACTIVE_PER_PAGE,
    safeInactivePage * INACTIVE_PER_PAGE
  );

  // =========================================================================
  // MANIFEST SEQUENCE PERSISTENCE
  // =========================================================================
  const persistManifestSequence = async (orderedList: any[], showPopup = false) => {
    if (orderedList.length === 0) return true;
    setIsSavingManifestOrder(true);
    try {
      const orderLookup: Record<string, number> = {};
      orderedList.forEach((m, idx) => {
        orderLookup[m.id] = idx + 1;
      });

      setManifests((prev) => {
        const updated = prev.map((m) =>
          orderLookup[m.id] ? { ...m, sort_order: orderLookup[m.id] } : m
        );
        return sortManifestsBySequence(updated);
      });

      await callApi('save_manifest_sequence', {
        ordered_ids: orderedList.map((m) => m.id),
      });

      if (showPopup) {
        setSuccessPopup({
          title: 'Manifest Sequence Saved!',
          subtitle:
            'Your display order has been updated and will immediately reflect on the Daily Distribution Report page.',
        });
      } else {
        showNotice('ok', 'Manifest sequence updated!');
      }
      return true;
    } catch (err: any) {
      showNotice('err', `Failed to save sequence: ${err.message}`);
      await fetchInitialData(true);
      return false;
    } finally {
      setIsSavingManifestOrder(false);
    }
  };

  const handleActiveManifestDragEnd = async () => {
    if (dragActiveManifestItem.current === null || dragActiveManifestOverItem.current === null)
      return;
    const fromLocalIdx = dragActiveManifestItem.current;
    const toLocalIdx = dragActiveManifestOverItem.current;
    dragActiveManifestItem.current = null;
    dragActiveManifestOverItem.current = null;

    if (fromLocalIdx === toLocalIdx) return;

    const pageOffset = activePageSize > 0 ? (safeActivePage - 1) * activePageSize : 0;
    const reordered = [...activeSection];
    const [moved] = reordered.splice(pageOffset + fromLocalIdx, 1);
    if (!moved) return;
    reordered.splice(pageOffset + toLocalIdx, 0, moved);
    await persistManifestSequence(reordered, false);
  };

  const handleMoveActiveManifest = async (localIdx: number, direction: 'up' | 'down') => {
    const pageOffset = activePageSize > 0 ? (safeActivePage - 1) * activePageSize : 0;
    const fromFullIdx = pageOffset + localIdx;
    const targetFullIdx = direction === 'up' ? fromFullIdx - 1 : fromFullIdx + 1;
    if (targetFullIdx < 0 || targetFullIdx >= activeSection.length) return;

    const reordered = [...activeSection];
    const [moved] = reordered.splice(fromFullIdx, 1);
    reordered.splice(targetFullIdx, 0, moved);
    await persistManifestSequence(reordered, false);
  };

  const openSequenceModal = () => {
    const initialDp = activeDpId || 'ALL';
    setSequenceModalDp(initialDp);
    const list = sortManifestsBySequence(
      manifests.filter(
        (m) =>
          isManifestActiveOnGmt6Date(m, todayGmt6) &&
          (initialDp === 'ALL' ? true : m.distribution_point_id === initialDp)
      )
    );
    setSequenceModalItems(list);
    setIsSequenceModalOpen(true);
  };

  const handleSequenceModalDpChange = (nextDp: string) => {
    setSequenceModalDp(nextDp);
    const list = sortManifestsBySequence(
      manifests.filter(
        (m) =>
          isManifestActiveOnGmt6Date(m, todayGmt6) &&
          (nextDp === 'ALL' ? true : m.distribution_point_id === nextDp)
      )
    );
    setSequenceModalItems(list);
  };

  const handleSeqModalDragEnd = () => {
    if (dragSeqModalItem.current === null || dragSeqModalOverItem.current === null) return;
    const fromIdx = dragSeqModalItem.current;
    const toIdx = dragSeqModalOverItem.current;
    dragSeqModalItem.current = null;
    dragSeqModalOverItem.current = null;
    if (fromIdx === toIdx) return;

    const updated = [...sequenceModalItems];
    const [moved] = updated.splice(fromIdx, 1);
    if (!moved) return;
    updated.splice(toIdx, 0, moved);
    setSequenceModalItems(updated);
  };

  const handleMoveSeqModalItem = (idx: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sequenceModalItems.length) return;
    const updated = [...sequenceModalItems];
    const [moved] = updated.splice(idx, 1);
    updated.splice(targetIdx, 0, moved);
    setSequenceModalItems(updated);
  };

  const handleSaveSequenceModal = async () => {
    const ok = await persistManifestSequence(sequenceModalItems, true);
    if (ok) setIsSequenceModalOpen(false);
  };

  // =========================================================================
  // CREATE / EDIT / SOFT DELETE / RESTORE / PERMANENT DELETE MANIFEST
  // =========================================================================
  const handleCreateManifest = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawTitle = title.trim();

    if (!activeDpId || activeDpId === 'ALL') {
      showNotice('err', 'Please select a specific Distribution Point at the top first.');
      return;
    }
    if (!manifestCode || !rawTitle || !validFrom || !validTo || !manifestType) {
      showNotice('err', 'Please fill in all required fields including Valid From & Valid To.');
      return;
    }
    if (validTo < validFrom) {
      showNotice('err', 'Valid To date cannot be earlier than Valid From date.');
      return;
    }

    const parsedTarget = Math.max(0, parseInt(targetTotal || '0', 10) || 0);

    setIsCreating(true);
    try {
      const res = await callApi('create_manifest', {
        manifest_code: manifestCode,
        title: rawTitle,
        valid_from: validFrom,
        valid_to: validTo,
        distribution_point_id: activeDpId,
        manifest_type: manifestType,
        target_total: parsedTarget,
      });

      const created = res.manifest;
      const autoAttachedCount = Number(res.auto_attached_count || 0);
      const dpName = selectedDpObj?.name || 'Distribution Point';

      setTitle('');
      setTargetTotal('');
      generateAutoCode(todayGmt6);
      await fetchInitialData(true);

      setSuccessPopup({
        title: 'Manifest Created Successfully!',
        subtitle:
          autoAttachedCount > 0
            ? `Saved as Active for ${dpName}${
                parsedTarget > 0 ? ` (Target: ${parsedTarget.toLocaleString()})` : ''
              } with ${autoAttachedCount} default product(s) auto-attached.`
            : `Saved as Active for ${dpName}${
                parsedTarget > 0 ? ` (Target: ${parsedTarget.toLocaleString()})` : ''
              }. Use "Items Builder" to assign warehouse products.`,
        highlight: `${created?.title || rawTitle} (${created?.manifest_code || manifestCode})`,
      });
    } catch (err: any) {
      showNotice('err', err?.message || 'Error creating manifest.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (manifest: any) => {
    setManifestToEdit(manifest);
    setEditTitle(manifest.title || '');
    setEditValidFrom(manifest.valid_from ? String(manifest.valid_from).split('T')[0] : todayGmt6);
    setEditValidTo(manifest.valid_to ? String(manifest.valid_to).split('T')[0] : todayGmt6);
    setEditSelectedDp(manifest.distribution_point_id || '');
    setEditManifestType(manifest.manifest_type || '');
    setEditTargetTotal(
      manifest.target_total && Number(manifest.target_total) > 0
        ? String(manifest.target_total)
        : ''
    );
    setEditStatus(
      manifest.status_override === 'force_inactive'
        ? 'Inactive'
        : manifest.status || (manifest.is_active ? 'Active' : 'Inactive')
    );
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manifestToEdit) return;

    const rawTitle = editTitle.trim();
    if (!rawTitle || !editSelectedDp || !editValidFrom || !editValidTo) {
      showNotice('err', 'All required fields must be filled.');
      return;
    }
    if (editValidTo < editValidFrom) {
      showNotice('err', 'Valid To date cannot be earlier than Valid From date.');
      return;
    }

    setIsSubmittingEdit(true);
    try {
      const parsedEditTarget = Math.max(0, parseInt(editTargetTotal || '0', 10) || 0);
      await callApi('edit_manifest', {
        id: manifestToEdit.id,
        title: rawTitle,
        valid_from: editValidFrom,
        valid_to: editValidTo,
        distribution_point_id: editSelectedDp,
        manifest_type: editManifestType || null,
        target_total: parsedEditTarget,
        status: editStatus,
      });

      setIsEditModalOpen(false);
      await fetchInitialData(true);

      setSuccessPopup({
        title: 'Manifest Updated Successfully!',
        subtitle: 'Validity dates, target, status, and DP settings have been saved.',
        highlight: rawTitle,
      });
    } catch (err: any) {
      showNotice('err', err?.message || 'Error updating manifest.');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const openProtectedDeleteModal = (manifest: any, mode: 'soft_trash' | 'permanent') => {
    setDeleteModalState({ mode, manifest });
    setDeleteMasterPwd('');
    setDeleteError('');
    setIsDeleting(false);
  };

  const handleConfirmProtectedDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteModalState) return;
    setDeleteError('');

    if (!deleteMasterPwd.trim()) {
      setDeleteError('Common Master Password is required.');
      return;
    }

    setIsDeleting(true);
    try {
      const { mode, manifest } = deleteModalState;
      const action = mode === 'permanent' ? 'permanent_delete_manifest' : 'delete_manifest';
      const res = await callApi(action, { id: manifest.id }, deleteMasterPwd);

      setDeleteModalState(null);
      setDeleteMasterPwd('');
      await fetchInitialData(true);

      setSuccessPopup({
        title:
          mode === 'permanent'
            ? 'Manifest Permanently Deleted'
            : 'Manifest Moved to Recycle Bin',
        subtitle: res.message || 'Operation completed safely.',
        highlight: manifest.title,
      });
    } catch (err: any) {
      setDeleteError(err?.message || 'Verification or delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreManifest = async (manifest: any) => {
    setRestoringId(manifest.id);
    try {
      const res = await callApi('restore_manifest', { id: manifest.id });
      await fetchInitialData(true);
      setSuccessPopup({
        title: 'Manifest Restored Successfully!',
        subtitle:
          res.message ||
          'The manifest is back in your active registry with all historical reports intact.',
        highlight: manifest.title,
      });
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to restore manifest.');
    } finally {
      setRestoringId(null);
    }
  };

  // =========================================================================
  // DETAILS & ITEMS BUILDER
  // =========================================================================
  const openDetailsView = async (manifest: any) => {
    setActiveManifest(manifest);
    setDetailsItems([]);
    setIsDetailsOpen(true);
    setIsLoadingDetails(true);
    try {
      const res = await fetch(
        `/api/dp/user-manifests?mode=details&manifestId=${encodeURIComponent(manifest.id)}`,
        { cache: 'no-store' }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load manifest items.');
      setDetailsItems(data.items || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to load details.');
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const openManifestBuilder = async (manifest: any) => {
    setActiveManifest(manifest);
    setIsBuilderOpen(true);
    setIsLoadingBuilder(true);
    setProductSearch('');
    setBagItems([]);
    try {
      const res = await fetch(
        `/api/dp/user-manifests?mode=builder&manifestId=${encodeURIComponent(manifest.id)}`,
        { cache: 'no-store' }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load items builder.');

      setAllProducts(data.products || []);
      setAllPackages(data.packages || []);
      setBagItems(data.bag_items || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to open items builder.');
    } finally {
      setIsLoadingBuilder(false);
    }
  };

  const persistBagSequence = async (orderedBag: any[], silent = false) => {
    if (!activeManifest || orderedBag.length === 0) return;
    setIsSavingBagOrder(true);
    try {
      const normalizedBag = orderedBag.map((item, idx) => ({
        ...item,
        sort_order: idx + 1,
      }));
      setBagItems(normalizedBag);

      const res = await callApi('save_bag_sequence', {
        manifest_id: activeManifest.id,
        ordered_db_ids: normalizedBag.map((i) => i.db_id).filter(Boolean),
      });
      if (Array.isArray(res.bag_items)) setBagItems(res.bag_items);

      if (!silent) {
        showNotice('ok', 'Product sequence saved! It will reflect in Daily Distribution Report.');
      }
    } catch (err: any) {
      showNotice('err', `Failed to save product sequence: ${err.message}`);
    } finally {
      setIsSavingBagOrder(false);
    }
  };

  const handleAddToBag = async (product: any) => {
    if (!activeManifest) return;
    if (bagItems.find((item) => item.product_id === product.id)) return;
    try {
      const res = await callApi('add_bag_item', {
        manifest_id: activeManifest.id,
        product_id: product.id,
      });
      if (Array.isArray(res.bag_items)) setBagItems(res.bag_items);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to add product.');
    }
  };

  const handleAddPackageToBag = async (pkg: any) => {
    if (!activeManifest) return;
    try {
      const res = await callApi('add_package_to_bag', {
        manifest_id: activeManifest.id,
        group_id: pkg.id,
      });
      if (Array.isArray(res.bag_items)) setBagItems(res.bag_items);
      const addedCount = Number(res.added_count || 0);
      if (addedCount > 0) {
        showNotice('ok', `Added ${addedCount} product(s) from "${pkg.group_name}".`);
      } else {
        showNotice('err', 'All products in this package are already in the manifest.');
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to add package.');
    }
  };

  const handleRemoveFromBag = async (db_id: string) => {
    if (!activeManifest) return;
    try {
      const res = await callApi('remove_bag_item', {
        manifest_id: activeManifest.id,
        db_id,
      });
      if (Array.isArray(res.bag_items)) {
        setBagItems(res.bag_items);
      } else {
        setBagItems((prev) => prev.filter((i) => i.db_id !== db_id));
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to remove item.');
    }
  };

  const handleUpdateQty = async (db_id: string, newQty: string) => {
    if (!activeManifest) return;
    const val = newQty === '' ? 0 : Math.max(0, parseInt(newQty, 10) || 0);
    setBagItems((prev) =>
      prev.map((item) => (item.db_id === db_id ? { ...item, target_qty: val } : item))
    );
    try {
      await callApi('update_bag_item_qty', {
        manifest_id: activeManifest.id,
        db_id,
        target_qty: val,
      });
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update target quantity.');
    }
  };

  const handleBagSort = async () => {
    if (dragBagItem.current === null || dragBagOverItem.current === null) return;
    const fromIdx = dragBagItem.current;
    const toIdx = dragBagOverItem.current;
    dragBagItem.current = null;
    dragBagOverItem.current = null;
    if (fromIdx === toIdx) return;

    const next = [...bagItems];
    const [moved] = next.splice(fromIdx, 1);
    if (!moved) return;
    next.splice(toIdx, 0, moved);
    await persistBagSequence(next);
  };

  const handleMoveBagItem = async (idx: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= bagItems.length) return;
    const next = [...bagItems];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    await persistBagSequence(next);
  };

  const handleCloseBuilder = async () => {
    const needsNormalization = bagItems.some((item, idx) => Number(item.sort_order) !== idx + 1);
    if (needsNormalization && bagItems.length > 0) {
      await persistBagSequence(bagItems, true);
    }
    setIsBuilderOpen(false);
    await fetchInitialData(true);
  };

  // =========================================================================
  // STYLED EXCEL & PDF EXPORTS
  // =========================================================================
  const handleExportExcel = async () => {
    if (filteredData.length === 0) return;
    setExportingExcel(true);
    try {
      const [year, monthNum] = filterMonth ? filterMonth.split('-') : ['', ''];
      const monthName = filterMonth
        ? new Date(Date.UTC(parseInt(year, 10), parseInt(monthNum, 10) - 1, 1)).toLocaleString(
            'en-GB',
            { month: 'long', timeZone: 'UTC' }
          )
        : 'All Time';
      const displayYear = filterMonth ? year : 'All';
      const dpLabel =
        !activeDpId || activeDpId === 'ALL'
          ? 'All Assigned DPs'
          : selectedDpObj?.name || 'Selected DP';

      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'period', header: 'Period', width: 15, align: 'center' },
        { key: 'title', header: 'Manifest Title', width: 36, align: 'left' },
        { key: 'type', header: 'Type', width: 18, align: 'center' },
        { key: 'dp', header: 'Target DP', width: 24, align: 'left' },
        {
          key: 'm_target',
          header: 'Manifest Target (HH)',
          width: 18,
          align: 'right',
          numFmt: '#,##0',
        },
        { key: 'validity', header: 'Validity', width: 24, align: 'center' },
        { key: 'status', header: 'Status', width: 12, align: 'center' },
        { key: 'item_name', header: 'Item Name', width: 28, align: 'left' },
        { key: 'item_target', header: 'Item Target Qty', width: 16, align: 'right' },
        { key: 'achieved', header: 'Achievement', width: 15, align: 'right', numFmt: '#,##0' },
        { key: 'remaining', header: 'Remaining', width: 14, align: 'right' },
        { key: 'pct', header: 'Achievement %', width: 15, align: 'center' },
      ];

      const rows: Record<string, any>[] = [];
      let sl = 1;

      filteredData.forEach((m) => {
        const statusInfo = getManifestDisplayStatus(m, todayGmt6);
        const manifestTarget = Number(m.target_total) || 0;
        const validityStr = `${formatShortPrettyDate(m.valid_from)} → ${formatShortPrettyDate(
          m.valid_to
        )}`;

        if (m.manifest_items && m.manifest_items.length > 0) {
          m.manifest_items.forEach((mi: any) => {
            const target = Number(mi.target_qty) || 0;
            const achievement = Number(mi.distributed_qty) || 0;
            const remaining = target === 0 ? 'Open' : Math.max(0, target - achievement);
            const percentage =
              target === 0 ? 'N/A' : `${((achievement / target) * 100).toFixed(1)}%`;

            rows.push({
              sl: sl++,
              period: `${monthName} ${displayYear}`,
              title: m.title,
              type: m.manifest_type || '-',
              dp: m.distribution_points?.name || 'Unassigned',
              m_target: manifestTarget > 0 ? manifestTarget : 0,
              validity: validityStr,
              status: statusInfo.label,
              item_name: mi.products?.name || 'Unknown',
              item_target: target === 0 ? 'Open' : target,
              achieved: achievement,
              remaining,
              pct: percentage,
            });
          });
        } else {
          rows.push({
            sl: sl++,
            period: `${monthName} ${displayYear}`,
            title: m.title,
            type: m.manifest_type || '-',
            dp: m.distribution_points?.name || 'Unassigned',
            m_target: manifestTarget > 0 ? manifestTarget : 0,
            validity: validityStr,
            status: statusInfo.label,
            item_name: 'No Items Assigned',
            item_target: '-',
            achieved: 0,
            remaining: '-',
            pct: '-',
          });
        }
      });

      await exportStyledExcelWorkbook(`Manifest_Items_${monthName}_${displayYear}.xlsx`, [
        {
          sheetName: 'Manifest Items',
          title: `Manifest Target & Items Report — ${dpLabel}`,
          subtitle: `Period: ${monthName} ${displayYear}  |  Generated (GMT+6): ${getGmt6NowDisplay()}  |  Rows: ${rows.length}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    const doc = new jsPDF('landscape');
    const [year, monthNum] = filterMonth ? filterMonth.split('-') : ['', ''];
    const monthName = filterMonth
      ? new Date(Date.UTC(parseInt(year, 10), parseInt(monthNum, 10) - 1, 1)).toLocaleString(
          'en-GB',
          { month: 'long', timeZone: 'UTC' }
        )
      : 'All Time';
    const displayYear = filterMonth ? year : 'All';
    const dpName =
      !activeDpId || activeDpId === 'ALL' ? 'All Assigned DPs' : selectedDpObj?.name || '';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`Manifest Target & Achievement Report - ${dpName}`, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Period: ${monthName} ${displayYear}   |   Generated: ${getGmt6NowDisplay()}`, 14, 21);

    const tableColumn = [
      'Month',
      'Year',
      'Manifest Title',
      'Target DP',
      'HH Target',
      'Item Name',
      'Item Target',
      'Achieved',
      'Rem.',
    ];
    const tableRows: any[] = [];

    filteredData.forEach((m) => {
      const mTarget = Number(m.target_total) > 0 ? Number(m.target_total) : '-';
      if (m.manifest_items && m.manifest_items.length > 0) {
        m.manifest_items.forEach((mi: any) => {
          const target = mi.target_qty || 0;
          const achievement = mi.distributed_qty || 0;
          const remaining = target === 0 ? 'Open' : target - achievement;
          tableRows.push([
            monthName,
            displayYear,
            m.title,
            m.distribution_points?.name || 'N/A',
            mTarget,
            mi.products?.name || 'Unknown',
            target === 0 ? 'Open' : target,
            achievement,
            remaining,
          ]);
        });
      } else {
        tableRows.push([
          monthName,
          displayYear,
          m.title,
          m.distribution_points?.name || 'N/A',
          mTarget,
          'No Items Assigned',
          '-',
          '-',
          '-',
        ]);
      }
    });

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 3, overflow: 'linebreak', textColor: [30, 41, 59] },
      headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255] },
      columnStyles: {
        2: { cellWidth: 48 },
        4: { halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 44 },
        6: { halign: 'center', fontStyle: 'bold' },
        7: { halign: 'center', textColor: [5, 150, 105], fontStyle: 'bold' },
        8: { halign: 'center' },
      },
    });
    doc.save(`Manifest_Report_${monthName}_${displayYear}.pdf`);
  };

  const activeManifestTypes = manifestTypes.filter((t) => t.is_active !== false);
  const filteredProducts = allProducts.filter(
    (p) =>
      (p.name || '').toLowerCase().includes(productSearch.toLowerCase()) ||
      (p.code || '').toLowerCase().includes(productSearch.toLowerCase())
  );

  const isSpecificDpSelected = Boolean(activeDpId && activeDpId !== 'ALL');

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {/* Floating Gradient Toast */}
      {notice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              notice.type === 'err'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'err' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sporty Dark Gradient Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <ClipboardList size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Manifest Management
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                Create manifests, assign warehouse products &amp; safe Recycle Bin protection (GMT+6)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {todayGmt6 && (
              <span className="text-xs font-extrabold px-3 py-1.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/40">
                📅 {formatPrettyGmt6Date(todayGmt6)}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowRecycleBin((v) => !v)}
              className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-xl border transition cursor-pointer ${
                showRecycleBin
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'bg-white/10 hover:bg-white/20 text-rose-200 border-rose-400/30'
              }`}
              title="View deleted manifests and restore anytime"
            >
              <Trash2 size={13} />
              <span>Recycle Bin ({filteredTrashed.length})</span>
            </button>
            <span className="hidden md:inline-block text-xs font-bold px-3 py-1.5 rounded-full bg-white/10 text-indigo-100 border border-white/15">
              👤 {authUserName}
            </span>
            <Link
              href="/distribution/report"
              className="text-xs font-black px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm transition-colors whitespace-nowrap"
            >
              📝 Daily Distribution Report
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-[1620px] mx-auto p-3.5 sm:p-5 space-y-5">
        {!isLoading && noDpAssigned ? (
          <div className="bg-white border-2 border-dashed border-rose-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
            <p className="text-3xl">🔒</p>
            <h2 className="text-base font-black text-slate-900">
              No Distribution Point Assigned to Your Account
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Please contact your administrator to assign your Distribution Point(s) before managing
              manifests.
            </p>
          </div>
        ) : (
          <>
            {/* UNIFIED SINGLE DP SELECTOR BAR */}
            <div className="bg-white border-2 border-indigo-300 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center text-lg shadow-xs shrink-0">
                  📍
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-slate-900 leading-tight">
                    Selected Distribution Point (Create &amp; Filter)
                  </h2>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    Choose your DP once here — new manifests &amp; the list below will follow this
                    selection
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                <select
                  value={activeDpId}
                  onChange={(e) => setActiveDpId(e.target.value)}
                  disabled={distributionPoints.length === 0}
                  className="w-full md:w-[340px] px-3.5 py-2.5 bg-indigo-50/60 border-2 border-indigo-400 rounded-2xl text-sm font-black text-slate-900 outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
                >
                  {distributionPoints.length > 1 && (
                    <option value="ALL">
                      All Assigned DPs ({distributionPoints.length}) — View Only
                    </option>
                  )}
                  {distributionPoints.map((dp) => (
                    <option key={dp.id} value={dp.id}>
                      {dp.name} {dp.code ? `(${dp.code})` : ''}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5 text-[11px] font-black shrink-0">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200">
                    {activeSection.length} Active
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    {inactiveSection.length} Inactive
                  </span>
                </div>
              </div>
            </div>

            {/* CREATE NEW MANIFEST CARD */}
            <div className="bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/90 p-4 sm:p-5 rounded-2xl border-2 border-indigo-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-indigo-200/70">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base md:text-lg font-black text-indigo-950 flex items-center gap-1.5">
                    <Plus size={18} className="text-indigo-600" />
                    <span>Create New Manifest</span>
                  </h2>
                  {selectedDpObj ? (
                    <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white shadow-2xs">
                      For: {selectedDpObj.name}
                    </span>
                  ) : (
                    <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                      Select a specific DP above to create
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono font-black px-3 py-1 rounded-xl bg-white border border-indigo-200 text-indigo-700">
                  {manifestCode}
                </span>
              </div>

              <form onSubmit={handleCreateManifest} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                  <div className="md:col-span-8">
                    <label className="block text-[10.5px] font-black text-indigo-950 uppercase tracking-wider mb-1.5">
                      Manifest Title *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      placeholder="e.g. Camp-04_Ext_LPGREP_2026"
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-2xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 shadow-2xs"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-[10.5px] font-black text-indigo-950 uppercase tracking-wider mb-1.5">
                      Manifest Type *
                    </label>
                    <select
                      value={manifestType}
                      onChange={(e) => setManifestType(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-2xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
                    >
                      {activeManifestTypes.length === 0 && (
                        <option value="">-- No Active Types --</option>
                      )}
                      {activeManifestTypes.map((type) => (
                        <option key={type.id} value={type.name}>
                          {type.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <SportyDatePicker
                    label="Valid From (Begin Date • GMT+6)"
                    value={validFrom}
                    onChange={(d) => {
                      setValidFrom(d);
                      if (validTo && d > validTo) setValidTo(d);
                    }}
                    required
                  />
                  <SportyDatePicker
                    label="Valid To (End Date • GMT+6)"
                    value={validTo}
                    onChange={(d) => {
                      setValidTo(d);
                      if (validFrom && d < validFrom) setValidFrom(d);
                    }}
                    align="right"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                  <div className="md:col-span-7">
                    <label className="block text-[10.5px] font-black text-indigo-950 uppercase tracking-wider mb-1.5">
                      Target Beneficiaries (Total HH — Optional)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={targetTotal}
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={preventArrowKeyStep}
                      onChange={(e) => setTargetTotal(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="e.g. 1200"
                      className={`w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-2xl text-sm text-slate-900 font-black outline-none focus:border-indigo-600 shadow-2xs ${NO_SPINNER_CLS}`}
                    />
                  </div>

                  <div className="md:col-span-5">
                    <button
                      type="submit"
                      disabled={
                        isCreating || activeManifestTypes.length === 0 || !isSpecificDpSelected
                      }
                      className="w-full py-2.5 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-black text-sm shadow-md transition-all disabled:opacity-45 whitespace-nowrap h-[46px] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isCreating ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>Creating...</span>
                        </>
                      ) : (
                        <>
                          <Plus size={16} />
                          <span>Create Manifest</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            </div>

            {/* SECONDARY FILTER & EXPORT BAR */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row justify-between gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">
                    Filter by Month
                  </label>
                  <input
                    type="month"
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">
                    Filter by Type
                  </label>
                  <select
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="ALL">All Types</option>
                    {manifestTypes.map((type) => (
                      <option key={type.id} value={type.name}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">
                    Search Manifest / Product
                  </label>
                  <div className="relative">
                    <Search
                      size={13}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      placeholder="Type title, code or product..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-end justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fetchInitialData(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl hover:bg-slate-200 cursor-pointer"
                >
                  <RefreshCw size={13} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={filteredData.length === 0 || exportingExcel}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-xl hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                >
                  <FileSpreadsheet size={14} />
                  <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  disabled={filteredData.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl hover:bg-rose-100 disabled:opacity-40 cursor-pointer"
                >
                  <FileText size={14} />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            {/* SECTION 1: ACTIVE & VALID MANIFESTS */}
            <div className="bg-white rounded-2xl border-2 border-emerald-200 shadow-sm overflow-hidden">
              <div className="bg-gradient-to-r from-emerald-50 via-emerald-100/70 to-teal-50 px-4 py-3.5 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-200/80 shrink-0" />
                  <h3 className="font-black text-emerald-950 text-sm uppercase tracking-wide">
                    Active &amp; Valid Manifests
                  </h3>
                  <span className="bg-emerald-600 text-white text-xs font-black px-2.5 py-0.5 rounded-full">
                    {activeSection.length}
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-800 bg-white/80 px-2.5 py-0.5 rounded-full border border-emerald-200 hidden md:inline">
                    Drag ≡ or use ▲▼ to reorder sequence
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isSavingManifestOrder && (
                    <span className="text-[11px] font-bold text-emerald-800 animate-pulse">
                      Saving...
                    </span>
                  )}

                  <div className="inline-flex items-center bg-white border border-emerald-200 rounded-lg p-0.5 text-[11px] font-bold">
                    {[
                      { label: 'All', val: 0 },
                      { label: '10', val: 10 },
                      { label: '5', val: 5 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setActivePageSize(opt.val)}
                        className={`px-2 py-1 rounded-md transition cursor-pointer ${
                          activePageSize === opt.val
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-emerald-900 hover:bg-emerald-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={openSequenceModal}
                    disabled={
                      manifests.filter((m) => isManifestActiveOnGmt6Date(m, todayGmt6)).length < 2
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-emerald-900 border border-emerald-300 text-xs font-extrabold rounded-lg hover:bg-emerald-600 hover:text-white transition-colors shadow-2xs disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUpDown size={13} />
                    <span>Arrange Sequence</span>
                  </button>
                </div>
              </div>

              <div
                className="p-3 sm:p-4 space-y-2.5 bg-slate-50/50"
                onDragOver={(e) => e.preventDefault()}
              >
                {isLoading ? (
                  <div className="p-10 flex flex-col items-center justify-center gap-2 text-slate-500">
                    <Loader2 size={24} className="animate-spin text-emerald-600" />
                    <span className="text-xs font-bold">Loading active manifests...</span>
                  </div>
                ) : paginatedActive.length === 0 ? (
                  <div className="p-10 text-center text-sm font-bold text-emerald-800/70 bg-white rounded-xl border border-dashed border-emerald-200">
                    No active manifests found for this selection.
                  </div>
                ) : (
                  paginatedActive.map((manifest, localIdx) => {
                    const globalIdx =
                      (activePageSize > 0 ? (safeActivePage - 1) * activePageSize : 0) + localIdx;
                    const streamLbl = detectStreamLabel(manifest);
                    const isLpg = streamLbl === 'LPG';
                    const itemCount = manifest.manifest_items?.length || 0;
                    const submittedCount = Number(manifest.submitted_report_count) || 0;
                    const dpName = manifest.distribution_points?.name || 'Unassigned';
                    const dpCode = manifest.distribution_points?.code || '';
                    const mTarget = Number(manifest.target_total) || 0;
                    const mDelivered = Number(manifest.delivered_count) || 0;

                    return (
                      <div
                        key={manifest.id}
                        draggable
                        onDragStart={() => {
                          dragActiveManifestItem.current = localIdx;
                        }}
                        onDragEnter={() => {
                          dragActiveManifestOverItem.current = localIdx;
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDragEnd={handleActiveManifestDragEnd}
                        className={`bg-white rounded-xl border border-slate-200 hover:border-emerald-400 shadow-2xs hover:shadow-sm transition-all p-3 sm:p-3.5 border-l-4 cursor-move group ${
                          isLpg ? 'border-l-indigo-500' : 'border-l-emerald-500'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 pt-0.5 shrink-0">
                              <span
                                className="text-slate-300 group-hover:text-emerald-600 text-lg leading-none select-none"
                                title="Drag to reorder"
                              >
                                ≡
                              </span>
                              <span className="text-[11px] font-black bg-emerald-50 text-emerald-900 border border-emerald-200 px-2 py-0.5 rounded-md min-w-[30px] text-center">
                                #{globalIdx + 1}
                              </span>
                              <div className="flex flex-col">
                                <button
                                  type="button"
                                  onClick={() => handleMoveActiveManifest(localIdx, 'up')}
                                  disabled={globalIdx === 0 || isSavingManifestOrder}
                                  className="text-[9px] leading-none px-1 py-0.5 text-slate-400 hover:text-emerald-800 hover:bg-emerald-100 rounded disabled:opacity-25 cursor-pointer"
                                  title="Move Up"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveActiveManifest(localIdx, 'down')}
                                  disabled={
                                    globalIdx === activeSection.length - 1 || isSavingManifestOrder
                                  }
                                  className="text-[9px] leading-none px-1 py-0.5 text-slate-400 hover:text-emerald-800 hover:bg-emerald-100 rounded disabled:opacity-25 cursor-pointer"
                                  title="Move Down"
                                >
                                  ▼
                                </button>
                              </div>
                            </div>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <h4 className="font-extrabold text-slate-900 text-sm leading-snug break-words">
                                {manifest.title}
                              </h4>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[11px]">
                                <span
                                  className={`text-[9px] font-black px-2 py-0.5 rounded-md text-white ${
                                    isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                  }`}
                                >
                                  {streamLbl}
                                </span>
                                {manifest.manifest_type && (
                                  <span className="font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                                    {manifest.manifest_type}
                                  </span>
                                )}
                                <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                  {itemCount} product{itemCount === 1 ? '' : 's'}
                                </span>
                                {submittedCount > 0 && (
                                  <span className="font-extrabold text-teal-900 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                                    📊 {submittedCount} report line{submittedCount === 1 ? '' : 's'}
                                  </span>
                                )}
                                {mTarget > 0 && (
                                  <span className="inline-flex items-center gap-1 font-extrabold text-purple-900 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                                    <span>🎯</span>
                                    <span>
                                      {mDelivered > 0
                                        ? `${mDelivered.toLocaleString()} / ${mTarget.toLocaleString()} HH`
                                        : `Target: ${mTarget.toLocaleString()} HH`}
                                    </span>
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1 font-bold text-slate-700 bg-sky-50/80 px-2 py-0.5 rounded-md border border-sky-200/80">
                                  <span>📍</span>
                                  <span>{dpName}</span>
                                  {dpCode && (
                                    <span className="text-[10px] font-mono text-sky-700">
                                      ({dpCode})
                                    </span>
                                  )}
                                </span>
                                <span className="inline-flex items-center gap-1 font-bold text-amber-950 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                  <span>📅</span>
                                  <span>
                                    {formatShortPrettyDate(manifest.valid_from)} →{' '}
                                    {formatShortPrettyDate(manifest.valid_to)}
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                            <button
                              type="button"
                              onClick={() => openDetailsView(manifest)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-lg hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                              <Eye size={13} />
                              <span>Details</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openManifestBuilder(manifest)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-black transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Layers size={13} />
                              <span>Items Builder</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(manifest)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openProtectedDeleteModal(manifest, 'soft_trash')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg hover:bg-rose-100 transition-colors cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>Del</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {activePageSize > 0 && activeSection.length > activePageSize && (
                <div className="flex justify-between items-center p-3 bg-emerald-50/50 border-t border-emerald-200">
                  <span className="text-xs font-bold text-emerald-900 ml-1">
                    Page {safeActivePage} of {totalActivePages} (Showing {paginatedActive.length} of{' '}
                    {activeSection.length})
                  </span>
                  <div className="flex gap-2 mr-1">
                    <button
                      type="button"
                      onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                      disabled={safeActivePage === 1}
                      className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePage((p) => Math.min(totalActivePages, p + 1))}
                      disabled={safeActivePage === totalActivePages}
                      className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 2: EXPIRED, HOLD & INACTIVE MANIFESTS */}
            <div className="bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
              <div className="bg-slate-100 px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <h3 className="font-black text-slate-800 text-sm uppercase tracking-wide flex items-center gap-2">
                  <span>⏸️</span> Expired, Hold &amp; Inactive Manifests
                </h3>
                <span className="bg-slate-600 text-white text-xs font-black px-2.5 py-0.5 rounded-full">
                  {inactiveSection.length}
                </span>
              </div>

              <div className="p-3 sm:p-4 space-y-2.5 bg-slate-50/40">
                {isLoading ? (
                  <div className="p-10 text-center text-xs font-bold text-slate-500">
                    Loading inactive manifests...
                  </div>
                ) : paginatedInactive.length === 0 ? (
                  <div className="p-8 text-center text-sm font-bold text-slate-500 bg-white rounded-xl border border-dashed border-slate-200">
                    No inactive or expired manifests found.
                  </div>
                ) : (
                  paginatedInactive.map((manifest) => {
                    const statusInfo = getManifestDisplayStatus(manifest, todayGmt6);
                    const dpName = manifest.distribution_points?.name || 'Unassigned';
                    const dpCode = manifest.distribution_points?.code || '';
                    const mTarget = Number(manifest.target_total) || 0;
                    const submittedCount = Number(manifest.submitted_report_count) || 0;

                    return (
                      <div
                        key={manifest.id}
                        className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 shadow-2xs p-3 sm:p-3.5 border-l-4 border-l-slate-400 transition-colors"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-bold text-slate-800 text-sm leading-snug break-words">
                                {manifest.title}
                              </h4>
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${statusInfo.cls}`}
                              >
                                {statusInfo.label}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[11px]">
                              {manifest.manifest_type && (
                                <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                  {manifest.manifest_type}
                                </span>
                              )}
                              {submittedCount > 0 && (
                                <span className="font-extrabold text-teal-900 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                                  📊 {submittedCount} report line{submittedCount === 1 ? '' : 's'}
                                </span>
                              )}
                              {mTarget > 0 && (
                                <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                  🎯 Target: {mTarget.toLocaleString()} HH
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200">
                                <span>📍</span>
                                <span>{dpName}</span>
                                {dpCode && (
                                  <span className="text-[10px] font-mono text-slate-500">
                                    ({dpCode})
                                  </span>
                                )}
                              </span>
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200">
                                <span>📅</span>
                                <span>
                                  {formatShortPrettyDate(manifest.valid_from)} →{' '}
                                  {formatShortPrettyDate(manifest.valid_to)}
                                </span>
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                            <button
                              type="button"
                              onClick={() => openDetailsView(manifest)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg hover:bg-slate-200 cursor-pointer"
                            >
                              <Eye size={13} />
                              <span>Details</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(manifest)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold rounded-lg hover:bg-amber-100 cursor-pointer"
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openProtectedDeleteModal(manifest, 'soft_trash')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>Del</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {inactiveSection.length > INACTIVE_PER_PAGE && (
                <div className="flex justify-between items-center p-3 bg-slate-50 border-t border-slate-200">
                  <span className="text-xs font-bold text-slate-600 ml-1">
                    Page {safeInactivePage} of {totalInactivePages}
                  </span>
                  <div className="flex gap-2 mr-1">
                    <button
                      type="button"
                      onClick={() => setInactivePage((p) => Math.max(1, p - 1))}
                      disabled={safeInactivePage === 1}
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setInactivePage((p) => Math.min(totalInactivePages, p + 1))}
                      disabled={safeInactivePage === totalInactivePages}
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 3: RECYCLE BIN (SOFT-DELETED MANIFESTS WITH 1-CLICK RECOVERY) */}
            {(showRecycleBin || filteredTrashed.length > 0) && (
              <div className="bg-white rounded-2xl border-2 border-rose-200 shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowRecycleBin((v) => !v)}
                  className="w-full bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 px-4 py-3.5 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Trash2 size={16} className="text-rose-600" />
                    <h3 className="font-black text-rose-950 text-sm uppercase tracking-wide">
                      Recycle Bin — Deleted Manifests &amp; Recovery
                    </h3>
                    <span className="bg-rose-600 text-white text-xs font-black px-2.5 py-0.5 rounded-full">
                      {filteredTrashed.length}
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-rose-700">
                    {showRecycleBin ? 'Hide ▲' : 'Open Recycle Bin ▼'}
                  </span>
                </button>

                {showRecycleBin && (
                  <div className="p-3 sm:p-4 space-y-2.5 bg-rose-50/20">
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-950 flex items-start gap-2">
                      <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Manifests in Recycle Bin are hidden from Daily Report entry, while all
                        previously submitted reports stay 100% intact. Click{' '}
                        <strong>Restore</strong> to recover anytime. Permanent delete is blocked
                        if a manifest has submitted distribution reports.
                      </span>
                    </div>

                    {filteredTrashed.length === 0 ? (
                      <div className="p-8 text-center text-sm font-bold text-slate-400 bg-white rounded-xl border border-dashed border-rose-200">
                        Recycle Bin is empty.
                      </div>
                    ) : (
                      filteredTrashed.map((manifest) => {
                        const submittedCount = Number(manifest.submitted_report_count) || 0;
                        const dpName = manifest.distribution_points?.name || 'Unassigned';
                        const isRestoring = restoringId === manifest.id;

                        return (
                          <div
                            key={manifest.id}
                            className="bg-white rounded-xl border border-rose-200 p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                                  IN RECYCLE BIN
                                </span>
                                <h4 className="font-extrabold text-slate-900 text-sm break-words">
                                  {manifest.title}
                                </h4>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600">
                                <span className="font-bold text-slate-700">📍 {dpName}</span>
                                <span>
                                  Deleted by: <strong>{manifest.deleted_by || 'User'}</strong> at{' '}
                                  <strong>{formatGmt6Timestamp(manifest.deleted_at)}</strong>
                                </span>
                                {submittedCount > 0 ? (
                                  <span className="font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                    🔒 Protected: {submittedCount} submitted report line(s)
                                  </span>
                                ) : (
                                  <span className="font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                                    0 submitted reports
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isRestoring}
                                onClick={() => handleRestoreManifest(manifest)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer"
                              >
                                {isRestoring ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <RotateCcw size={13} />
                                )}
                                <span>{isRestoring ? 'Restoring...' : 'Restore'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={submittedCount > 0}
                                onClick={() => openProtectedDeleteModal(manifest, 'permanent')}
                                title={
                                  submittedCount > 0
                                    ? 'Cannot permanently delete because submitted distribution reports exist.'
                                    : 'Permanently delete manifest (Master Password required)'
                                }
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-extrabold disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                              >
                                <Trash2 size={13} />
                                <span>
                                  {submittedCount > 0 ? 'Locked (Has Reports)' : 'Delete Forever'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ARRANGE MANIFEST SEQUENCE MODAL */}
      {isSequenceModalOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isSavingManifestOrder && setIsSequenceModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-emerald-200 bg-emerald-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-lg text-emerald-950">⇅ Arrange Manifest Sequence</h3>
                <p className="text-xs text-emerald-800 font-semibold mt-0.5">
                  Drag &amp; drop or use arrows to set the exact order shown on Daily Distribution
                  Report
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSequenceModalOpen(false)}
                className="p-1.5 bg-white border border-emerald-200 text-emerald-700 rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <label className="text-xs font-black text-slate-600 uppercase">
                Filter by Assigned DP:
              </label>
              <select
                value={sequenceModalDp}
                onChange={(e) => handleSequenceModalDpChange(e.target.value)}
                className="sm:w-72 px-3 py-2 bg-white border-2 border-emerald-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">All Assigned DPs</option>
                {distributionPoints.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name}
                  </option>
                ))}
              </select>
            </div>

            <div
              className="flex-1 overflow-y-auto p-4 space-y-2 bg-slate-50/50"
              onDragOver={(e) => e.preventDefault()}
            >
              {sequenceModalItems.length === 0 ? (
                <div className="text-center py-10 text-sm font-bold text-slate-400">
                  No active manifests found for this DP.
                </div>
              ) : (
                sequenceModalItems.map((m, idx) => (
                  <div
                    key={m.id}
                    draggable
                    onDragStart={() => {
                      dragSeqModalItem.current = idx;
                    }}
                    onDragEnter={() => {
                      dragSeqModalOverItem.current = idx;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnd={handleSeqModalDragEnd}
                    className="flex items-center justify-between gap-3 p-3 bg-white border-2 border-slate-200 hover:border-emerald-400 rounded-xl shadow-2xs cursor-move group transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="text-slate-400 group-hover:text-emerald-700 text-xl select-none">
                        ≡
                      </span>
                      <span className="text-xs font-black bg-emerald-100 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-lg shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 text-sm truncate">{m.title}</p>
                        <p className="text-[10px] font-bold text-slate-500 truncate">
                          {m.distribution_points?.name || 'Unassigned'} •{' '}
                          <span className="text-indigo-700">{m.manifest_type || '-'}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveSeqModalItem(idx, 'up')}
                        disabled={idx === 0}
                        className="px-2 py-1 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-900 rounded-lg text-xs font-black disabled:opacity-30 cursor-pointer"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSeqModalItem(idx, 'down')}
                        disabled={idx === sequenceModalItems.length - 1}
                        className="px-2 py-1 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-900 rounded-lg text-xs font-black disabled:opacity-30 cursor-pointer"
                      >
                        ▼
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsSequenceModalOpen(false)}
                disabled={isSavingManifestOrder}
                className="px-5 py-2.5 bg-white border border-slate-300 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSequenceModal}
                disabled={isSavingManifestOrder || sequenceModalItems.length === 0}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isSavingManifestOrder ? 'Saving...' : '✓ Save Sequence'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MANIFEST MODAL */}
      {isEditModalOpen && manifestToEdit && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => !isSubmittingEdit && setIsEditModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-lg text-slate-900">Edit Manifest</h3>
                <p className="text-xs text-indigo-600 font-mono mt-0.5 font-bold">
                  {manifestToEdit.manifest_code || manifestToEdit.id.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 bg-white border border-slate-200 text-slate-500 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-black text-indigo-950 uppercase mb-1">
                  Manifest Title *
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black text-indigo-950 uppercase mb-1">
                    Type
                  </label>
                  <select
                    value={editManifestType}
                    onChange={(e) => setEditManifestType(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 cursor-pointer"
                  >
                    {editManifestType &&
                      !activeManifestTypes.some((t) => t.name === editManifestType) && (
                        <option value={editManifestType}>{editManifestType} (Legacy)</option>
                      )}
                    {activeManifestTypes.map((type) => (
                      <option key={type.id} value={type.name}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-indigo-950 uppercase mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 cursor-pointer"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black text-indigo-950 uppercase mb-1">
                    Assigned Distribution Point *
                  </label>
                  <select
                    value={editSelectedDp}
                    onChange={(e) => setEditSelectedDp(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 cursor-pointer"
                  >
                    <option value="">-- Select DP --</option>
                    {distributionPoints.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-indigo-950 uppercase mb-1">
                    Target (Total HH)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={editTargetTotal}
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={preventArrowKeyStep}
                    onChange={(e) => setEditTargetTotal(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="e.g. 1200"
                    className={`w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-black outline-none focus:border-indigo-600 ${NO_SPINNER_CLS}`}
                  />
                </div>
              </div>

              <div className="space-y-3">
                <SportyDatePicker
                  label="Valid From (Begin Date • GMT+6)"
                  value={editValidFrom}
                  onChange={setEditValidFrom}
                  compact
                  required
                />
                <SportyDatePicker
                  label="Valid To (End Date • GMT+6)"
                  value={editValidTo}
                  onChange={setEditValidTo}
                  compact
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingEdit}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3 rounded-xl text-sm shadow-md transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingEdit ? 'Saving Changes...' : '✓ Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DETAILS MODAL */}
      {isDetailsOpen && activeManifest && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => setIsDetailsOpen(false)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-lg text-slate-900">{activeManifest.title}</h3>
                <p className="text-xs text-indigo-600 font-mono mt-0.5 font-bold">
                  {activeManifest.manifest_code || activeManifest.id.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                className="p-1.5 bg-white border border-slate-200 text-slate-500 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50">
              <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-2 md:grid-cols-5 gap-4 shadow-2xs">
                <div>
                  <p className="text-[10px] font-black text-slate-500 uppercase">Target DP</p>
                  <p className="font-bold text-slate-900 text-sm">
                    {activeManifest.distribution_points?.name || 'Unassigned'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-500 uppercase">Type</p>
                  <p className="font-bold text-slate-900 text-sm">
                    {activeManifest.manifest_type || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-500 uppercase">
                    Manifest Target
                  </p>
                  <p className="font-black text-purple-800 text-sm">
                    {Number(activeManifest.target_total) > 0
                      ? `${Number(activeManifest.target_total).toLocaleString()} HH`
                      : 'Not set'}
                  </p>
                  {Number(activeManifest.delivered_count) > 0 && (
                    <p className="text-[10px] font-bold text-emerald-700">
                      Delivered: {Number(activeManifest.delivered_count).toLocaleString()} • Pend:{' '}
                      {Number(activeManifest.pending_count || 0).toLocaleString()}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-500 uppercase">Validity</p>
                  <p className="font-bold text-slate-900 text-xs">
                    {formatShortPrettyDate(activeManifest.valid_from)} →{' '}
                    {formatShortPrettyDate(activeManifest.valid_to)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-500 uppercase">Status</p>
                  {(() => {
                    const st = getManifestDisplayStatus(activeManifest, todayGmt6);
                    return (
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full border inline-block mt-0.5 ${st.cls}`}
                      >
                        {st.label}
                      </span>
                    );
                  })()}
                </div>
              </div>

              {isLoadingDetails ? (
                <div className="text-center py-10 text-slate-500 font-bold text-xs flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin text-indigo-600" /> Loading manifest
                  items...
                </div>
              ) : detailsItems.length === 0 ? (
                <div className="text-center py-10 text-slate-500 font-bold text-sm">
                  No products assigned to this manifest yet.
                </div>
              ) : (
                detailsItems.map((item, idx) => {
                  const isTargetless = !item.target_qty || item.target_qty === 0;
                  const progress = isTargetless
                    ? 0
                    : Math.min(100, ((item.distributed_qty || 0) / item.target_qty) * 100);

                  return (
                    <div
                      key={item.id || idx}
                      className="border border-slate-200 rounded-xl p-4 bg-white shadow-2xs"
                    >
                      <div className="flex justify-between items-start gap-3 mb-2">
                        <div>
                          <p className="font-black text-slate-900 text-sm">
                            <span className="text-xs text-indigo-600 mr-1.5">#{idx + 1}</span>
                            {item.products?.name || item.name || 'Unknown Product'}
                          </p>
                          <span
                            className={`text-[9px] uppercase font-black px-2 py-0.5 rounded mt-1 inline-block border ${
                              (item.products?.product_type || item.product_type) === 'LPG'
                                ? 'bg-orange-100 text-orange-800 border-orange-300'
                                : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            }`}
                          >
                            {item.products?.product_type || item.product_type || 'NFI'} |{' '}
                            {item.products?.unit_type || item.unit_type || 'pcs'}
                          </span>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900">
                            Distributed:{' '}
                            <span className="text-emerald-600 text-lg font-black ml-1">
                              {item.distributed_qty || 0}
                            </span>
                            {!isTargetless && (
                              <span className="text-slate-500 text-xs font-bold ml-1">
                                / {item.target_qty}
                              </span>
                            )}
                          </p>
                          {isTargetless ? (
                            <p className="text-[10px] font-black text-indigo-700 mt-0.5 bg-indigo-50 px-2 py-0.5 rounded inline-block border border-indigo-200">
                              OPEN TARGET
                            </p>
                          ) : (
                            <p className="text-[10px] font-black text-slate-500 mt-0.5">
                              {progress.toFixed(1)}% Completed
                            </p>
                          )}
                        </div>
                      </div>

                      {!isTargetless && (
                        <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              progress >= 100 ? 'bg-emerald-500' : 'bg-indigo-500'
                            }`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ITEMS BUILDER MODAL */}
      {isBuilderOpen && activeManifest && (
        <div className="fixed inset-0 z-[110] flex flex-col bg-slate-900/75 backdrop-blur-sm p-2 md:p-6">
          <div className="bg-white w-full max-w-6xl mx-auto rounded-2xl shadow-2xl border border-slate-200 flex flex-col flex-1 overflow-hidden h-full">
            <div className="p-4 border-b border-slate-200 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-bold text-sm md:text-lg">📋 Manifest Items Builder</h3>
                <p className="text-[11px] text-emerald-400 font-semibold">
                  Editing items for:{' '}
                  <span className="font-black text-white">{activeManifest.title}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseBuilder}
                className="text-white bg-slate-800 px-3 py-1.5 rounded-lg hover:bg-slate-700 font-bold text-xs cursor-pointer"
              >
                ✕ Close
              </button>
            </div>

            <div className="flex-1 flex flex-col md:flex-row bg-slate-100 overflow-hidden">
              <div className="w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-white md:h-full h-1/2">
                <div className="p-3.5 border-b border-slate-100 bg-slate-50 shrink-0 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <h4 className="font-black text-slate-800 text-xs uppercase">Available</h4>
                    <div className="flex bg-slate-200 rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('products')}
                        className={`px-3 py-1 text-[11px] font-black rounded-md transition cursor-pointer ${
                          activeTab === 'products'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Products
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('packages')}
                        className={`px-3 py-1 text-[11px] font-black rounded-md transition cursor-pointer ${
                          activeTab === 'packages'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Packages
                      </button>
                    </div>
                  </div>
                  {activeTab === 'products' && (
                    <input
                      type="text"
                      placeholder="Search products by name or code..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {isLoadingBuilder ? (
                    <div className="p-8 text-center text-xs font-bold text-slate-400">
                      Loading catalog &amp; packages...
                    </div>
                  ) : activeTab === 'products' ? (
                    filteredProducts.map((product) => {
                      const alreadyAdded = bagItems.some((b) => b.product_id === product.id);
                      return (
                        <div
                          key={product.id}
                          className="flex items-center justify-between p-3 border border-slate-200 rounded-xl bg-slate-50/70 hover:border-indigo-300 transition-colors"
                        >
                          <div className="flex items-center space-x-2 truncate pr-2">
                            <span
                              className={`text-[8px] font-bold px-1.5 py-0.5 rounded uppercase border ${
                                product.product_type === 'LPG'
                                  ? 'bg-orange-100 text-orange-800 border-orange-200'
                                  : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {product.product_type || 'NFI'}
                            </span>
                            <div className="truncate">
                              <p className="font-bold text-slate-900 text-xs truncate">
                                {product.name}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono">
                                {product.code || '-'} | {product.unit_type || 'pcs'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => handleAddToBag(product)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold shrink-0 transition-colors ${
                              alreadyAdded
                                ? 'bg-emerald-100 text-emerald-700 cursor-default'
                                : 'bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-600 hover:text-white cursor-pointer'
                            }`}
                          >
                            {alreadyAdded ? '✓ Added' : '+ Add'}
                          </button>
                        </div>
                      );
                    })
                  ) : allPackages.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400 font-bold">
                      No product packages configured.
                    </div>
                  ) : (
                    allPackages.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="p-3 border border-indigo-200 rounded-xl bg-indigo-50/50 space-y-2"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <p className="font-black text-indigo-950 text-xs">{pkg.group_name}</p>
                            <p className="text-[10px] text-slate-600 font-semibold">
                              Contains {pkg.product_group_items?.length || 0} item(s)
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddPackageToBag(pkg)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700 shrink-0 cursor-pointer"
                          >
                            + Add Full Pack
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {(pkg.product_group_items || []).map((pi: any, idx: number) => (
                            <span
                              key={idx}
                              className="text-[9px] bg-white border border-slate-200 text-slate-800 font-bold px-1.5 py-0.5 rounded"
                            >
                              {pi.products?.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="w-full md:w-1/2 flex flex-col bg-slate-50 md:h-full h-1/2">
                <div className="p-3.5 border-b border-indigo-200 bg-indigo-100 flex justify-between items-center shrink-0">
                  <div className="flex items-center gap-2">
                    <h4 className="font-black text-indigo-950 text-xs uppercase">
                      📥 Manifest Bag
                    </h4>
                    <span className="text-[10px] font-bold text-indigo-700 hidden sm:inline">
                      (Drag ≡ or ▲▼ to set sequence)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSavingBagOrder && (
                      <span className="text-[10px] font-bold text-indigo-700 animate-pulse">
                        Saving...
                      </span>
                    )}
                    <span className="bg-indigo-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                      {bagItems.length} Added
                    </span>
                  </div>
                </div>

                <div
                  className="flex-1 overflow-y-auto p-3 space-y-2.5"
                  onDragOver={(e) => e.preventDefault()}
                >
                  {isLoadingBuilder ? (
                    <div className="h-full flex items-center justify-center text-xs font-bold text-slate-400">
                      Loading manifest bag...
                    </div>
                  ) : bagItems.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center p-6">
                      <span className="text-3xl mb-2 opacity-50">📦</span>
                      <p className="text-xs font-bold text-slate-500">
                        Bag is empty — add products from the left panel
                      </p>
                    </div>
                  ) : (
                    bagItems.map((item, index) => (
                      <div
                        key={item.db_id}
                        draggable
                        onDragStart={() => {
                          dragBagItem.current = index;
                        }}
                        onDragEnter={() => {
                          dragBagOverItem.current = index;
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDragEnd={handleBagSort}
                        className="bg-white p-3 rounded-xl border-2 border-indigo-100 shadow-2xs cursor-move group hover:border-indigo-400 transition-colors"
                      >
                        <div className="flex justify-between items-start gap-2 mb-2.5 pb-2 border-b border-slate-100">
                          <div className="flex items-start gap-2 min-w-0">
                            <div className="flex flex-col items-center">
                              <span className="text-slate-400 group-hover:text-indigo-600 text-lg leading-none">
                                ≡
                              </span>
                              <span className="text-[9px] font-black bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded mt-0.5">
                                #{index + 1}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 text-xs leading-tight">
                                {item.name}
                              </p>
                              <span
                                className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase mt-1 inline-block border ${
                                  item.product_type === 'LPG'
                                    ? 'bg-orange-100 text-orange-800 border-orange-200'
                                    : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                }`}
                              >
                                {item.product_type || 'NFI'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveBagItem(index, 'up')}
                              disabled={index === 0 || isSavingBagOrder}
                              className="px-1.5 py-1 bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-800 rounded text-[10px] font-black disabled:opacity-30 cursor-pointer"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveBagItem(index, 'down')}
                              disabled={index === bagItems.length - 1 || isSavingBagOrder}
                              className="px-1.5 py-1 bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-800 rounded text-[10px] font-black disabled:opacity-30 cursor-pointer"
                            >
                              ▼
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFromBag(item.db_id)}
                              className="px-2 py-1 text-[10px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 rounded transition-colors cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between bg-slate-50 p-2 rounded-lg border border-slate-200 ml-7">
                          <span className="text-[10px] font-bold text-slate-600 uppercase">
                            Target Qty (0 = Open):
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              placeholder="0 = Open"
                              value={item.target_qty || ''}
                              onWheel={(e) => e.currentTarget.blur()}
                              onKeyDown={preventArrowKeyStep}
                              onChange={(e) => handleUpdateQty(item.db_id, e.target.value)}
                              className={`w-24 text-right px-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-bold text-slate-900 outline-none focus:border-indigo-600 ${NO_SPINNER_CLS}`}
                            />
                            <span className="text-[9px] font-black text-slate-500 uppercase w-8">
                              {item.unit_type || 'pcs'}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 bg-white border-t border-slate-200 shrink-0">
                  <button
                    type="button"
                    onClick={handleCloseBuilder}
                    disabled={isSavingBagOrder}
                    className="w-full bg-slate-900 hover:bg-black text-white font-bold py-2.5 rounded-xl text-sm shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingBagOrder ? 'Saving Sequence...' : '✓ Done & Close Builder'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD PROTECTED DELETE MODAL (SOFT TRASH OR PERMANENT) */}
      {deleteModalState && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setDeleteModalState(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-rose-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-rose-700 to-red-700 text-white flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest opacity-85">
                  Common Master Password Required
                </p>
                <h4 className="font-black text-base mt-0.5">
                  {deleteModalState.mode === 'permanent'
                    ? 'Permanently Delete Manifest'
                    : 'Move Manifest to Recycle Bin'}
                </h4>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteModalState(null)}
                className="p-1.5 bg-white/15 hover:bg-white/25 text-white rounded-lg cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleConfirmProtectedDelete} className="p-5 space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                <p className="font-black text-slate-900 text-sm">
                  {deleteModalState.manifest.title}
                </p>
                <p className="text-slate-600">
                  DP:{' '}
                  <strong>
                    {deleteModalState.manifest.distribution_points?.name || 'Unassigned'}
                  </strong>
                </p>
                <p className="text-slate-600">
                  Validity:{' '}
                  <strong>
                    {formatShortPrettyDate(deleteModalState.manifest.valid_from)} →{' '}
                    {formatShortPrettyDate(deleteModalState.manifest.valid_to)}
                  </strong>
                </p>
                {Number(deleteModalState.manifest.submitted_report_count || 0) > 0 && (
                  <p className="text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg font-bold mt-1">
                    🔒 This manifest has{' '}
                    <strong>{deleteModalState.manifest.submitted_report_count}</strong> submitted
                    report line(s). Moving to Recycle Bin keeps all historical reports safe and
                    recoverable.
                  </p>
                )}
              </div>

              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 font-bold">
                  ⚠️ {deleteError}
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-600 mb-1.5">
                  <KeyRound size={12} /> Common Master Password *
                </label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={deleteMasterPwd}
                  onChange={(e) => {
                    setDeleteMasterPwd(e.target.value);
                    setDeleteError('');
                  }}
                  placeholder="Enter Common Master Password"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-rose-500 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isDeleting || !deleteMasterPwd.trim()}
                  className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm shadow-sm disabled:opacity-45 cursor-pointer"
                >
                  {isDeleting
                    ? 'Processing...'
                    : deleteModalState.mode === 'permanent'
                    ? 'Confirm Permanent Delete'
                    : 'Verify & Move to Recycle Bin'}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteModalState(null)}
                  className="w-full py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-sm cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BIG GREEN TICK SUCCESS POPUP */}
      {successPopup && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4"
          onClick={() => setSuccessPopup(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-emerald-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50 shadow-inner mb-4">
                <div className="w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg">
                  <svg
                    className="w-9 h-9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              </div>
              <h3 className="text-xl font-black text-slate-900">{successPopup.title}</h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5">{successPopup.subtitle}</p>
              {successPopup.highlight && (
                <div className="mt-3 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-900 break-words max-w-full">
                  {successPopup.highlight}
                </div>
              )}
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSuccessPopup(null)}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md cursor-pointer"
              >
                OK, Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}