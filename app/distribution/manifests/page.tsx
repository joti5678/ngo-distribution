'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import InteractiveDateCalendar, {
  formatPrettyGmt6Date,
  formatShortPrettyDate,
  getTodayGmt6,
} from '../components/InteractiveDateCalendar';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

const STATUS_OPTIONS = ['Active', 'Hold', 'Inactive'] as const;

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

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

function parseAssignedDpIds(rawIds: any): string[] {
  let dpIds: string[] = [];
  if (typeof rawIds === 'string') {
    try {
      const parsed = JSON.parse(rawIds);
      if (Array.isArray(parsed)) dpIds = parsed;
      else if (parsed) dpIds = [String(parsed)];
    } catch {
      dpIds = rawIds.includes(',') ? rawIds.split(',') : [rawIds];
    }
  } else if (Array.isArray(rawIds)) {
    dpIds = rawIds;
  } else if (rawIds && typeof rawIds === 'object') {
    dpIds = Object.values(rawIds);
  }
  return Array.from(new Set(dpIds.map((id) => String(id).trim()).filter(Boolean)));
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

const sortBagItemsBySequence = (list: any[]) => {
  return [...list].sort((a, b) => {
    const seqA = Number(a.sort_order) || 0;
    const seqB = Number(b.sort_order) || 0;
    if (seqA !== seqB) {
      if (seqA <= 0) return 1;
      if (seqB <= 0) return -1;
      return seqA - seqB;
    }
    return String(a.products?.name || a.name || '').localeCompare(
      String(b.products?.name || b.name || '')
    );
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
  const [authUserName, setAuthUserName] = useState<string>('Unknown User');
  const [noDpAssigned, setNoDpAssigned] = useState<boolean>(false);
  const [todayGmt6, setTodayGmt6] = useState<string>('');

  const [manifests, setManifests] = useState<any[]>([]);
  const [distributionPoints, setDistributionPoints] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [allPackages, setAllPackages] = useState<any[]>([]);
  const [manifestTypes, setManifestTypes] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Unified Single DP Selector (controls BOTH Create Manifest and List Filtering)
  const [activeDpId, setActiveDpId] = useState<string>('');

  // Secondary Filters & Pagination
  const [filterMonth, setFilterMonth] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activePageSize, setActivePageSize] = useState<number>(0); // 0 = All on one page
  const [activePage, setActivePage] = useState<number>(1);
  const [inactivePage, setInactivePage] = useState<number>(1);
  const INACTIVE_PER_PAGE = 5;

  // Create Form States (Status always Active automatically; Target saved to target_total)
  const [manifestCode, setManifestCode] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [validFrom, setValidFrom] = useState<string>('');
  const [validTo, setValidTo] = useState<string>('');
  const [manifestType, setManifestType] = useState<string>('');
  const [targetTotal, setTargetTotal] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Builder Modal States
  const [isBuilderOpen, setIsBuilderOpen] = useState<boolean>(false);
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
  const [detailsItems, setDetailsItems] = useState<any[]>([]);

  // Edit Modal (Includes Target Total HH)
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

  // Delete Confirmation Modal
  const [manifestToDelete, setManifestToDelete] = useState<any>(null);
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
    setTimeout(() => setNotice(null), 5000);
  };

  const generateAutoCode = (dateSeed?: string) => {
    const cleanDate = (dateSeed || getTodayGmt6()).replace(/-/g, '');
    const randomStr = Math.floor(1000 + Math.random() * 9000);
    setManifestCode(`MNF-${cleanDate}-${randomStr}`);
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
    fetchInitialData();
  }, []);

  useEffect(() => {
    setActivePage(1);
    setInactivePage(1);
  }, [activeDpId, filterMonth, filterType, searchTerm, activePageSize]);

  const loadManifestTypes = async () => {
    const { data, error } = await supabase
      .from('manifest_types')
      .select('*')
      .order('sort_order', { ascending: true });
    if (!error && data) {
      setManifestTypes(data);
      const activeTypes = data.filter((t) => t.is_active !== false);
      if (activeTypes.length > 0) {
        setManifestType((prev) => prev || activeTypes[0].name);
      }
    }
  };

  const loadManifests = async (allowedDpIds: string[]) => {
    if (allowedDpIds.length === 0 || allowedDpIds.includes('NONE-NO-ACCESS')) {
      setManifests([]);
      return;
    }
    const { data } = await supabase
      .from('manifests')
      .select(
        `*, distribution_points (id, name, code), manifest_items (id, target_qty, distributed_qty, sort_order, products (name))`
      )
      .in('distribution_point_id', allowedDpIds)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (data) {
      const normalized = data.map((m) => ({
        ...m,
        manifest_items: sortBagItemsBySequence(m.manifest_items || []),
      }));
      setManifests(sortManifestsBySequence(normalized));
    }
  };

  const fetchInitialData = async () => {
    setIsLoading(true);
    await loadManifestTypes();

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const sessionStr =
        typeof window !== 'undefined' ? localStorage.getItem('user_session') : null;
      const sessionUser = sessionStr ? JSON.parse(sessionStr) : null;

      let profile: any = null;
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        profile = data;
      }

      const resolvedName =
        profile?.full_name ||
        profile?.name ||
        sessionUser?.full_name ||
        sessionUser?.name ||
        user?.user_metadata?.full_name ||
        user?.user_metadata?.name ||
        (user?.email ? user.email.split('@')[0] : sessionUser?.email?.split('@')[0]) ||
        'Unknown User';
      setAuthUserName(String(resolvedName).trim());

      const roleStr = String(profile?.role || sessionUser?.role || '').toUpperCase();
      const isSuperAdmin =
        roleStr === 'SUPER ADMIN' || roleStr === 'ADMIN' || roleStr.includes('WEB ADMIN');

      const { data: dpData } = await supabase
        .from('distribution_points')
        .select('id, name, code, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });

      const allDps = dpData || [];
      let allowedDps: any[] = [];

      if (isSuperAdmin) {
        allowedDps = allDps;
      } else {
        const cleanDpIds = parseAssignedDpIds(
          profile?.assigned_dp_ids ?? sessionUser?.assigned_dp_ids ?? []
        );
        allowedDps = allDps.filter((dp) => cleanDpIds.includes(String(dp.id).trim()));
      }

      setDistributionPoints(allowedDps);
      setNoDpAssigned(allowedDps.length === 0);

      if (allowedDps.length > 0) {
        setActiveDpId((prev) => {
          if (prev === 'ALL' && allowedDps.length > 1) return 'ALL';
          if (prev && allowedDps.some((d) => d.id === prev)) return prev;
          return allowedDps[0].id;
        });
      } else {
        setActiveDpId('');
      }

      const idsToFetch =
        allowedDps.length > 0 ? allowedDps.map((dp) => dp.id) : ['NONE-NO-ACCESS'];
      await loadManifests(idsToFetch);
    } catch (err) {
      console.error('Error loading user manifests:', err);
      showNotice('err', 'Failed to load assigned Distribution Points.');
    } finally {
      setIsLoading(false);
    }
  };

  const selectedDpObj =
    activeDpId && activeDpId !== 'ALL'
      ? distributionPoints.find((d) => d.id === activeDpId) || null
      : null;

  // Filtered Lists (Driven by Unified Top DP Selector)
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

      const updateResults = await Promise.all(
        orderedList.map((m, idx) =>
          supabase.from('manifests').update({ sort_order: idx + 1 }).eq('id', m.id)
        )
      );

      const firstError = updateResults.find((r) => r.error)?.error;
      if (firstError) throw firstError;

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
  // CREATE / EDIT / DELETE MANIFEST (Unified Top DP + target_total)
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

    const isDuplicate = manifests.some((m) => (m.title || '').toLowerCase() === rawTitle.toLowerCase());
    if (isDuplicate) {
      showNotice('err', `A manifest with title "${rawTitle}" already exists!`);
      return;
    }

    const dpManifests = manifests.filter(
      (m) => m.distribution_point_id === activeDpId && isManifestActiveOnGmt6Date(m, todayGmt6)
    );
    const maxOrder = dpManifests.reduce((max, m) => Math.max(max, Number(m.sort_order) || 0), 0);
    const nextOrder = Math.max(maxOrder, dpManifests.length) + 1;
    const parsedTarget = Math.max(0, parseInt(targetTotal || '0', 10) || 0);

    setIsCreating(true);
    try {
      const payload = {
        manifest_code: manifestCode,
        title: rawTitle,
        valid_from: validFrom,
        valid_to: validTo,
        distribution_point_id: activeDpId,
        manifest_type: manifestType,
        target_total: parsedTarget,
        portal_site_id: null,
        portal_manifest_name: null,
        status: 'Active',
        is_active: true,
        status_override: 'auto',
        review_status: 'approved',
        report_category: 'manual_only',
        sort_order: nextOrder,
      };

      const { data: created, error } = await supabase
        .from('manifests')
        .insert([payload])
        .select('id, manifest_code, title')
        .single();

      if (error) throw error;

      // Auto-attach default products configured for this Manifest Type (if available)
      let autoAttachedCount = 0;
      const matchedType = manifestTypes.find(
        (t) => t.name.toLowerCase() === manifestType.toLowerCase()
      );
      if (created?.id && matchedType?.id) {
        try {
          const { data: defProds } = await supabase
            .from('manifest_type_default_products')
            .select('product_id, qty_per_hh, report_column_header, sort_order')
            .eq('manifest_type_id', matchedType.id)
            .order('sort_order', { ascending: true });

          if (defProds && defProds.length > 0) {
            const rowsToInsert = defProds.map((dpRow: any, idx: number) => ({
              manifest_id: created.id,
              product_id: dpRow.product_id,
              qty_per_hh: Number(dpRow.qty_per_hh) || 1,
              report_column_header: dpRow.report_column_header || null,
              target_qty: 0,
              sort_order: idx + 1,
            }));
            const { error: defErr } = await supabase.from('manifest_items').insert(rowsToInsert);
            if (!defErr) autoAttachedCount = rowsToInsert.length;
          }
        } catch {
          // User can still add products via Items Builder
        }
      }

      const dpName = selectedDpObj?.name || 'Distribution Point';
      setTitle('');
      setTargetTotal('');
      generateAutoCode(todayGmt6);

      const idsToFetch = distributionPoints.map((d) => d.id);
      await loadManifests(idsToFetch);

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
      showNotice('err', `Error creating manifest: ${err.message}`);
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

    const isDuplicate = manifests.some(
      (m) => m.id !== manifestToEdit.id && (m.title || '').toLowerCase() === rawTitle.toLowerCase()
    );
    if (isDuplicate) {
      showNotice('err', `A manifest with title "${rawTitle}" already exists!`);
      return;
    }

    setIsSubmittingEdit(true);
    try {
      const nextStatusOverride = editStatus === 'Active' ? 'auto' : 'force_inactive';
      const parsedEditTarget = Math.max(0, parseInt(editTargetTotal || '0', 10) || 0);
      const payload = {
        title: rawTitle,
        valid_from: editValidFrom,
        valid_to: editValidTo,
        distribution_point_id: editSelectedDp,
        manifest_type: editManifestType || null,
        target_total: parsedEditTarget,
        status: editStatus,
        is_active: editStatus === 'Active',
        status_override: nextStatusOverride,
      };

      const { error } = await supabase
        .from('manifests')
        .update(payload)
        .eq('id', manifestToEdit.id);
      if (error) throw error;

      setIsEditModalOpen(false);
      const idsToFetch = distributionPoints.map((d) => d.id);
      await loadManifests(idsToFetch);

      setSuccessPopup({
        title: 'Manifest Updated Successfully!',
        subtitle: 'Validity dates, target, status, and DP settings have been saved.',
        highlight: rawTitle,
      });
    } catch (err: any) {
      showNotice('err', `Error updating manifest: ${err.message}`);
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleConfirmDeleteManifest = async () => {
    if (!manifestToDelete) return;
    setIsDeleting(true);
    try {
      const deletedTitle = manifestToDelete.title;
      const { error } = await supabase.from('manifests').delete().eq('id', manifestToDelete.id);
      if (error) throw error;

      setManifests((prev) => prev.filter((m) => m.id !== manifestToDelete.id));
      setManifestToDelete(null);

      setSuccessPopup({
        title: 'Manifest Deleted Successfully!',
        subtitle: 'The manifest and its assigned item links have been permanently removed.',
        highlight: deletedTitle,
      });
    } catch (err: any) {
      showNotice('err', `Delete failed: ${err.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  // =========================================================================
  // DETAILS & ITEMS BUILDER
  // =========================================================================
  const openDetailsView = async (manifest: any) => {
    setActiveManifest(manifest);
    setIsDetailsOpen(true);
    const { data } = await supabase
      .from('manifest_items')
      .select(
        `id, target_qty, distributed_qty, product_id, sort_order, products (name, code, unit_type, product_type, is_open_stock)`
      )
      .eq('manifest_id', manifest.id);
    if (data) {
      setDetailsItems(sortBagItemsBySequence(data));
    } else {
      setDetailsItems([]);
    }
  };

  const openManifestBuilder = async (manifest: any) => {
    setActiveManifest(manifest);
    setIsBuilderOpen(true);
    setProductSearch('');
    const [{ data: prodData }, { data: pkgData }] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, is_open_stock')
        .order('name'),
      supabase
        .from('product_groups')
        .select(
          `id, group_name, group_code, product_group_items( product_id, products(id, name, code, unit_type, product_type, is_open_stock) )`
        ),
    ]);
    if (prodData) setAllProducts(prodData);
    if (pkgData) setAllPackages(pkgData);
    await loadBagItems(manifest.id);
  };

  const loadBagItems = async (manifestId: string) => {
    const { data } = await supabase
      .from('manifest_items')
      .select(
        `id, target_qty, product_id, sort_order, products (id, name, code, unit_type, product_type, is_open_stock)`
      )
      .eq('manifest_id', manifestId);
    if (data) {
      const sorted = sortBagItemsBySequence(data);
      setBagItems(
        sorted.map((item) => ({
          db_id: item.id,
          product_id: item.product_id,
          target_qty: item.target_qty,
          sort_order: Number(item.sort_order) || 0,
          ...item.products,
        }))
      );
    } else {
      setBagItems([]);
    }
  };

  const persistBagSequence = async (orderedBag: any[], silent = false) => {
    if (orderedBag.length === 0) return;
    setIsSavingBagOrder(true);
    try {
      const normalizedBag = orderedBag.map((item, idx) => ({
        ...item,
        sort_order: idx + 1,
      }));
      setBagItems(normalizedBag);

      const updateResults = await Promise.all(
        normalizedBag
          .filter((item) => Boolean(item.db_id))
          .map((item, idx) =>
            supabase.from('manifest_items').update({ sort_order: idx + 1 }).eq('id', item.db_id)
          )
      );

      const firstError = updateResults.find((r) => r.error)?.error;
      if (firstError) throw firstError;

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
    if (bagItems.find((item) => item.product_id === product.id)) return;
    const maxOrder = bagItems.reduce((max, item) => Math.max(max, Number(item.sort_order) || 0), 0);
    const newOrder = Math.max(maxOrder, bagItems.length) + 1;

    const { data, error } = await supabase
      .from('manifest_items')
      .insert([
        {
          manifest_id: activeManifest.id,
          product_id: product.id,
          target_qty: 0,
          qty_per_hh: 1,
          sort_order: newOrder,
        },
      ])
      .select();

    if (!error && data) {
      setBagItems((prev) => [
        ...prev,
        {
          db_id: data[0].id,
          product_id: product.id,
          target_qty: 0,
          sort_order: newOrder,
          ...product,
        },
      ]);
    }
  };

  const handleAddPackageToBag = async (pkg: any) => {
    let addedCount = 0;
    const baseMax = bagItems.reduce((max, item) => Math.max(max, Number(item.sort_order) || 0), 0);
    let nextOrder = Math.max(baseMax, bagItems.length) + 1;

    for (const item of pkg.product_group_items || []) {
      const product = item.products;
      if (!product) continue;
      if (!bagItems.find((b) => b.product_id === product.id)) {
        const assignedOrder = nextOrder;
        const { data, error } = await supabase
          .from('manifest_items')
          .insert([
            {
              manifest_id: activeManifest.id,
              product_id: product.id,
              target_qty: 0,
              qty_per_hh: 1,
              sort_order: assignedOrder,
            },
          ])
          .select();
        if (!error && data) {
          setBagItems((prev) => [
            ...prev,
            {
              db_id: data[0].id,
              product_id: product.id,
              target_qty: 0,
              sort_order: assignedOrder,
              ...product,
            },
          ]);
          nextOrder++;
          addedCount++;
        }
      }
    }
    if (addedCount > 0) {
      showNotice('ok', `Added ${addedCount} product(s) from "${pkg.group_name}".`);
    } else {
      showNotice('err', 'All products in this package are already in the manifest.');
    }
  };

  const handleRemoveFromBag = async (db_id: string) => {
    await supabase.from('manifest_items').delete().eq('id', db_id);
    const remaining = bagItems.filter((i) => i.db_id !== db_id);
    setBagItems(remaining);
    if (remaining.length > 0) {
      await persistBagSequence(remaining, true);
    }
  };

  const handleUpdateQty = async (db_id: string, newQty: string) => {
    const val = newQty === '' ? 0 : Math.max(0, parseInt(newQty, 10) || 0);
    await supabase.from('manifest_items').update({ target_qty: val }).eq('id', db_id);
    setBagItems((prev) =>
      prev.map((item) => (item.db_id === db_id ? { ...item, target_qty: val } : item))
    );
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
    const idsToFetch = distributionPoints.map((dp) => dp.id);
    await loadManifests(idsToFetch);
  };

  // =========================================================================
  // EXCEL & PDF EXPORTS
  // =========================================================================
  const handleExportExcel = () => {
    const [year, monthNum] = filterMonth ? filterMonth.split('-') : ['', ''];
    const monthName = filterMonth
      ? new Date(Date.UTC(parseInt(year, 10), parseInt(monthNum, 10) - 1, 1)).toLocaleString(
          'en-GB',
          { month: 'long', timeZone: 'UTC' }
        )
      : 'All Time';
    const displayYear = filterMonth ? year : 'All';
    const exportData: any[] = [];

    filteredData.forEach((m) => {
      const statusInfo = getManifestDisplayStatus(m, todayGmt6);
      const manifestTarget = Number(m.target_total) || 0;
      if (m.manifest_items && m.manifest_items.length > 0) {
        m.manifest_items.forEach((mi: any) => {
          const target = mi.target_qty || 0;
          const achievement = mi.distributed_qty || 0;
          const remaining = target === 0 ? 'Open' : target - achievement;
          const percentage =
            target === 0 ? 'N/A' : ((achievement / target) * 100).toFixed(1) + '%';
          exportData.push({
            Month: monthName,
            Year: displayYear,
            'Manifest Title': m.title,
            Type: m.manifest_type || '-',
            'Target DP': m.distribution_points?.name || 'Unassigned',
            'Manifest Target (HH)': manifestTarget > 0 ? manifestTarget : '-',
            Validity: `${formatShortPrettyDate(m.valid_from)} to ${formatShortPrettyDate(
              m.valid_to
            )}`,
            Status: statusInfo.label,
            'Item Name': mi.products?.name || 'Unknown',
            'Item Target Qty': target === 0 ? 'Open' : target,
            Achievement: achievement,
            Remaining: remaining,
            'Achievement %': percentage,
          });
        });
      } else {
        exportData.push({
          Month: monthName,
          Year: displayYear,
          'Manifest Title': m.title,
          Type: m.manifest_type || '-',
          'Target DP': m.distribution_points?.name || 'Unassigned',
          'Manifest Target (HH)': manifestTarget > 0 ? manifestTarget : '-',
          Validity: `${formatShortPrettyDate(m.valid_from)} to ${formatShortPrettyDate(
            m.valid_to
          )}`,
          Status: statusInfo.label,
          'Item Name': 'No Items Assigned',
          'Item Target Qty': '-',
          Achievement: '-',
          Remaining: '-',
          'Achievement %': '-',
        });
      }
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Manifest_Items');
    XLSX.writeFile(workbook, `Manifest_Items_${monthName}_${displayYear}.xlsx`);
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
      !activeDpId || activeDpId === 'ALL'
        ? 'All Assigned DPs'
        : selectedDpObj?.name || '';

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
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-4 md:px-6 pr-16 md:pr-20 py-3.5 sticky top-0 z-30 shadow-xs">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full hover:bg-slate-100 text-slate-700 transition-colors shrink-0"
              title="Go Back"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M10 19l-7-7m0 0l7-7m-7 7h18"
                />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-black text-slate-900 leading-tight truncate">
                Manifest Management
              </h1>
              <p className="text-[11px] text-slate-500 font-semibold truncate">
                Create manifests, assign warehouse products &amp; set display sequence
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {todayGmt6 && (
              <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                📅 {formatPrettyGmt6Date(todayGmt6)}
              </span>
            )}
            <span className="hidden md:inline-block text-xs font-bold px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              👤 {authUserName}
            </span>
            <Link
              href="/distribution/report"
              className="text-xs font-bold px-3.5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition-colors"
            >
              📝 Daily Distribution Report
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-[1600px] mx-auto p-3 sm:p-4 md:p-6 space-y-5 pb-12">
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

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
            {/* UNIFIED SINGLE DP SELECTOR BAR AT TOP (Drives BOTH Create Manifest & Filtering) */}
            <div className="bg-white border-2 border-indigo-300 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-lg shadow-xs shrink-0">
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
                  className="w-full md:w-[340px] px-3.5 py-2.5 bg-indigo-50/60 border-2 border-indigo-400 rounded-xl text-sm font-black text-slate-900 outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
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

                <div className="flex items-center gap-1.5 text-[11px] font-bold shrink-0">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200">
                    {activeSection.length} Active
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    {inactiveSection.length} Inactive
                  </span>
                </div>
              </div>
            </div>

            {/* CREATE NEW MANIFEST CARD (Uses Top Selected DP + Manual Target Total beside Valid To) */}
            <div className="bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-4 sm:p-5 rounded-2xl border-2 border-indigo-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-200/70">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base md:text-lg font-black text-indigo-950">
                    + Create New Manifest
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
                <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700">
                  {manifestCode}
                </span>
              </div>

              <form onSubmit={handleCreateManifest} className="space-y-4">
                {/* Row 1: Title + Manifest Type */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                  <div className="md:col-span-8">
                    <label className="block text-[11px] font-black text-indigo-950 uppercase mb-1">
                      Manifest Title *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      placeholder="e.g. Camp-04_Ext_LPGREP_2026"
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 shadow-2xs"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-black text-indigo-950 uppercase mb-1">
                      Manifest Type *
                    </label>
                    <select
                      value={manifestType}
                      onChange={(e) => setManifestType(e.target.value)}
                      required
                      className="w-full px-3 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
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

                {/* Row 2: Valid From + Valid To + Target (HH) + Create Button */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                  <div className="md:col-span-6 xl:col-span-4">
                    <InteractiveDateCalendar
                      label="Valid From (Begin Date) *"
                      value={validFrom}
                      onChange={(d) => setValidFrom(d)}
                      highlighted={true}
                    />
                  </div>

                  <div className="md:col-span-6 xl:col-span-4">
                    <InteractiveDateCalendar
                      label="Valid To (End Date) *"
                      value={validTo}
                      onChange={(d) => setValidTo(d)}
                      highlighted={true}
                    />
                  </div>

                  <div className="md:col-span-6 xl:col-span-2">
                    <label className="block text-[11px] font-black text-indigo-950 uppercase mb-1">
                      Target (Total HH)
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
                      className={`w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-black outline-none focus:border-indigo-600 shadow-2xs ${NO_SPINNER_CLS}`}
                    />
                  </div>

                  <div className="md:col-span-6 xl:col-span-2">
                    <button
                      type="submit"
                      disabled={
                        isCreating || activeManifestTypes.length === 0 || !isSpecificDpSelected
                      }
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-md transition-all disabled:opacity-45 whitespace-nowrap"
                    >
                      {isCreating ? 'Creating...' : '+ Create Manifest'}
                    </button>
                  </div>
                </div>
              </form>
            </div>

            {/* SECONDARY FILTER & EXPORT BAR (No Duplicate DP Dropdown!) */}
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
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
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
                  <input
                    type="text"
                    placeholder="Type title, code or product..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-end justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fetchInitialData()}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl hover:bg-slate-200"
                >
                  ↻ Refresh
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={filteredData.length === 0}
                  className="px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-xl hover:bg-emerald-100 disabled:opacity-40"
                >
                  ⬇ Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  disabled={filteredData.length === 0}
                  className="px-4 py-2 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl hover:bg-rose-100 disabled:opacity-40"
                >
                  ⬇ PDF
                </button>
              </div>
            </div>

            {/* SECTION 1: RESPONSIVE ACTIVE & VALID MANIFESTS */}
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
                        className={`px-2 py-1 rounded-md transition ${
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
                    className="px-3 py-1.5 bg-white text-emerald-900 border border-emerald-300 text-xs font-extrabold rounded-lg hover:bg-emerald-600 hover:text-white transition-colors shadow-2xs disabled:opacity-40"
                  >
                    ⇅ Arrange Sequence
                  </button>
                </div>
              </div>

              <div
                className="p-3 sm:p-4 space-y-2.5 bg-slate-50/50"
                onDragOver={(e) => e.preventDefault()}
              >
                {isLoading ? (
                  <div className="p-10 text-center text-xs font-bold text-slate-500">
                    Loading active manifests...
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
                                  className="text-[9px] leading-none px-1 py-0.5 text-slate-400 hover:text-emerald-800 hover:bg-emerald-100 rounded disabled:opacity-25"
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
                                  className="text-[9px] leading-none px-1 py-0.5 text-slate-400 hover:text-emerald-800 hover:bg-emerald-100 rounded disabled:opacity-25"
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
                              className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-lg hover:bg-emerald-100 transition-colors"
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              onClick={() => openManifestBuilder(manifest)}
                              className="px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-black transition-colors whitespace-nowrap"
                            >
                              Items Builder
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(manifest)}
                              className="px-2.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold rounded-lg hover:bg-amber-100 transition-colors"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setManifestToDelete(manifest)}
                              className="px-2.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg hover:bg-rose-100 transition-colors"
                            >
                              Del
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
                      className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 text-xs font-bold rounded-lg"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePage((p) => Math.min(totalActivePages, p + 1))}
                      disabled={safeActivePage === totalActivePages}
                      className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 text-xs font-bold rounded-lg"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 2: RESPONSIVE EXPIRED, HOLD & INACTIVE MANIFESTS */}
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
                              className="px-2.5 py-1.5 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg hover:bg-slate-200"
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(manifest)}
                              className="px-2.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold rounded-lg hover:bg-amber-100"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setManifestToDelete(manifest)}
                              className="px-2.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg hover:bg-rose-100"
                            >
                              Del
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
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-bold rounded-lg"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setInactivePage((p) => Math.min(totalInactivePages, p + 1))}
                      disabled={safeInactivePage === totalInactivePages}
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-bold rounded-lg"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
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
                className="px-2.5 py-1 bg-white border border-emerald-200 text-emerald-700 rounded-lg hover:bg-emerald-100 font-bold text-xs"
              >
                ✕
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <label className="text-xs font-black text-slate-600 uppercase">
                Filter by Assigned DP:
              </label>
              <select
                value={sequenceModalDp}
                onChange={(e) => handleSequenceModalDpChange(e.target.value)}
                className="sm:w-72 px-3 py-2 bg-white border-2 border-emerald-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500"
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
                        className="px-2 py-1 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-900 rounded-lg text-xs font-black disabled:opacity-30"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSeqModalItem(idx, 'down')}
                        disabled={idx === sequenceModalItems.length - 1}
                        className="px-2 py-1 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-900 rounded-lg text-xs font-black disabled:opacity-30"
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
                className="px-5 py-2.5 bg-white border border-slate-300 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSequenceModal}
                disabled={isSavingManifestOrder || sequenceModalItems.length === 0}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md disabled:opacity-50"
              >
                {isSavingManifestOrder ? 'Saving...' : '✓ Save Sequence'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MANIFEST MODAL (With Target Total HH) */}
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
                <h3 className="font-bold text-lg text-slate-900">Edit Manifest</h3>
                <p className="text-xs text-indigo-600 font-mono mt-0.5 font-bold">
                  {manifestToEdit.manifest_code || manifestToEdit.id.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setIsEditModalOpen(false)}
                className="px-2.5 py-1 bg-white border border-slate-200 text-slate-500 rounded-lg hover:bg-slate-100 font-bold text-xs"
              >
                ✕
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
                    className="w-full px-3 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600"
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
                    className="w-full px-3 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600"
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
                    className="w-full px-3 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-600"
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
                <InteractiveDateCalendar
                  label="Valid From (Begin Date) *"
                  value={editValidFrom}
                  onChange={(d) => setEditValidFrom(d)}
                  highlighted={true}
                  compact={true}
                />
                <InteractiveDateCalendar
                  label="Valid To (End Date) *"
                  value={editValidTo}
                  onChange={(d) => setEditValidTo(d)}
                  highlighted={true}
                  compact={true}
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingEdit}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl text-sm shadow-md transition-colors disabled:opacity-50"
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
                <h3 className="font-bold text-lg text-slate-900">{activeManifest.title}</h3>
                <p className="text-xs text-indigo-600 font-mono mt-0.5 font-bold">
                  {activeManifest.manifest_code || activeManifest.id.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                className="px-2.5 py-1 bg-white border border-slate-200 text-slate-500 rounded-lg hover:bg-slate-100 font-bold text-xs"
              >
                ✕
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
                  <p className="text-[10px] font-black text-slate-500 uppercase">Manifest Target</p>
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

              {detailsItems.length === 0 ? (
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
                            {item.products?.name || 'Unknown Product'}
                          </p>
                          <span
                            className={`text-[9px] uppercase font-black px-2 py-0.5 rounded mt-1 inline-block border ${
                              item.products?.product_type === 'LPG'
                                ? 'bg-orange-100 text-orange-800 border-orange-300'
                                : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            }`}
                          >
                            {item.products?.product_type || 'NFI'} |{' '}
                            {item.products?.unit_type || 'pcs'}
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
                className="text-white bg-slate-800 px-3 py-1.5 rounded-lg hover:bg-slate-700 font-bold text-xs"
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
                        className={`px-3 py-1 text-[11px] font-black rounded-md transition ${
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
                        className={`px-3 py-1 text-[11px] font-black rounded-md transition ${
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
                  {activeTab === 'products' ? (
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
                                : 'bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-600 hover:text-white'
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
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700 shrink-0"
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
                  {bagItems.length === 0 ? (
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
                              className="px-1.5 py-1 bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-800 rounded text-[10px] font-black disabled:opacity-30"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveBagItem(index, 'down')}
                              disabled={index === bagItems.length - 1 || isSavingBagOrder}
                              className="px-1.5 py-1 bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-800 rounded text-[10px] font-black disabled:opacity-30"
                            >
                              ▼
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFromBag(item.db_id)}
                              className="px-2 py-1 text-[10px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 rounded transition-colors"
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
                    className="w-full bg-slate-900 hover:bg-black text-white font-bold py-2.5 rounded-xl text-sm shadow-md disabled:opacity-50"
                  >
                    {isSavingBagOrder ? 'Saving Sequence...' : '✓ Done & Close Builder'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE MANIFEST CONFIRMATION MODAL */}
      {manifestToDelete && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setManifestToDelete(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-rose-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-rose-100 text-rose-600 rounded-xl flex items-center justify-center text-xl">
                  ⚠️
                </div>
                <div>
                  <h4 className="font-black text-base text-rose-950">Confirm Delete Manifest</h4>
                  <p className="text-[11px] font-mono font-bold text-rose-700">
                    {manifestToDelete.manifest_code || manifestToDelete.id.slice(0, 8)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setManifestToDelete(null)}
                className="px-2 py-1 bg-white border border-rose-200 text-rose-600 rounded-lg font-bold text-xs"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                <p className="font-black text-slate-900 text-sm">{manifestToDelete.title}</p>
                <p className="text-slate-600">
                  DP: <strong>{manifestToDelete.distribution_points?.name || 'Unassigned'}</strong>
                </p>
                <p className="text-slate-600">
                  Validity:{' '}
                  <strong>
                    {formatShortPrettyDate(manifestToDelete.valid_from)} →{' '}
                    {formatShortPrettyDate(manifestToDelete.valid_to)}
                  </strong>
                </p>
              </div>
              <p className="text-slate-600 text-center">
                This will permanently remove the manifest and its product assignments.
              </p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteManifest}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-sm disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Yes, Permanently Delete Manifest'}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setManifestToDelete(null)}
                className="w-full py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-sm"
              >
                Cancel
              </button>
            </div>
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
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md"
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