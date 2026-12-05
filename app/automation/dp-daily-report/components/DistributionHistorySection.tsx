'use client';

import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface HistoryDistributionItem {
  id: string;
  quantity: number;
  total_hh: number;
  manifest_total_hh?: number | null;
  product_id: string;
  manifest_id: string | null;
  products?: {
    id?: string;
    name: string;
    code?: string | null;
    unit_type?: string | null;
    product_type?: string | null;
    is_open_stock?: boolean | null;
  } | null;
  manifests?: {
    id?: string;
    title: string;
    manifest_code?: string | null;
    sort_order?: number | null;
  } | null;
}

export interface HistoryDistributionRecord {
  id: string;
  distribution_point_id: string;
  warehouse_id?: string | null;
  distribution_date: string;
  distribution_type?: string | null;
  remarks?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  created_by_email?: string | null;
  updated_by?: string | null;
  updated_by_name?: string | null;
  updated_by_email?: string | null;
  submitted_at_gmt6?: string | null;
  last_edited_at_gmt6?: string | null;
  edit_count?: number | null;
  created_at: string;
  updated_at?: string | null;
  distribution_points?: {
    id: string;
    name: string;
    code?: string | null;
    nfi_warehouse_id?: string | null;
    lpg_warehouse_id?: string | null;
  } | null;
  distribution_items: HistoryDistributionItem[];
}

interface InventoryRowLite {
  warehouse_id: string;
  product_id: string;
  quantity: number;
}

interface DpLite {
  id: string;
  name: string;
  code?: string | null;
}

interface DistributionHistorySectionProps {
  historyItems: HistoryDistributionRecord[];
  totalDbCount: number;
  distributionPoints: DpLite[];
  inventoryRows: InventoryRowLite[];
  isLoading: boolean;
  isLoadingMore: boolean;
  lockedDpId?: string;
  onLoadMore: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onLoadForFullEdit?: (dist: HistoryDistributionRecord) => void;
  onEditSave: (payload: {
    distribution_id: string;
    distribution_date: string;
    remarks: string;
    items: {
      id: string;
      manifest_id: string | null;
      product_id: string;
      quantity: number;
      total_hh: number;
    }[];
  }) => Promise<void>;
  onDeleteConfirm: (distributionId: string) => Promise<void>;
}

// 5 distinct background + left-accent color themes for the 5 items shown per pagination page
const HISTORY_ROW_THEMES = [
  {
    rowBg: 'bg-sky-50/75 hover:bg-sky-50',
    accentBorder: 'border-l-4 border-l-sky-500',
    indexBadge: 'bg-sky-600 text-white',
    itemBorder: 'border-sky-200/80',
    itemHeaderBg: 'bg-sky-50/60',
  },
  {
    rowBg: 'bg-emerald-50/75 hover:bg-emerald-50',
    accentBorder: 'border-l-4 border-l-emerald-500',
    indexBadge: 'bg-emerald-600 text-white',
    itemBorder: 'border-emerald-200/80',
    itemHeaderBg: 'bg-emerald-50/60',
  },
  {
    rowBg: 'bg-amber-50/75 hover:bg-amber-50',
    accentBorder: 'border-l-4 border-l-amber-500',
    indexBadge: 'bg-amber-600 text-white',
    itemBorder: 'border-amber-200/80',
    itemHeaderBg: 'bg-amber-50/60',
  },
  {
    rowBg: 'bg-violet-50/75 hover:bg-violet-50',
    accentBorder: 'border-l-4 border-l-violet-500',
    indexBadge: 'bg-violet-600 text-white',
    itemBorder: 'border-violet-200/80',
    itemHeaderBg: 'bg-violet-50/60',
  },
  {
    rowBg: 'bg-rose-50/75 hover:bg-rose-50',
    accentBorder: 'border-l-4 border-l-rose-500',
    indexBadge: 'bg-rose-600 text-white',
    itemBorder: 'border-rose-200/80',
    itemHeaderBg: 'bg-rose-50/60',
  },
];

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

export function formatDisplayDate(dateString?: string | null): string {
  if (!dateString) return '';
  const datePart = String(dateString).split('T')[0];
  const [year, month, day] = datePart.split('-');
  return year && month && day ? `${day}/${month}/${year}` : datePart;
}

function getGmt6NowParts() {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh24 = nowGmt6.getUTCHours();
  const min = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');

  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    displayDateTime: `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`,
  };
}

export function formatRealUtcToGmt6(isoString?: string | null): string {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (isNaN(dt.getTime())) return String(isoString);
  const gmt6 = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = gmt6.getUTCFullYear();
  const mm = String(gmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(gmt6.getUTCDate()).padStart(2, '0');
  const hh24 = gmt6.getUTCHours();
  const min = String(gmt6.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`;
}

export function formatStoredWallTime(isoString?: string | null): string {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (isNaN(dt.getTime())) return String(isoString);
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const hh24 = dt.getUTCHours();
  const min = String(dt.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`;
}

export function getDisplayUserName(name?: string | null, email?: string | null): string {
  if (name && String(name).trim()) return String(name).trim();
  if (email && String(email).includes('@')) return String(email).split('@')[0];
  return email || 'Unknown User';
}

export function getStreamBadgeClass(streamRaw?: string | null): string {
  const s = String(streamRaw || '').trim().toUpperCase();
  if (s.includes('LPG') && s.includes('NFI')) {
    return 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white';
  }
  if (s === 'NFI') return 'bg-emerald-600 text-white';
  if (s === 'LPG') return 'bg-indigo-600 text-white';
  return 'bg-slate-700 text-white';
}

export default function DistributionHistorySection({
  historyItems,
  totalDbCount,
  distributionPoints,
  inventoryRows,
  isLoading,
  isLoadingMore,
  lockedDpId,
  onLoadMore,
  onRefresh,
  onLoadForFullEdit,
  onEditSave,
  onDeleteConfirm,
}: DistributionHistorySectionProps) {
  const ITEMS_PER_PAGE = 5;

  const [filterDpId, setFilterDpId] = useState<string>('ALL');
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');
  const [tableSearch, setTableSearch] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  const isLockedToTopDp = Boolean(lockedDpId && lockedDpId !== 'ALL');
  const effectiveDpFilter = isLockedToTopDp ? lockedDpId! : filterDpId;

  // Details Modal
  const [detailsData, setDetailsData] = useState<HistoryDistributionRecord | null>(null);

  // Quick Edit Modal
  const [distToEdit, setDistToEdit] = useState<HistoryDistributionRecord | null>(null);
  const [editDate, setEditDate] = useState<string>('');
  const [editRemarks, setEditRemarks] = useState<string>('');
  const [editValues, setEditValues] = useState<
    Record<string, { qty: number | ''; hh: number | '' }>
  >({});
  const [editMaxStocks, setEditMaxStocks] = useState<Record<string, number>>({});
  const [isMutating, setIsMutating] = useState<boolean>(false);

  // Delete / Revert Full-Details Modal
  const [txnToRevert, setTxnToRevert] = useState<HistoryDistributionRecord | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [effectiveDpFilter, filterStartDate, filterEndDate, tableSearch]);

  const getDpName = (dist: HistoryDistributionRecord) =>
    dist.distribution_points?.name ||
    distributionPoints.find((d) => d.id === dist.distribution_point_id)?.name ||
    'Unknown DP';

  const lockedDpName = isLockedToTopDp
    ? distributionPoints.find((d) => d.id === lockedDpId)?.name || ''
    : '';

  const filteredHistory = historyItems.filter((dist) => {
    const dpId = dist.distribution_points?.id || dist.distribution_point_id;
    const matchDp = effectiveDpFilter === 'ALL' ? true : dpId === effectiveDpFilter;
    const distDateStr = String(dist.distribution_date || '').split('T')[0];

    let matchDate = true;
    if (filterStartDate && filterEndDate) {
      matchDate = distDateStr >= filterStartDate && distDateStr <= filterEndDate;
    } else if (filterStartDate) {
      matchDate = distDateStr >= filterStartDate;
    } else if (filterEndDate) {
      matchDate = distDateStr <= filterEndDate;
    }

    const q = tableSearch.trim().toLowerCase();
    const matchSearch = q
      ? (dist.distribution_items || []).some(
          (item) =>
            (item.products?.name || '').toLowerCase().includes(q) ||
            (item.products?.code || '').toLowerCase().includes(q) ||
            (item.manifests?.title || '').toLowerCase().includes(q) ||
            dist.id.toLowerCase().includes(q) ||
            `dist-${dist.id.split('-')[0].toLowerCase()}`.includes(q)
        ) ||
        getDpName(dist).toLowerCase().includes(q) ||
        getDisplayUserName(dist.created_by_name, dist.created_by_email).toLowerCase().includes(q)
      : true;

    return matchDp && matchDate && matchSearch;
  });

  const totalPages = Math.max(1, Math.ceil(filteredHistory.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedHistory = filteredHistory.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const openEditModal = (distTxn: HistoryDistributionRecord) => {
    setDistToEdit(distTxn);
    setEditDate(String(distTxn.distribution_date || '').split('T')[0]);
    setEditRemarks(distTxn.remarks || '');

    const vals: Record<string, { qty: number | ''; hh: number | '' }> = {};
    const productTotals: Record<string, number> = {};
    for (const item of distTxn.distribution_items || []) {
      vals[item.id] = { qty: item.quantity, hh: item.total_hh };
      productTotals[item.product_id] =
        (productTotals[item.product_id] || 0) + (Number(item.quantity) || 0);
    }

    const connectedWhIds = Array.from(
      new Set(
        [
          distTxn.warehouse_id,
          distTxn.distribution_points?.nfi_warehouse_id,
          distTxn.distribution_points?.lpg_warehouse_id,
        ].filter(Boolean)
      )
    ) as string[];

    const maxStocks: Record<string, number> = {};
    for (const pid of Object.keys(productTotals)) {
      if (connectedWhIds.length > 0) {
        const currentStock = inventoryRows
          .filter((inv) => connectedWhIds.includes(inv.warehouse_id) && inv.product_id === pid)
          .reduce((sum, inv) => sum + (Number(inv.quantity) || 0), 0);
        maxStocks[pid] = Math.max(0, currentStock + productTotals[pid]);
      } else {
        maxStocks[pid] = productTotals[pid];
      }
    }

    setEditValues(vals);
    setEditMaxStocks(maxStocks);
  };

  const handleEditFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!distToEdit || !editDate) return;

    setIsMutating(true);
    try {
      const itemsPayload = (distToEdit.distribution_items || []).map((item) => ({
        id: item.id,
        manifest_id: item.manifest_id || null,
        product_id: item.product_id,
        quantity: Number(editValues[item.id]?.qty || 0),
        total_hh: Number(editValues[item.id]?.hh || 0),
      }));

      await onEditSave({
        distribution_id: distToEdit.id,
        distribution_date: editDate,
        remarks: editRemarks,
        items: itemsPayload,
      });

      setDistToEdit(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleTriggerFullManifestEdit = () => {
    if (!distToEdit || !onLoadForFullEdit) return;
    const target = distToEdit;
    setDistToEdit(null);
    onLoadForFullEdit(target);
  };

  const handleConfirmDelete = async () => {
    if (!txnToRevert) return;
    setIsMutating(true);
    try {
      await onDeleteConfirm(txnToRevert.id);
      setTxnToRevert(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleExportExcel = () => {
    const exportData: any[] = [];
    filteredHistory.forEach((dist) => {
      const distRefCode = `DIST-${dist.id.split('-')[0].toUpperCase()}`;
      const dateStr = formatDisplayDate(dist.distribution_date);
      const submittedTime = dist.submitted_at_gmt6 || formatStoredWallTime(dist.created_at);
      const editCount = Number(dist.edit_count) || 0;
      const lastEditedTime =
        dist.last_edited_at_gmt6 || (dist.updated_at ? formatRealUtcToGmt6(dist.updated_at) : '');

      (dist.distribution_items || []).forEach((item) => {
        exportData.push({
          Date: dateStr,
          'System TXN ID': distRefCode,
          Stream: dist.distribution_type || 'LPG & NFI',
          'Distribution Point': getDpName(dist),
          'Manifest Name': item.manifests?.title || 'Unknown',
          'Product Name': item.products?.name || 'Unknown',
          'Product Code': item.products?.code || '',
          'Distributed Quantity': item.quantity,
          'Total HH': item.total_hh || 0,
          'Manifest Total HH': item.manifest_total_hh ?? '',
          Unit: item.products?.unit_type || 'pcs',
          'Open Stock': item.products?.is_open_stock ? 'Yes' : 'No',
          'Submitted By': getDisplayUserName(dist.created_by_name, dist.created_by_email),
          'Submitted Time (GMT+6)': submittedTime,
          'Edit Count': editCount,
          'Last Edited By':
            editCount > 0 ? getDisplayUserName(dist.updated_by_name, dist.updated_by_email) : '-',
          'Last Edited Time (GMT+6)': editCount > 0 ? lastEditedTime : '-',
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Distribution_History');
    XLSX.writeFile(workbook, `Distribution_History_${getGmt6NowParts().dateStr}.xlsx`);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF('landscape');
    let dateRangeText = 'All Time';
    if (filterStartDate && filterEndDate) {
      dateRangeText = `${formatDisplayDate(filterStartDate)} to ${formatDisplayDate(filterEndDate)}`;
    } else if (filterStartDate) {
      dateRangeText = `From ${formatDisplayDate(filterStartDate)}`;
    } else if (filterEndDate) {
      dateRangeText = `Until ${formatDisplayDate(filterEndDate)}`;
    }

    const dpNameText =
      effectiveDpFilter === 'ALL'
        ? 'All Distribution Points'
        : distributionPoints.find((d) => d.id === effectiveDpFilter)?.name || '';

    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`Distribution History - ${dpNameText}`, 14, 15);

    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Period: ${dateRangeText} | Generated (GMT+6): ${getGmt6NowParts().displayDateTime}`,
      14,
      21
    );

    const tableColumn = [
      'Date',
      'TXN ID',
      'Distribution Point',
      'Manifest Name',
      'Product Name',
      'Dist. Qty',
      'Total HH',
      'Unit',
    ];
    const tableRows: any[] = [];

    filteredHistory.forEach((dist) => {
      const distRefCode = `DIST-${dist.id.split('-')[0].toUpperCase()}`;
      const dateStr = formatDisplayDate(dist.distribution_date);
      (dist.distribution_items || []).forEach((item) => {
        tableRows.push([
          dateStr,
          distRefCode,
          getDpName(dist),
          item.manifests?.title || 'Unknown',
          (item.products?.name || 'Unknown') + (item.products?.is_open_stock ? ' (Open)' : ''),
          item.quantity,
          item.total_hh || 0,
          item.products?.unit_type || 'pcs',
        ]);
      });
    });

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.5, textColor: [15, 23, 42], overflow: 'linebreak' },
      headStyles: {
        fillColor: [79, 70, 229],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        lineWidth: 0.2,
      },
      columnStyles: {
        5: { halign: 'center', fontStyle: 'bold', textColor: [5, 150, 105] },
        6: { halign: 'center', fontStyle: 'bold', textColor: [79, 70, 229] },
      },
    });

    doc.save(`Distribution_History_${getGmt6NowParts().dateStr}.pdf`);
  };

  return (
    <>
      {/* FULL-WIDTH BOTTOM DISTRIBUTION HISTORY */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden w-full">
        <div className="p-4 border-b border-slate-200 bg-slate-50/80 flex flex-col md:flex-row justify-between gap-3 flex-wrap items-start md:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-bold text-slate-900 text-sm uppercase tracking-wide">
              Last Transactions / Distribution History
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
              {isLockedToTopDp
                ? `${filteredHistory.length} Record${filteredHistory.length === 1 ? '' : 's'}`
                : `${filteredHistory.length} / ${totalDbCount}`}
            </span>
            {isLockedToTopDp && lockedDpName && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200">
                📍 {lockedDpName}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2 items-center w-full md:w-auto">
            {!isLockedToTopDp && (
              <select
                value={filterDpId}
                onChange={(e) => setFilterDpId(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
              >
                <option value="ALL">All DPs</option>
                {distributionPoints.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center space-x-1 w-full sm:w-auto">
              <input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                className="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                title="From Date"
              />
              <span className="text-xs font-bold text-slate-400">-</span>
              <input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                className="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                title="To Date"
              />
            </div>

            <input
              type="text"
              placeholder="Search Code, Name, User..."
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              className="w-full sm:w-auto flex-1 md:w-44 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
            />

            <div className="flex items-center space-x-2 shrink-0 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onRefresh}
                className="px-3 py-2 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg hover:bg-slate-200 transition-colors"
              >
                ↻ Refresh
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredHistory.length === 0}
                className="px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-lg hover:bg-emerald-100 disabled:opacity-40 transition-colors"
              >
                ⬇ Excel
              </button>
              <button
                type="button"
                onClick={handleExportPDF}
                disabled={filteredHistory.length === 0}
                className="px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg hover:bg-rose-100 disabled:opacity-40 transition-colors"
              >
                ⬇ PDF
              </button>
            </div>
          </div>
        </div>

        <div className="w-full bg-white">
          {isLoading && historyItems.length === 0 ? (
            <div className="p-8 text-center text-xs font-semibold text-slate-500">
              Loading distribution history...
            </div>
          ) : paginatedHistory.length === 0 ? (
            <div className="p-8 text-center text-sm font-medium text-slate-500">
              No distribution transactions found
              {isLockedToTopDp && lockedDpName ? ` for ${lockedDpName}` : ''}.
            </div>
          ) : (
            <div className="flex flex-col">
              <div className="hidden lg:grid grid-cols-12 gap-4 px-4 py-3 bg-slate-100 border-b border-slate-200">
                <div className="col-span-2 text-[11px] font-bold text-slate-600 uppercase">
                  Date &amp; TXN
                </div>
                <div className="col-span-3 text-[11px] font-bold text-slate-600 uppercase">
                  Distribution Point &amp; Entry Info
                </div>
                <div className="col-span-6 text-[11px] font-bold text-slate-600 uppercase">
                  Distributed Items
                </div>
                <div className="col-span-1 text-[11px] font-bold text-slate-600 uppercase text-center">
                  Actions
                </div>
              </div>

              {paginatedHistory.map((dist, rowIdx) => {
                const theme = HISTORY_ROW_THEMES[rowIdx % HISTORY_ROW_THEMES.length];
                const serialNumber = (safePage - 1) * ITEMS_PER_PAGE + rowIdx + 1;
                const submittedByName = getDisplayUserName(
                  dist.created_by_name,
                  dist.created_by_email
                );
                const submittedTimeText =
                  dist.submitted_at_gmt6 || formatStoredWallTime(dist.created_at);
                const editCount = Number(dist.edit_count) || 0;
                const wasEdited =
                  editCount > 0 ||
                  Boolean(dist.last_edited_at_gmt6 || dist.updated_by_name || dist.updated_by_email);
                const editedByName = getDisplayUserName(
                  dist.updated_by_name,
                  dist.updated_by_email
                );
                const lastEditedTimeText =
                  dist.last_edited_at_gmt6 ||
                  (dist.updated_at ? formatRealUtcToGmt6(dist.updated_at) : '');
                const streamLabel = (dist.distribution_type || '').trim().toUpperCase();

                return (
                  <div
                    key={dist.id}
                    className={`flex flex-col lg:grid lg:grid-cols-12 gap-4 px-4 py-4 border-b border-slate-200/80 transition-colors ${theme.rowBg} ${theme.accentBorder}`}
                  >
                    <div className="lg:col-span-2 flex flex-col justify-start">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded-md shrink-0 ${theme.indexBadge}`}
                        >
                          #{serialNumber}
                        </span>
                        <p className="font-bold text-slate-900 text-sm">
                          {formatDisplayDate(dist.distribution_date)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] text-indigo-700 font-extrabold font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200">
                          DIST-{dist.id.split('-')[0].toUpperCase()}
                        </span>
                        {streamLabel && (
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${getStreamBadgeClass(
                              streamLabel
                            )}`}
                          >
                            {streamLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-3 flex flex-col justify-start">
                      <p className="font-bold text-slate-900 text-sm leading-snug">
                        {getDpName(dist)}
                      </p>
                      <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight text-slate-600">
                        <p>
                          By: <span className="font-bold text-slate-800">{submittedByName}</span>
                        </p>
                        {submittedTimeText && (
                          <p>
                            Submitted:{' '}
                            <span className="font-semibold text-slate-700">
                              {submittedTimeText}
                            </span>
                          </p>
                        )}
                        {wasEdited && (
                          <p className="text-amber-800 font-bold pt-0.5">
                            Edited{' '}
                            {editCount > 0 ? `${editCount} ${editCount === 1 ? 'time' : 'times'}` : ''}
                            {editedByName ? ` • By ${editedByName}` : ''}
                            {lastEditedTimeText ? ` • ${lastEditedTimeText}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-6 flex flex-col space-y-2">
                      {(dist.distribution_items || []).map((item) => (
                        <div
                          key={item.id}
                          className={`bg-white border ${theme.itemBorder} rounded-xl overflow-hidden shadow-xs flex flex-col`}
                        >
                          <div
                            className={`${theme.itemHeaderBg} px-3 py-1.5 border-b border-slate-100 flex items-center justify-between gap-2`}
                          >
                            <p className="text-xs font-bold text-slate-900 leading-relaxed truncate">
                              {item.manifests?.title || 'Unlinked Manifest'}
                            </p>
                            {typeof item.manifest_total_hh === 'number' &&
                              item.manifest_total_hh > 0 && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200 shrink-0">
                                  Manifest HH: {item.manifest_total_hh}
                                </span>
                              )}
                          </div>
                          <div className="flex flex-col sm:flex-row justify-between sm:items-center px-3 py-2 gap-2 sm:gap-4">
                            <p className="text-sm font-semibold text-slate-800 flex-1 leading-tight">
                              {item.products?.name || 'Unknown Product'}
                              {item.products?.is_open_stock && (
                                <span className="ml-2 px-1.5 py-0.5 text-[8px] bg-amber-100 text-amber-800 border border-amber-200 rounded font-black uppercase">
                                  Open Stock
                                </span>
                              )}
                            </p>
                            <div className="flex items-center space-x-4 bg-slate-50 sm:bg-transparent p-2 sm:p-0 rounded-lg">
                              <p className="text-sm font-black text-indigo-600 text-right w-20">
                                {item.quantity}{' '}
                                <span className="text-[9px] font-bold text-slate-500 uppercase">
                                  {item.products?.unit_type || 'pcs'}
                                </span>
                              </p>
                              <p className="text-sm font-black text-emerald-600 text-right w-16">
                                {item.total_hh}{' '}
                                <span className="text-[9px] font-bold text-slate-500 uppercase">
                                  HH
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="lg:col-span-1 flex flex-row lg:flex-col items-center justify-center gap-2 mt-2 lg:mt-0">
                      <button
                        type="button"
                        onClick={() => setDetailsData(dist)}
                        className="flex-1 lg:w-full py-2 bg-white text-indigo-700 border border-indigo-200 text-xs font-bold rounded-lg hover:bg-indigo-50 shadow-2xs"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(dist)}
                        className="flex-1 lg:w-full py-2 bg-white text-amber-700 border border-amber-200 text-xs font-bold rounded-lg hover:bg-amber-50 shadow-2xs"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxnToRevert(dist)}
                        className="flex-1 lg:w-full py-2 bg-white text-rose-700 border border-rose-200 text-xs font-bold rounded-lg hover:bg-rose-50 shadow-2xs"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* PAGINATION & LOAD MORE FOOTER */}
        <div className="flex flex-col gap-3 p-4 bg-white border-t border-slate-200">
          {historyItems.length < totalDbCount && (
            <div className="w-full flex justify-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore}
                className="px-6 py-2 bg-indigo-50 text-indigo-700 font-bold text-xs rounded-full border border-indigo-200 hover:bg-indigo-100 transition shadow-xs disabled:opacity-50"
              >
                {isLoadingMore
                  ? 'Loading...'
                  : `Load More Data (Loaded: ${historyItems.length} of ${totalDbCount})`}
              </button>
            </div>
          )}

          {filteredHistory.length > 0 && (
            <div className="flex justify-between items-center w-full">
              <span className="text-xs font-bold text-slate-500">
                Page {safePage} of {totalPages} (Showing {paginatedHistory.length} of{' '}
                {filteredHistory.length} records)
              </span>
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage === 1}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold rounded-lg transition-colors"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-bold rounded-lg transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* DETAILS MODAL */}
      {detailsData && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => setDetailsData(null)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Transaction Details</h3>
                <p className="text-xs text-indigo-600 font-bold font-mono mt-0.5">
                  DIST-{detailsData.id.split('-')[0].toUpperCase()}
                  {detailsData.distribution_type ? ` • ${detailsData.distribution_type}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsData(null)}
                className="bg-rose-500 text-white px-2.5 py-1 rounded-lg hover:bg-rose-600 font-bold text-xs"
              >
                ✕
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 p-4 rounded-xl">
                <div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase">
                    Distribution Point
                  </p>
                  <p className="font-bold text-slate-900 text-sm">{getDpName(detailsData)}</p>
                </div>
                <div className="sm:text-right">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">
                    Distribution Date
                  </p>
                  <p className="font-bold text-slate-900 text-sm">
                    {formatDisplayDate(detailsData.distribution_date)}
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">
                    Submitted By &amp; Time (GMT+6)
                  </p>
                  <p className="text-xs font-bold text-slate-800 mt-0.5">
                    {getDisplayUserName(detailsData.created_by_name, detailsData.created_by_email)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {detailsData.submitted_at_gmt6 || formatStoredWallTime(detailsData.created_at)}
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-200 sm:text-right">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Edit Status</p>
                  {(Number(detailsData.edit_count) || 0) > 0 || detailsData.last_edited_at_gmt6 ? (
                    <>
                      <p className="text-xs font-bold text-amber-700 mt-0.5">
                        Edited {Number(detailsData.edit_count) || 1} time(s) by{' '}
                        {getDisplayUserName(
                          detailsData.updated_by_name,
                          detailsData.updated_by_email
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {detailsData.last_edited_at_gmt6 ||
                          formatRealUtcToGmt6(detailsData.updated_at)}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                      Original Entry (Not Edited)
                    </p>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-500 uppercase mb-2">
                  Distributed Items ({detailsData.distribution_items?.length || 0})
                </p>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-100">
                      <tr>
                        <th className="p-3 text-[10px] font-bold text-slate-500 uppercase">
                          Manifest
                        </th>
                        <th className="p-3 text-[10px] font-bold text-slate-500 uppercase">
                          Product
                        </th>
                        <th className="p-3 text-[10px] font-bold text-slate-500 uppercase text-right">
                          Dist. Qty
                        </th>
                        <th className="p-3 text-[10px] font-bold text-slate-500 uppercase text-right">
                          Item HH
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detailsData.distribution_items || []).map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="p-3 text-xs font-bold text-slate-900">
                            {item.manifests?.title || '-'}
                          </td>
                          <td className="p-3 text-xs font-semibold text-slate-800">
                            {item.products?.name || 'Unknown'}
                          </td>
                          <td className="p-3 text-sm font-black text-indigo-600 text-right whitespace-nowrap">
                            {item.quantity}{' '}
                            <span className="text-[9px] font-bold text-slate-500 uppercase">
                              {item.products?.unit_type || 'pcs'}
                            </span>
                          </td>
                          <td className="p-3 text-sm font-black text-emerald-600 text-right whitespace-nowrap">
                            {item.total_hh}{' '}
                            <span className="text-[9px] font-bold text-slate-500 uppercase">
                              HH
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {detailsData.remarks && (
                <div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase mb-1">Remarks</p>
                  <p className="text-xs font-medium text-slate-800 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    {detailsData.remarks}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED QUICK EDIT MODAL + FULL MANIFEST EDIT OPTION */}
      {distToEdit && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => !isMutating && setDistToEdit(null)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-start gap-3 shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Edit Transaction</h3>
                <p className="text-xs text-indigo-600 font-bold font-mono mt-0.5">
                  DIST-{distToEdit.id.split('-')[0].toUpperCase()} • {getDpName(distToEdit)}
                </p>
              </div>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setDistToEdit(null)}
                className="bg-rose-500 text-white px-2.5 py-1 rounded-lg hover:bg-rose-600 font-bold text-xs shrink-0"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleEditFormSubmit}
              className="p-5 overflow-y-auto flex-1 space-y-5"
            >
              {onLoadForFullEdit && (
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-indigo-950">
                    <p className="font-extrabold">
                      Need to add new manifests or extra products to this transaction?
                    </p>
                    <p className="text-[11px] text-indigo-800 mt-0.5">
                      Open this report in the Full Manifest Editor with all active manifests for{' '}
                      <strong>{formatDisplayDate(distToEdit.distribution_date)}</strong> and submit
                      updates into the same TXN ID.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={handleTriggerFullManifestEdit}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs shadow-sm shrink-0 transition-colors"
                  >
                    ✎ Go to Full Manifest Edit →
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5">
                  Distribution Date (Editable)
                </label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  required
                  className="w-full px-4 py-2.5 bg-white border-2 border-indigo-200 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-2">
                  Quick Edit Existing Quantities &amp; Item HH
                </label>
                <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  {(distToEdit.distribution_items || []).map((item) => {
                    const isOpenStock = Boolean(item.products?.is_open_stock);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 last:border-0 last:pb-0"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-slate-900 text-sm flex items-center gap-2">
                            <span>{item.products?.name || 'Unknown'}</span>
                            {isOpenStock && (
                              <span className="px-1.5 py-0.5 text-[8px] bg-amber-100 text-amber-800 border border-amber-200 rounded font-black uppercase">
                                Open Stock
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-600 font-medium mt-0.5">
                            Manifest:{' '}
                            <span className="font-bold">{item.manifests?.title || '-'}</span>
                          </p>
                          {!isOpenStock && (
                            <p className="text-[10px] font-bold text-emerald-600 mt-1">
                              Available Max Qty: {editMaxStocks[item.product_id] ?? 0}
                            </p>
                          )}
                        </div>

                        <div className="flex space-x-3 items-center shrink-0">
                          <div>
                            <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1 sm:text-right">
                              Dist. Qty
                            </label>
                            <div className="flex items-center space-x-1">
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={editValues[item.id]?.qty ?? ''}
                                onWheel={(e) => e.currentTarget.blur()}
                                onKeyDown={preventArrowKeyStep}
                                onChange={(e) =>
                                  setEditValues((prev) => ({
                                    ...prev,
                                    [item.id]: {
                                      ...prev[item.id],
                                      qty:
                                        e.target.value === ''
                                          ? ''
                                          : Math.max(0, parseInt(e.target.value, 10) || 0),
                                    },
                                  }))
                                }
                                className={`w-20 px-2.5 py-2 border-2 border-slate-300 rounded-lg text-right font-black text-slate-900 outline-none focus:border-indigo-500 ${NO_SPINNER_CLS}`}
                                required
                              />
                              <span className="text-[9px] font-bold text-slate-500 uppercase">
                                {item.products?.unit_type || 'pcs'}
                              </span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1 sm:text-right">
                              Item HH
                            </label>
                            <div className="flex items-center space-x-1">
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={editValues[item.id]?.hh ?? ''}
                                onWheel={(e) => e.currentTarget.blur()}
                                onKeyDown={preventArrowKeyStep}
                                onChange={(e) =>
                                  setEditValues((prev) => ({
                                    ...prev,
                                    [item.id]: {
                                      ...prev[item.id],
                                      hh:
                                        e.target.value === ''
                                          ? ''
                                          : Math.max(0, parseInt(e.target.value, 10) || 0),
                                    },
                                  }))
                                }
                                className={`w-20 px-2.5 py-2 border-2 border-slate-300 rounded-lg text-right font-black text-slate-900 outline-none focus:border-indigo-500 ${NO_SPINNER_CLS}`}
                                required
                              />
                              <span className="text-[9px] font-bold text-slate-500 uppercase">
                                HH
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-indigo-500"
                  placeholder="Remarks..."
                />
              </div>

              <button
                type="submit"
                disabled={isMutating}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl text-sm shadow-md transition-colors disabled:opacity-50"
              >
                {isMutating ? 'Saving Changes...' : 'Save Quick Changes & Adjust Balance'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* FULL-DETAILS DELETE / REVERT CONFIRMATION MODAL */}
      {txnToRevert && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isMutating && setTxnToRevert(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-rose-50 border-b border-rose-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-rose-100 text-rose-600 rounded-xl flex items-center justify-center text-xl">
                  ⚠️
                </div>
                <div>
                  <h4 className="font-black text-base text-rose-950">
                    Confirm Delete Transaction
                  </h4>
                  <p className="text-[11px] font-mono font-bold text-rose-700">
                    DIST-{txnToRevert.id.split('-')[0].toUpperCase()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setTxnToRevert(null)}
                className="px-2 py-1 bg-white border border-rose-200 text-rose-600 rounded-lg hover:bg-rose-100 font-bold text-xs"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold">DP Name:</span>
                  <span className="text-slate-900 font-black text-right">
                    {getDpName(txnToRevert)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold">Report Date:</span>
                  <span className="text-slate-900 font-black">
                    {formatDisplayDate(txnToRevert.distribution_date)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                  <span className="text-slate-500 font-bold">Submitted By:</span>
                  <span className="text-slate-800 font-bold text-right">
                    {getDisplayUserName(
                      txnToRevert.created_by_name,
                      txnToRevert.created_by_email
                    )}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold">Entry Time (GMT+6):</span>
                  <span className="text-slate-700 font-semibold text-right">
                    {txnToRevert.submitted_at_gmt6 ||
                      formatStoredWallTime(txnToRevert.created_at)}
                  </span>
                </div>
                {((Number(txnToRevert.edit_count) || 0) > 0 || txnToRevert.last_edited_at_gmt6) && (
                  <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200 text-amber-800">
                    <span className="font-bold">
                      Last Edited ({Number(txnToRevert.edit_count) || 1}x):
                    </span>
                    <span className="font-semibold text-right">
                      {getDisplayUserName(
                        txnToRevert.updated_by_name,
                        txnToRevert.updated_by_email
                      )}{' '}
                      •{' '}
                      {txnToRevert.last_edited_at_gmt6 ||
                        formatRealUtcToGmt6(txnToRevert.updated_at)}
                    </span>
                  </div>
                )}
              </div>

              <div className="border border-rose-200 rounded-xl overflow-hidden">
                <div className="bg-rose-50/70 px-3 py-2 text-[10px] font-black text-rose-800 uppercase border-b border-rose-100">
                  Items to be Deleted &amp; Restored ({txnToRevert.distribution_items?.length || 0})
                </div>
                <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto bg-white">
                  {(txnToRevert.distribution_items || []).map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex justify-between items-center text-xs gap-2"
                    >
                      <span className="font-bold text-slate-800 truncate">
                        {item.products?.name || 'Unknown'}
                      </span>
                      <span className="font-black text-rose-700 whitespace-nowrap">
                        {item.quantity} {item.products?.unit_type || 'pcs'} / {item.total_hh} HH
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-xs text-slate-600 text-center leading-relaxed">
                This action will permanently delete this record and restore the deducted stock back
                to the warehouse.
              </p>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isMutating}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 rounded-xl text-sm shadow-md transition-colors disabled:opacity-50"
              >
                {isMutating
                  ? 'Deleting & Restoring Stock...'
                  : 'Yes, Permanently Delete Transaction'}
              </button>
              <button
                type="button"
                onClick={() => setTxnToRevert(null)}
                disabled={isMutating}
                className="w-full bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}