'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  KeyRound,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const hexToRgb = (hex: string): [number, number, number] => {
  const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  const normalized = (hex || '#ffffff').replace(
    shorthandRegex,
    (_m, r, g, b) => r + r + g + g + b + b
  );
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(normalized);
  return result
    ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)]
    : [255, 255, 255];
};

const REPORT_COLUMNS = [
  { key: 'opening', name: 'Opening Balance' },
  { key: 'rcv_unhcr', name: 'Received from UNHCR' },
  { key: 'rcv_contingency', name: 'Recived from Contingency Stock' },
  { key: 'rcv_camp', name: 'Received other camp' },
  { key: 'shortage', name: 'Shortage & Gap' },
  { key: 'issue_beneficiary', name: 'Issued for Beneficiary' },
  { key: 'issue_camp', name: 'Issued other camp' },
  { key: 'issue_contingency', name: 'Issued to Contingency Stock' },
  { key: 'issue_inst', name: 'Issued other Inst.' },
  { key: 'hh', name: 'HHs' },
  { key: 'closing', name: 'Closing Balance' },
];

interface HeaderColorItem {
  bg: string;
  text: string;
}

interface HeaderThemeDict {
  [key: string]: HeaderColorItem;
}

interface SectionThemeConfig {
  master: string;
  accumulated: string;
  dps: string[];
}

interface BoolDict {
  [colKey: string]: boolean;
}

interface ProductColDict {
  [productId: string]: BoolDict;
}

interface GroupDict {
  [groupName: string]: string[];
}

interface MatrixRowDict {
  [productId: string]: any;
}

interface MatrixDict {
  [dpId: string]: MatrixRowDict;
}

const DEFAULT_HEADER_COLORS: HeaderThemeDict = {
  opening: { bg: '#ea580c', text: '#ffffff' },
  rcv_unhcr: { bg: '#7e22ce', text: '#ffffff' },
  rcv_contingency: { bg: '#7e22ce', text: '#ffffff' },
  rcv_camp: { bg: '#7e22ce', text: '#ffffff' },
  shortage: { bg: '#fef08a', text: '#000000' },
  issue_beneficiary: { bg: '#fef08a', text: '#000000' },
  issue_camp: { bg: '#7e22ce', text: '#ffffff' },
  issue_contingency: { bg: '#7e22ce', text: '#ffffff' },
  issue_inst: { bg: '#7e22ce', text: '#ffffff' },
  hh: { bg: '#fef08a', text: '#000000' },
  closing: { bg: '#ea580c', text: '#ffffff' },
};

const DEFAULT_SECTION_COLORS: SectionThemeConfig = {
  master: '#f1f5f9',
  accumulated: '#ffe4e6',
  dps: ['#eff6ff', '#fef9c3', '#f0fdf4', '#faf5ff', '#fff7ed', '#f8fafc'],
};

const mergeHeaderTheme = (raw: any): HeaderThemeDict => {
  const merged: HeaderThemeDict = { ...DEFAULT_HEADER_COLORS };
  if (raw && typeof raw === 'object') {
    REPORT_COLUMNS.forEach((col) => {
      if (raw[col.key]?.bg && raw[col.key]?.text) {
        merged[col.key] = { bg: raw[col.key].bg, text: raw[col.key].text };
      }
    });
  }
  return merged;
};

const mergeSectionTheme = (raw: any): SectionThemeConfig => {
  if (!raw || typeof raw !== 'object') return DEFAULT_SECTION_COLORS;
  return {
    master:
      typeof raw.master === 'string' && raw.master ? raw.master : DEFAULT_SECTION_COLORS.master,
    accumulated:
      typeof raw.accumulated === 'string' && raw.accumulated
        ? raw.accumulated
        : DEFAULT_SECTION_COLORS.accumulated,
    dps:
      Array.isArray(raw.dps) && raw.dps.length > 0 ? raw.dps : DEFAULT_SECTION_COLORS.dps,
  };
};

function toGmt6DateKey(iso?: string | null): string {
  if (!iso) return '';
  const str = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dt = new Date(str);
  if (isNaN(dt.getTime())) return str.split('T')[0] || '';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

function getGmt6NowDisplay(): string {
  return (
    new Date().toLocaleString('en-GB', {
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

function getDatesInRange(startStr: string, endStr: string): string[] {
  const dates: string[] = [];
  if (!startStr || !endStr || endStr < startStr) return dates;
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  while (current <= end) {
    const yyyy = current.getUTCFullYear();
    const mm = String(current.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(current.getUTCDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

function formatMonthsInRange(startStr: string, endStr: string): string {
  if (!startStr || !endStr) return '';
  const [sy, sm] = startStr.split('-').map(Number);
  const [ey, em] = endStr.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return '';
  const months = new Set<string>();
  const current = new Date(Date.UTC(sy, sm - 1, 1));
  const endLimit = new Date(Date.UTC(ey, em - 1, 1));
  while (current <= endLimit) {
    months.add(current.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }));
    current.setUTCMonth(current.getUTCMonth() + 1);
  }
  const yearStr = sy === ey ? String(sy) : `${sy}-${ey}`;
  return `${Array.from(months).join(', ')} ${yearStr}`;
}

function computeMatrixForPeriod(
  periodStart: string,
  periodEnd: string,
  dpsToCalc: any[],
  prods: any[],
  allTxns: any[],
  allDists: any[]
): MatrixDict {
  const newMatrix: MatrixDict = {};

  dpsToCalc.forEach((dp) => {
    newMatrix[dp.id] = {};
    const whIds = [dp.nfi_warehouse_id, dp.lpg_warehouse_id].filter(Boolean);
    const dpDists = allDists.filter(
      (d) =>
        d.distribution_point_id === dp.id &&
        d.distribution_date >= periodStart &&
        d.distribution_date <= periodEnd
    );

    prods.forEach((p) => {
      let opening = 0;
      let rcv_unhcr = 0;
      let rcv_contingency = 0;
      let rcv_camp = 0;
      let shortage = 0;
      let issue_camp = 0;
      let issue_contingency = 0;
      let issue_inst = 0;
      let issue_beneficiary = 0;
      let hh = 0;

      for (const t of allTxns) {
        if (t.product_id !== p.id || !whIds.includes(t.warehouse_id)) continue;
        const txnDateStr = toGmt6DateKey(t.created_at);
        const qty = Number(t.quantity) || 0;
        const rem = String(t.remarks || '').toLowerCase();

        if (txnDateStr < periodStart) {
          if (t.transaction_type === 'IN' || t.transaction_type === 'RECEIVE') opening += qty;
          if (t.transaction_type === 'OUT' || t.transaction_type === 'DAMAGE') opening -= qty;
        } else if (txnDateStr >= periodStart && txnDateStr <= periodEnd) {
          if (t.transaction_type === 'IN') {
            if (t.transfer_id) {
              rcv_camp += qty;
            } else if (rem.includes('contingency')) {
              rcv_contingency += qty;
            } else {
              rcv_unhcr += qty;
            }
          } else if (t.transaction_type === 'DAMAGE') {
            shortage += qty;
          } else if (t.transaction_type === 'OUT' && t.transfer_id) {
            const dest = t.stock_transfers?.destination_type;
            if (dest === 'WH') issue_camp += qty;
            else if (dest === 'CONTINGENCY') issue_contingency += qty;
            else if (dest === 'PARTNER') issue_inst += qty;
          }
        }
      }

      for (const d of dpDists) {
        for (const di of d.distribution_items || []) {
          if (di.product_id === p.id) {
            issue_beneficiary += Number(di.quantity) || 0;
            hh += Number(di.total_hh) || 0;
          }
        }
      }

      const totalIn = opening + rcv_unhcr + rcv_contingency + rcv_camp;
      const totalOut = shortage + issue_beneficiary + issue_camp + issue_contingency + issue_inst;

      newMatrix[dp.id][p.id] = {
        opening,
        rcv_unhcr,
        rcv_contingency,
        rcv_camp,
        shortage,
        issue_beneficiary,
        issue_camp,
        issue_contingency,
        issue_inst,
        hh,
        closing: totalIn - totalOut,
      };
    });
  });

  return newMatrix;
}

export default function GeneralReportingBuilder() {
  const [products, setProducts] = useState<any[]>([]);
  const [allDps, setAllDps] = useState<any[]>([]);
  const [canvasDps, setCanvasDps] = useState<any[]>([]);
  const [selectedAvailableDps, setSelectedAvailableDps] = useState<string[]>([]);
  const [dpSearch, setDpSearch] = useState('');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingData, setIsProcessingData] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isSavingGlobal, setIsSavingGlobal] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  const [rawTxns, setRawTxns] = useState<any[]>([]);
  const [rawDists, setRawDists] = useState<any[]>([]);
  const [loadedEndDate, setLoadedEndDate] = useState<string>('');
  const [matrixData, setMatrixData] = useState<MatrixDict>({});

  // Global Theme & Report Settings
  const [headerTheme, setHeaderTheme] = useState<HeaderThemeDict>(DEFAULT_HEADER_COLORS);
  const [sectionTheme, setSectionTheme] = useState<SectionThemeConfig>(DEFAULT_SECTION_COLORS);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);

  const [reportSettings, setReportSettings] = useState({ hideZeroes: true });
  const [productColSettings, setProductColSettings] = useState<ProductColDict>({});
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsProdSearch, setSettingsProdSearch] = useState('');
  const [settingsMasterPwd, setSettingsMasterPwd] = useState('');
  const [settingsPwdErr, setSettingsPwdErr] = useState('');

  // Custom DP Grouping States
  const [savedDpGroups, setSavedDpGroups] = useState<GroupDict>({});
  const [newGroupName, setNewGroupName] = useState('');
  const [groupTab, setGroupTab] = useState<'load' | 'save'>('load');
  const [selectedGroupSelect, setSelectedGroupSelect] = useState('');

  // Delete Group Modal
  const [isDeleteGroupModalOpen, setIsDeleteGroupModalOpen] = useState(false);
  const [deleteGroupStep, setDeleteGroupStep] = useState(1);
  const [groupToDelete, setGroupToDelete] = useState('');

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMsg({ text, type });
    setTimeout(() => setStatusMsg({ text: '', type: '' }), 4500);
  };

  const fetchMasterData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/reporting/general?mode=master', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load report builder.');

      const prodData = data.products || [];
      const dpData = data.distribution_points || [];
      const dbConfig = data.config || {};

      if (data.month_start_gmt6) setStartDate((prev) => prev || data.month_start_gmt6);
      if (data.today_gmt6) setEndDate((prev) => prev || data.today_gmt6);

      const loadedGroups: GroupDict =
        dbConfig?.dp_groups && typeof dbConfig.dp_groups === 'object' ? dbConfig.dp_groups : {};
      const loadedReportSettings =
        dbConfig?.report_settings && typeof dbConfig.report_settings.hideZeroes === 'boolean'
          ? { hideZeroes: dbConfig.report_settings.hideZeroes }
          : { hideZeroes: true };
      const loadedProdCols: ProductColDict =
        dbConfig?.product_columns && typeof dbConfig.product_columns === 'object'
          ? { ...dbConfig.product_columns }
          : {};

      const mergedProdCols: ProductColDict = { ...loadedProdCols };
      prodData.forEach((p: any) => {
        if (!mergedProdCols[p.id]) {
          mergedProdCols[p.id] = {};
          REPORT_COLUMNS.forEach((col) => {
            mergedProdCols[p.id][col.key] = true;
          });
        } else {
          REPORT_COLUMNS.forEach((col) => {
            if (typeof mergedProdCols[p.id][col.key] !== 'boolean') {
              mergedProdCols[p.id][col.key] = true;
            }
          });
        }
      });

      setProducts(prodData);
      setAllDps(dpData);
      setCanvasDps(dpData);
      setSavedDpGroups(loadedGroups);
      setReportSettings(loadedReportSettings);
      setProductColSettings(mergedProdCols);
      setHeaderTheme(mergeHeaderTheme(dbConfig?.header_theme));
      setSectionTheme(mergeSectionTheme(dbConfig?.section_theme));
    } catch (err: any) {
      showNotice(err?.message || 'Unable to load master report configuration.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMasterData();
  }, [fetchMasterData]);

  const fetchServerLedgerData = useCallback(async (targetEndDate: string) => {
    if (!targetEndDate) return;
    setIsProcessingData(true);
    try {
      const res = await fetch(
        `/api/reporting/general?mode=data&endDate=${encodeURIComponent(targetEndDate)}`,
        { cache: 'no-store' }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to compute report data.');

      setRawTxns(data.txns || []);
      setRawDists(data.dists || []);
      setLoadedEndDate(targetEndDate);
    } catch (err: any) {
      showNotice(err?.message || 'Error fetching report transactions.', 'error');
    } finally {
      setIsProcessingData(false);
    }
  }, []);

  useEffect(() => {
    if (endDate && products.length > 0 && endDate !== loadedEndDate) {
      fetchServerLedgerData(endDate);
    }
  }, [endDate, products.length, loadedEndDate, fetchServerLedgerData]);

  useEffect(() => {
    if (canvasDps.length > 0 && startDate && endDate && products.length > 0 && loadedEndDate) {
      const computed = computeMatrixForPeriod(
        startDate,
        endDate,
        canvasDps,
        products,
        rawTxns,
        rawDists
      );
      setMatrixData(computed);
    } else if (canvasDps.length === 0) {
      setMatrixData({});
    }
  }, [canvasDps, startDate, endDate, products, rawTxns, rawDists, loadedEndDate]);

  const callSaveApi = async (action: string, payload: any, masterPassword?: string) => {
    setIsSavingGlobal(true);
    try {
      const res = await fetch('/api/reporting/general', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ action, payload, masterPassword }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return { ok: false, error: 'Session expired.' };
      }
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Failed to save globally.' };
      return { ok: true, message: data.message };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network error while saving.' };
    } finally {
      setIsSavingGlobal(false);
    }
  };

  const getDisplayValue = (val: number, colKey: string, productId: string) => {
    if (productColSettings[productId] && productColSettings[productId][colKey] === false) return '';
    if (val === 0 && reportSettings.hideZeroes && colKey !== 'opening' && colKey !== 'closing') {
      return '';
    }
    return val;
  };

  const handleDragStart = (e: React.DragEvent, dp: any, source: 'available' | 'canvas') => {
    e.dataTransfer.setData('dp', JSON.stringify(dp));
    e.dataTransfer.setData('source', source);
  };

  const handleDropOnCanvas = (e: React.DragEvent) => {
    e.preventDefault();
    const dpStr = e.dataTransfer.getData('dp');
    const source = e.dataTransfer.getData('source');
    if (!dpStr || source === 'canvas') return;
    const dp = JSON.parse(dpStr);
    if (!canvasDps.find((c) => c.id === dp.id)) setCanvasDps((prev) => [...prev, dp]);
  };

  const handleDropOnAvailable = (e: React.DragEvent) => {
    e.preventDefault();
    const dpStr = e.dataTransfer.getData('dp');
    const source = e.dataTransfer.getData('source');
    if (!dpStr || source === 'available') return;
    const dp = JSON.parse(dpStr);
    setCanvasDps((prev) => prev.filter((d) => d.id !== dp.id));
  };

  const toggleDpSelection = (dpId: string) => {
    setSelectedAvailableDps((prev) =>
      prev.includes(dpId) ? prev.filter((id) => id !== dpId) : [...prev, dpId]
    );
  };

  const addSelectedToCanvas = () => {
    const dpsToAdd = allDps.filter(
      (dp) => selectedAvailableDps.includes(dp.id) && !canvasDps.find((c) => c.id === dp.id)
    );
    setCanvasDps((prev) => [...prev, ...dpsToAdd]);
    setSelectedAvailableDps([]);
  };

  const addAllToCanvas = () => {
    setCanvasDps((prev) => {
      const next = [...prev];
      allDps.forEach((dp) => {
        if (!next.find((c) => c.id === dp.id)) next.push(dp);
      });
      return next;
    });
  };

  const dpIdsToSaveAsGroup =
    selectedAvailableDps.length > 0 ? selectedAvailableDps : canvasDps.map((dp) => dp.id);

  const handleSaveGroup = async () => {
    const trimmedName = newGroupName.trim();
    if (!trimmedName || dpIdsToSaveAsGroup.length === 0) return;

    const newGroups: GroupDict = { ...savedDpGroups, [trimmedName]: dpIdsToSaveAsGroup };
    const res = await callSaveApi('save_dp_groups', { dp_groups: newGroups });
    if (!res.ok) {
      showNotice(res.error || 'Failed to save DP group.', 'error');
      return;
    }

    setSavedDpGroups(newGroups);
    setNewGroupName('');
    setGroupTab('load');
    setSelectedGroupSelect(trimmedName);

    const orderedDps = dpIdsToSaveAsGroup
      .map((id) => allDps.find((dp) => dp.id === id))
      .filter(Boolean);
    setCanvasDps(orderedDps);
    setSelectedAvailableDps([]);
    showNotice(`DP Group "${trimmedName}" saved globally for all users!`, 'success');
  };

  const handleLoadGroup = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const groupName = e.target.value;
    setSelectedGroupSelect(groupName);
    if (groupName && savedDpGroups[groupName]) {
      const ordered = savedDpGroups[groupName]
        .map((id) => allDps.find((dp) => dp.id === id))
        .filter(Boolean);
      setCanvasDps(ordered);
      setSelectedAvailableDps([]);
    } else {
      setCanvasDps([]);
    }
  };

  const confirmDeleteGroup = async () => {
    if (!groupToDelete) return;
    const newGroups: GroupDict = { ...savedDpGroups };
    delete newGroups[groupToDelete];

    const res = await callSaveApi('save_dp_groups', { dp_groups: newGroups });
    if (!res.ok) {
      showNotice(res.error || 'Failed to delete group.', 'error');
      return;
    }

    setSavedDpGroups(newGroups);
    setSelectedGroupSelect('');
    setIsDeleteGroupModalOpen(false);
    showNotice(`DP Group "${groupToDelete}" deleted globally.`, 'success');
    setGroupToDelete('');
  };

  const saveSettingsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsPwdErr('');

    if (!settingsMasterPwd.trim()) {
      setSettingsPwdErr('Common Master Password is required to save Report Settings.');
      return;
    }

    const res = await callSaveApi(
      'save_report_settings',
      {
        report_settings: reportSettings,
        product_columns: productColSettings,
      },
      settingsMasterPwd
    );

    if (!res.ok) {
      setSettingsPwdErr(res.error || 'Verification failed.');
      return;
    }

    setIsSettingsModalOpen(false);
    setSettingsMasterPwd('');
    setSettingsPwdErr('');
    showNotice(res.message || 'Report Data Settings saved globally for all users!', 'success');
  };

  const saveThemeConfig = async () => {
    const res = await callSaveApi('save_theme', {
      header_theme: headerTheme,
      section_theme: sectionTheme,
    });
    if (!res.ok) {
      showNotice(res.error || 'Failed to save theme.', 'error');
      return;
    }
    setIsThemeModalOpen(false);
    showNotice(res.message || 'Matrix Colors saved globally for all users!', 'success');
  };

  const handleToggleProductColumn = (productId: string, colKey: string) => {
    setProductColSettings((prev) => {
      const existing: BoolDict = prev[productId] ? { ...prev[productId] } : {};
      REPORT_COLUMNS.forEach((c) => {
        if (typeof existing[c.key] !== 'boolean') existing[c.key] = true;
      });
      existing[colKey] = !existing[colKey];
      return { ...prev, [productId]: existing };
    });
  };

  const handleToggleProductAll = (productId: string, state: boolean) => {
    setProductColSettings((prev) => {
      const nextProdState: BoolDict = {};
      REPORT_COLUMNS.forEach((c) => {
        nextProdState[c.key] = state;
      });
      return { ...prev, [productId]: nextProdState };
    });
  };

  const handleExportExcel = async () => {
    if (canvasDps.length === 0 || !startDate || !endDate) return;
    setIsExportingExcel(true);

    try {
      const workbook = new ExcelJS.Workbook();
      const dateList = getDatesInRange(startDate, endDate);
      const totalCols = 4 + canvasDps.length * 11 + 11;

      const buildSheet = (
        sheetName: string,
        dataMatrix: MatrixDict,
        isMonthly: boolean,
        specDate?: string
      ) => {
        const sheet = workbook.addWorksheet(sheetName, {
          views: [{ state: 'frozen', xSplit: 4, ySplit: 5 }],
        });

        sheet.addRow(
          isMonthly
            ? [`Monthly Report: ${formatMonthsInRange(startDate, endDate)}`]
            : ['Daily Report']
        );
        sheet.addRow(
          isMonthly
            ? [`Date Range: ${formatDisplayDate(startDate)} to ${formatDisplayDate(endDate)}`]
            : [`Date: ${formatDisplayDate(specDate || '')}`]
        );
        const row3 = sheet.addRow([]);
        row3.height = 10;

        sheet.mergeCells(1, 1, 1, totalCols);
        sheet.mergeCells(2, 1, 2, totalCols);

        const titleCell1 = sheet.getCell(1, 1);
        titleCell1.font = { bold: true, size: 14, color: { argb: 'FF1e293b' } };
        titleCell1.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

        const titleCell2 = sheet.getCell(2, 1);
        titleCell2.font = { bold: true, size: 11, color: { argb: 'FF475569' } };
        titleCell2.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

        sheet.addRow([]);

        sheet.mergeCells('A4:D4');
        const masterCell = sheet.getCell('A4');
        masterCell.value = 'PRODUCT MASTER DATA';
        masterCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        masterCell.font = { bold: true, size: 12, color: { argb: 'FF1e293b' } };
        masterCell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF' + sectionTheme.master.replace('#', '') },
        };
        masterCell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };

        let startCol = 5;
        canvasDps.forEach((dp, idx) => {
          const endCol = startCol + 10;
          sheet.mergeCells(4, startCol, 4, endCol);
          const dpCell = sheet.getCell(4, startCol);
          dpCell.value = dp.name;
          dpCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          dpCell.font = { bold: true, size: 12, color: { argb: 'FF000000' } };
          dpCell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: {
              argb: 'FF' + sectionTheme.dps[idx % sectionTheme.dps.length].replace('#', ''),
            },
          };
          dpCell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
          };
          startCol = endCol + 1;
        });

        sheet.mergeCells(4, startCol, 4, startCol + 10);
        const accCell = sheet.getCell(4, startCol);
        accCell.value = 'ACCUMULATED TOTAL';
        accCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        accCell.font = { bold: true, size: 12, color: { argb: 'FF000000' } };
        accCell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF' + sectionTheme.accumulated.replace('#', '') },
        };
        accCell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };

        const headerNames = ['SL No.', 'Name of Items', 'Product Code', 'Unit'];
        canvasDps.forEach(() => REPORT_COLUMNS.forEach((c) => headerNames.push(c.name)));
        REPORT_COLUMNS.forEach((c) => headerNames.push(c.name));

        const row5 = sheet.addRow(headerNames);
        row5.eachCell((cell, colNum) => {
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          cell.font = { bold: true, size: 10 };
          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
          };

          if (colNum <= 4) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FF' + sectionTheme.master.replace('#', '') },
            };
            cell.font = { bold: true, size: 10, color: { argb: 'FF1e293b' } };
          } else {
            const relativeIndex = (colNum - 5) % 11;
            const colKey = REPORT_COLUMNS[relativeIndex].key;
            const theme = headerTheme[colKey] || DEFAULT_HEADER_COLORS[colKey];
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FF' + theme.bg.replace('#', '') },
            };
            cell.font = {
              bold: true,
              size: 10,
              color: { argb: 'FF' + theme.text.replace('#', '') },
            };
          }
        });

        products.forEach((product, idx) => {
          const rowData: any[] = [idx + 1, product.name, product.code, product.unit_type];
          const accTotals: { [key: string]: number } = {};
          REPORT_COLUMNS.forEach((col) => {
            accTotals[col.key] = 0;
          });

          canvasDps.forEach((dp) => {
            const dpData = dataMatrix[dp.id]?.[product.id] || {};
            REPORT_COLUMNS.forEach((col) => {
              const val = dpData[col.key] || 0;
              rowData.push(getDisplayValue(val, col.key, product.id));
              accTotals[col.key] += val;
            });
          });

          REPORT_COLUMNS.forEach((col) => {
            rowData.push(getDisplayValue(accTotals[col.key] || 0, col.key, product.id));
          });

          const dataRow = sheet.addRow(rowData);
          dataRow.eachCell((cell, colNum) => {
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFcbd5e1' } },
              left: { style: 'thin', color: { argb: 'FFcbd5e1' } },
              bottom: { style: 'thin', color: { argb: 'FFcbd5e1' } },
              right: { style: 'thin', color: { argb: 'FFcbd5e1' } },
            };
            cell.alignment = {
              vertical: 'middle',
              horizontal: colNum > 4 ? 'right' : 'left',
            };
            if (colNum === 1 || colNum === 3 || colNum === 4) {
              cell.alignment.horizontal = 'center';
            }

            if (colNum <= 4) {
              cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FF' + sectionTheme.master.replace('#', '') },
              };
              cell.font = { color: { argb: 'FF1e293b' }, bold: true };
            } else if (colNum > 4 + canvasDps.length * 11) {
              cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FF' + sectionTheme.accumulated.replace('#', '') },
              };
            } else {
              const dpIdx = Math.floor((colNum - 5) / 11);
              cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: {
                  argb:
                    'FF' + sectionTheme.dps[dpIdx % sectionTheme.dps.length].replace('#', ''),
                },
              };
            }

            if (colNum > 4 && typeof cell.value === 'number' && cell.value < 0) {
              cell.font = { color: { argb: 'FFFF0000' }, bold: true };
            }
          });
        });

        sheet.getColumn(1).width = 8;
        sheet.getColumn(2).width = 35;
        sheet.getColumn(3).width = 18;
        sheet.getColumn(4).width = 12;
        for (let i = 5; i <= headerNames.length; i++) sheet.getColumn(i).width = 14;
      };

      buildSheet('Monthly', matrixData, true);

      for (const dateStr of dateList) {
        const displayDate = dateStr.split('-').reverse().join('.');
        const dailyMatrix = computeMatrixForPeriod(
          dateStr,
          dateStr,
          canvasDps,
          products,
          rawTxns,
          rawDists
        );
        buildSheet(displayDate, dailyMatrix, false, dateStr);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      saveAs(new Blob([buffer]), `General_Report_${startDate}_to_${endDate}.xlsx`);
      showNotice(`Excel exported (${dateList.length + 1} sheets)!`, 'success');
    } catch {
      showNotice('Failed to export Excel report.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (canvasDps.length === 0) return;

    const totalColsForPdf = 4 + canvasDps.length * 11 + 11;
    const pdfWidth = Math.max(2384, totalColsForPdf * 60 + 100);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [pdfWidth, 1684] });

    doc.setFontSize(22);
    doc.text(`Monthly Report: ${formatMonthsInRange(startDate, endDate)}`, 40, 40);
    doc.setFontSize(12);
    doc.text(
      `Date Range: ${formatDisplayDate(startDate)} to ${formatDisplayDate(
        endDate
      )}   |   Generated: ${getGmt6NowDisplay()}`,
      40,
      60
    );

    const head1: any[] = [
      {
        content: 'PRODUCT MASTER DATA',
        colSpan: 4,
        styles: {
          halign: 'center',
          fillColor: hexToRgb(sectionTheme.master),
          textColor: [30, 41, 59],
        },
      },
    ];
    canvasDps.forEach((dp, idx) => {
      const dpColor = hexToRgb(sectionTheme.dps[idx % sectionTheme.dps.length]);
      head1.push({
        content: dp.name,
        colSpan: 11,
        styles: { halign: 'center', fillColor: dpColor, textColor: [0, 0, 0] },
      });
    });
    head1.push({
      content: 'ACCUMULATED TOTAL',
      colSpan: 11,
      styles: {
        halign: 'center',
        fillColor: hexToRgb(sectionTheme.accumulated),
        textColor: [0, 0, 0],
      },
    });

    const head2 = ['SL', 'Name of Items', 'Product Code', 'Unit'];
    canvasDps.forEach(() => REPORT_COLUMNS.forEach((c) => head2.push(c.name)));
    REPORT_COLUMNS.forEach((c) => head2.push(c.name));

    const body: any[] = [];
    products.forEach((product, idx) => {
      const row: any[] = [idx + 1, product.name, product.code, product.unit_type];
      const accTotals: { [key: string]: number } = {};
      REPORT_COLUMNS.forEach((col) => {
        accTotals[col.key] = 0;
      });

      canvasDps.forEach((dp) => {
        const dpData = matrixData[dp.id]?.[product.id] || {};
        REPORT_COLUMNS.forEach((col) => {
          const rawVal = dpData[col.key] || 0;
          const displayVal = getDisplayValue(rawVal, col.key, product.id);
          row.push(displayVal === '' ? '-' : displayVal);
          accTotals[col.key] += rawVal;
        });
      });
      REPORT_COLUMNS.forEach((col) => {
        const accDisplay = getDisplayValue(accTotals[col.key] || 0, col.key, product.id);
        row.push(accDisplay === '' ? '-' : accDisplay);
      });
      body.push(row);
    });

    autoTable(doc, {
      head: [head1, head2],
      body,
      startY: 80,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
      headStyles: {
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        lineWidth: 0.1,
        lineColor: [200, 200, 200],
        halign: 'center',
        valign: 'middle',
      },
      bodyStyles: { valign: 'middle' },
      didParseCell(data) {
        if (data.section === 'head' && data.row.index === 1) {
          if (data.column.index <= 3) {
            data.cell.styles.fillColor = hexToRgb(sectionTheme.master);
            data.cell.styles.textColor = [30, 41, 59];
          } else {
            const relativeIndex = (data.column.index - 4) % 11;
            const colKey = REPORT_COLUMNS[relativeIndex].key;
            const theme = headerTheme[colKey] || DEFAULT_HEADER_COLORS[colKey];
            data.cell.styles.fillColor = hexToRgb(theme.bg);
            data.cell.styles.textColor = hexToRgb(theme.text);
          }
        }
        if (data.section === 'body') {
          if (data.column.index === 0 || data.column.index === 2 || data.column.index === 3) {
            data.cell.styles.halign = 'center';
          } else if (data.column.index === 1) {
            data.cell.styles.halign = 'left';
          } else {
            data.cell.styles.halign = 'right';
          }

          if (data.column.index <= 3) {
            data.cell.styles.fillColor = hexToRgb(sectionTheme.master);
            data.cell.styles.textColor = [30, 41, 59];
          } else if (data.column.index > 3 + canvasDps.length * 11) {
            data.cell.styles.fillColor = hexToRgb(sectionTheme.accumulated);
          } else {
            const dpIdx = Math.floor((data.column.index - 4) / 11);
            data.cell.styles.fillColor = hexToRgb(sectionTheme.dps[dpIdx % sectionTheme.dps.length]);
          }
        }
      },
    });

    doc.save(`General_Report_Monthly_${startDate}_to_${endDate}.pdf`);
  };

  const availableDps = useMemo(() => {
    const q = dpSearch.trim().toLowerCase();
    return allDps.filter((dp) => {
      if (canvasDps.some((c) => c.id === dp.id)) return false;
      if (!q) return true;
      return (
        String(dp.name || '').toLowerCase().includes(q) ||
        String(dp.code || '').toLowerCase().includes(q)
      );
    });
  }, [allDps, canvasDps, dpSearch]);

  const filteredSettingsProducts = useMemo(() => {
    const q = settingsProdSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.code || '').toLowerCase().includes(q)
    );
  }, [products, settingsProdSearch]);

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Gradient Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Layers size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                General Matrix Report Builder
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Interactive DP matrix builder, Master-Password settings &amp; multi-sheet Excel/PDF
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => endDate && fetchServerLedgerData(endDate)}
              disabled={isProcessingData || !endDate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw size={14} className={isProcessingData ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={canvasDps.length === 0 || isProcessingData || isExportingExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition disabled:opacity-45 cursor-pointer"
            >
              {isExportingExcel ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FileSpreadsheet size={14} />
              )}
              <span>{isExportingExcel ? 'Building...' : 'Export Excel'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              disabled={canvasDps.length === 0 || isProcessingData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition disabled:opacity-45 cursor-pointer"
            >
              <FileText size={14} />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* Floating Gradient Toast */}
      {statusMsg.text && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              statusMsg.type === 'error'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMsg.type === 'error' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{statusMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMsg({ text: '', type: '' })}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <div className="max-w-[1680px] mx-auto p-3.5 sm:p-5 space-y-5">
        {/* DEDICATED FULL-WIDTH ROW 1: SPACIOUS SPORTY DATE RANGE */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-amber-600" />
              <h3 className="text-xs sm:text-sm font-black text-slate-800 uppercase tracking-wider">
                1. Date Range (GMT+6)
              </h3>
            </div>
            {startDate && endDate && (
              <span className="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full">
                {formatMonthsInRange(startDate, endDate)} ({formatDisplayDate(startDate)} →{' '}
                {formatDisplayDate(endDate)})
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SportyDatePicker
              label="Date From (GMT+6)"
              value={startDate}
              onChange={(d) => {
                setStartDate(d);
                if (endDate && d > endDate) setEndDate(d);
              }}
              required
            />
            <SportyDatePicker
              label="Date To (Inclusive • GMT+6)"
              value={endDate}
              onChange={(d) => {
                setEndDate(d);
                if (startDate && d < startDate) setStartDate(d);
              }}
              align="right"
              required
            />
          </div>
        </div>

        {/* ROW 2: DP GROUP MANAGER + AVAILABLE DPS (LEFT) & REPORT MATRIX CANVAS (RIGHT) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* LEFT PANEL (5 cols): DP Group Manager + Available DPs */}
          <div className="xl:col-span-5 flex flex-col gap-4">
            {/* DP Group Manager */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderKanban size={15} className="text-emerald-600" />
                  <h3 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                    DP Group Manager
                  </h3>
                </div>
                <span className="text-[9.5px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full uppercase">
                  Global DB
                </span>
              </div>

              <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setGroupTab('load')}
                  className={`text-[11px] font-black py-1.5 rounded-lg transition cursor-pointer ${
                    groupTab === 'load'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Load Group
                </button>
                <button
                  type="button"
                  onClick={() => setGroupTab('save')}
                  className={`text-[11px] font-black py-1.5 rounded-lg transition cursor-pointer ${
                    groupTab === 'save'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Save Group
                </button>
              </div>

              {groupTab === 'load' ? (
                <div className="space-y-2">
                  <label className="block text-[10.5px] font-bold text-slate-500">
                    Auto-fill canvas from saved group:
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={selectedGroupSelect}
                      onChange={handleLoadGroup}
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      <option value="">-- Select Saved Group --</option>
                      {Object.keys(savedDpGroups).map((g) => (
                        <option key={g} value={g}>
                          {g} ({savedDpGroups[g]?.length || 0} DPs)
                        </option>
                      ))}
                    </select>
                    {selectedGroupSelect && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroupToDelete(selectedGroupSelect);
                          setDeleteGroupStep(1);
                          setIsDeleteGroupModalOpen(true);
                        }}
                        className="p-2 bg-rose-50 text-rose-600 border border-rose-200 rounded-xl hover:bg-rose-600 hover:text-white transition cursor-pointer shrink-0"
                        title="Delete Group"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {dpIdsToSaveAsGroup.length === 0 ? (
                    <p className="text-[11px] text-amber-800 font-bold bg-amber-50 p-2.5 rounded-xl border border-amber-200 text-center">
                      Select DPs below or add DPs to canvas first.
                    </p>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        placeholder={`Save ${dpIdsToSaveAsGroup.length} DPs as group name...`}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={handleSaveGroup}
                        disabled={isSavingGlobal || !newGroupName.trim()}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black rounded-xl shadow-xs transition disabled:opacity-45 cursor-pointer"
                      >
                        {isSavingGlobal ? 'Saving...' : 'Save Global Group'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Available DPs Chips Box */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col flex-1 overflow-hidden">
              <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap justify-between items-center gap-2">
                <h3 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                  2. Available DPs ({availableDps.length})
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="relative">
                    <Search
                      size={12}
                      className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={dpSearch}
                      onChange={(e) => setDpSearch(e.target.value)}
                      placeholder="Filter DPs..."
                      className="pl-7 pr-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold w-32 sm:w-36 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={addSelectedToCanvas}
                    disabled={selectedAvailableDps.length === 0}
                    className="text-[10.5px] font-black text-white bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 rounded-lg shadow-2xs disabled:opacity-40 cursor-pointer"
                  >
                    Add Selected ({selectedAvailableDps.length})
                  </button>
                  <button
                    type="button"
                    onClick={addAllToCanvas}
                    className="text-[10.5px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 px-2.5 py-1.5 rounded-lg cursor-pointer"
                  >
                    Add All
                  </button>
                </div>
              </div>

              <div
                className="p-3.5 flex flex-wrap gap-2 bg-slate-50/40 max-h-48 overflow-y-auto custom-scrollbar"
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDropOnAvailable}
              >
                {isLoading ? (
                  <div className="w-full py-6 text-center text-xs font-bold text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 size={16} className="animate-spin text-indigo-600" /> Loading DPs...
                  </div>
                ) : availableDps.length === 0 ? (
                  <div className="w-full border-2 border-dashed border-slate-200 rounded-xl p-5 text-center text-xs font-bold text-slate-400 bg-white">
                    All Distribution Points are already placed on the canvas.
                  </div>
                ) : (
                  availableDps.map((dp) => {
                    const isSelected = selectedAvailableDps.includes(dp.id);
                    return (
                      <div
                        key={dp.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, dp, 'available')}
                        onClick={() => toggleDpSelection(dp.id)}
                        className={`px-3 py-1.5 border rounded-xl shadow-2xs cursor-grab active:cursor-grabbing transition flex items-center gap-2 select-none ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-400'
                            : 'border-slate-200 bg-white hover:border-indigo-300 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          readOnly
                          className="w-3.5 h-3.5 accent-indigo-600 pointer-events-none"
                        />
                        <span className="font-bold text-xs whitespace-nowrap">{dp.name}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL (7 cols): Canvas + Master-Password Report Settings + Colors */}
          <div
            className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col min-h-[280px] overflow-hidden"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropOnCanvas}
          >
            <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap justify-between items-center gap-2">
              <h3 className="text-xs font-black text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                <Layers size={15} />
                <span>3. Report Matrix Canvas ({canvasDps.length} DPs)</span>
              </h3>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsMasterPwd('');
                    setSettingsPwdErr('');
                    setSettingsProdSearch('');
                    setIsSettingsModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-1.5 rounded-xl shadow-2xs transition cursor-pointer"
                >
                  <Settings size={13} />
                  <span>Report Settings</span>
                  <KeyRound size={11} className="text-amber-700" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsThemeModalOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 px-3 py-1.5 rounded-xl shadow-2xs transition cursor-pointer"
                >
                  <Palette size={13} className="text-indigo-600" />
                  <span>Colors</span>
                </button>

                {canvasDps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCanvasDps([])}
                    className="text-[11px] font-extrabold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 p-4 bg-slate-50/40 overflow-y-auto custom-scrollbar">
              <div className="w-full h-full border-2 border-dashed border-indigo-200 bg-indigo-50/40 rounded-2xl p-4 flex flex-wrap gap-2.5 items-start content-start min-h-[210px]">
                {canvasDps.length === 0 ? (
                  <div className="w-full h-full min-h-[170px] flex flex-col items-center justify-center text-slate-400 text-center">
                    <span className="text-4xl mb-2 opacity-60">📥</span>
                    <p className="text-sm font-black text-slate-600">
                      Drag or add Distribution Points here
                    </p>
                    <p className="text-xs mt-0.5">
                      Columns will appear in this exact order on web, Excel &amp; PDF
                    </p>
                  </div>
                ) : (
                  <>
                    {canvasDps.map((dp, index) => (
                      <div
                        key={dp.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, dp, 'canvas')}
                        className="bg-gradient-to-r from-indigo-600 to-blue-600 text-white pl-2.5 pr-2 py-1.5 rounded-xl text-xs font-black shadow-sm cursor-grab active:cursor-grabbing flex items-center gap-2 shrink-0"
                      >
                        <span className="bg-black/25 w-5 h-5 flex items-center justify-center rounded-md text-[10px]">
                          {index + 1}
                        </span>
                        <span className="whitespace-nowrap">{dp.name}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCanvasDps((prev) => prev.filter((d) => d.id !== dp.id));
                          }}
                          className="p-0.5 rounded hover:bg-white/20 cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}

                    <div className="bg-gradient-to-r from-rose-600 to-red-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-black shadow-sm uppercase tracking-wider flex items-center gap-1.5 border border-rose-400 shrink-0">
                      <span>∑</span> Accumulated Total
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM SECTION: LIVE MATRIX PREVIEW */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[640px] overflow-hidden relative">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-900 text-white flex flex-wrap justify-between items-center gap-2 shrink-0">
            <div className="flex items-center gap-3">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                4. Live Matrix Preview ({products.length} Items × {canvasDps.length} DPs)
              </h3>
              {isProcessingData && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-300 animate-pulse">
                  <Loader2 size={13} className="animate-spin" /> Computing...
                </span>
              )}
            </div>
            <span className="text-[11px] font-bold text-emerald-300">
              {startDate && endDate
                ? `${formatDisplayDate(startDate)} → ${formatDisplayDate(endDate)}`
                : 'Select Date Range'}
            </span>
          </div>

          <div className="flex-1 overflow-auto custom-scrollbar w-full relative">
            {canvasDps.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 bg-slate-50/50 p-10 text-center">
                <span className="text-5xl mb-3 opacity-50">📊</span>
                <p className="text-sm font-black text-slate-600">
                  Canvas is empty. Add Distribution Points above to generate the matrix.
                </p>
              </div>
            ) : (
              <table className="w-max min-w-full text-left border-collapse border-spacing-0">
                <thead className="sticky top-0 z-30 shadow-sm">
                  <tr>
                    <th
                      colSpan={4}
                      className="p-2.5 border-r border-b border-slate-300 font-black text-xs text-center uppercase tracking-widest md:sticky md:left-0 md:z-40"
                      style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                    >
                      PRODUCT MASTER DATA
                    </th>

                    {canvasDps.map((dp, idx) => (
                      <th
                        key={dp.id}
                        colSpan={11}
                        className="p-2.5 border-r border-b border-slate-300 font-black text-xs text-center uppercase tracking-wider"
                        style={{
                          backgroundColor: sectionTheme.dps[idx % sectionTheme.dps.length],
                          color: '#0f172a',
                        }}
                      >
                        {dp.name}
                      </th>
                    ))}

                    <th
                      colSpan={11}
                      className="p-2.5 border-b border-slate-300 font-black text-xs text-center uppercase tracking-widest"
                      style={{ backgroundColor: sectionTheme.accumulated, color: '#0f172a' }}
                    >
                      ACCUMULATED TOTAL
                    </th>
                  </tr>

                  <tr>
                    <th
                      className="p-2 border-r border-b border-slate-300 font-black text-[10px] uppercase w-12 text-center md:sticky md:left-0 md:z-40"
                      style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                    >
                      SL
                    </th>
                    <th
                      className="p-2 border-r border-b border-slate-300 font-black text-[10px] uppercase w-48 md:sticky md:left-12 md:z-40"
                      style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                    >
                      Name of Items
                    </th>
                    <th
                      className="p-2 border-r border-b border-slate-300 font-black text-[10px] uppercase w-28 text-center md:sticky md:left-[240px] md:z-40"
                      style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                    >
                      Code
                    </th>
                    <th
                      className="p-2 border-r border-b border-slate-300 font-black text-[10px] uppercase w-20 text-center md:sticky md:left-[352px] md:z-40"
                      style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                    >
                      Unit
                    </th>

                    {canvasDps.map((dp) => (
                      <React.Fragment key={`cols-${dp.id}`}>
                        {REPORT_COLUMNS.map((col) => {
                          const theme = headerTheme[col.key] || DEFAULT_HEADER_COLORS[col.key];
                          return (
                            <th
                              key={`col-${dp.id}-${col.key}`}
                              className="p-2 border-r border-b border-slate-300/50 text-[9.5px] font-black text-center w-24 leading-tight"
                              style={{ backgroundColor: theme.bg, color: theme.text }}
                            >
                              {col.name}
                            </th>
                          );
                        })}
                      </React.Fragment>
                    ))}

                    {REPORT_COLUMNS.map((col) => {
                      const theme = headerTheme[col.key] || DEFAULT_HEADER_COLORS[col.key];
                      return (
                        <th
                          key={`acc-${col.key}`}
                          className="p-2 border-r border-b border-slate-300/50 text-[9.5px] font-black text-center w-24 leading-tight"
                          style={{ backgroundColor: theme.bg, color: theme.text }}
                        >
                          {col.name}
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200/60 bg-white">
                  {products.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4 + (canvasDps.length + 1) * 11}
                        className="p-10 text-center text-sm font-bold text-slate-400"
                      >
                        Loading Products...
                      </td>
                    </tr>
                  ) : (
                    products.map((product, idx) => {
                      const accTotals: { [key: string]: number } = {};
                      REPORT_COLUMNS.forEach((col) => {
                        accTotals[col.key] = 0;
                      });

                      return (
                        <tr key={product.id} className="hover:opacity-90 transition-opacity">
                          <td
                            className="p-2 border-r border-slate-300/50 text-[10.5px] font-bold text-center md:sticky md:left-0 md:z-20"
                            style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                          >
                            {idx + 1}
                          </td>
                          <td
                            className="p-2 border-r border-slate-300/50 md:sticky md:left-12 md:z-20"
                            style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                          >
                            <p
                              className="text-xs font-extrabold truncate max-w-[180px]"
                              title={product.name}
                            >
                              {product.name}
                            </p>
                          </td>
                          <td
                            className="p-2 border-r border-slate-300/50 text-center md:sticky md:left-[240px] md:z-20"
                            style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                          >
                            <span className="text-[10px] font-bold font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                              {product.code}
                            </span>
                          </td>
                          <td
                            className="p-2 border-r border-slate-400/50 text-[9.5px] font-bold text-center uppercase md:sticky md:left-[352px] md:z-20"
                            style={{ backgroundColor: sectionTheme.master, color: '#1e293b' }}
                          >
                            {product.unit_type}
                          </td>

                          {canvasDps.map((dp, dIdx) => {
                            const dpData = matrixData[dp.id]?.[product.id] || {};
                            const bgColor = sectionTheme.dps[dIdx % sectionTheme.dps.length];

                            return (
                              <React.Fragment key={`data-${dp.id}-${product.id}`}>
                                {REPORT_COLUMNS.map((col) => {
                                  const rawVal = dpData[col.key] || 0;
                                  accTotals[col.key] += rawVal;

                                  const displayVal = getDisplayValue(rawVal, col.key, product.id);
                                  const textColor =
                                    typeof displayVal === 'number' && displayVal < 0
                                      ? '#ef4444'
                                      : '#1e293b';

                                  return (
                                    <td
                                      key={`cell-${dp.id}-${product.id}-${col.key}`}
                                      className="p-2 border-r border-slate-300/50 text-right text-xs font-semibold tabular-nums"
                                      style={{ backgroundColor: bgColor, color: textColor }}
                                    >
                                      {displayVal === '' ? (
                                        <span className="opacity-30">-</span>
                                      ) : (
                                        displayVal.toLocaleString()
                                      )}
                                    </td>
                                  );
                                })}
                              </React.Fragment>
                            );
                          })}

                          {REPORT_COLUMNS.map((col) => {
                            const rawAccVal = accTotals[col.key] || 0;
                            const displayVal = getDisplayValue(rawAccVal, col.key, product.id);
                            const textColor =
                              typeof displayVal === 'number' && displayVal < 0
                                ? '#dc2626'
                                : '#0f172a';

                            return (
                              <td
                                key={`acc-data-${product.id}-${col.key}`}
                                className="p-2 border-r border-slate-300/50 text-right text-xs font-black tabular-nums"
                                style={{
                                  backgroundColor: sectionTheme.accumulated,
                                  color: textColor,
                                }}
                              >
                                {displayVal === '' ? (
                                  <span className="opacity-30">-</span>
                                ) : (
                                  displayVal.toLocaleString()
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* REPORT SETTINGS MODAL (COMMON MASTER PASSWORD PROTECTED) */}
      {isSettingsModalOpen && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !isSavingGlobal && setIsSettingsModalOpen(false)}
        >
          <form
            onSubmit={saveSettingsConfig}
            className="bg-white w-full max-w-6xl rounded-3xl shadow-2xl flex flex-col h-[90vh] overflow-hidden animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1">
                  <KeyRound size={11} /> Common Master Password Protected
                </p>
                <h3 className="font-black text-base sm:text-lg mt-0.5">
                  Global Report Data Settings
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingGlobal}
                onClick={() => setIsSettingsModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            <div className="p-4 sm:p-6 flex-1 overflow-y-auto custom-scrollbar flex flex-col space-y-4">
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 shrink-0">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reportSettings.hideZeroes}
                    onChange={(e) =>
                      setReportSettings({ ...reportSettings, hideZeroes: e.target.checked })
                    }
                    className="mt-0.5 w-5 h-5 accent-indigo-600 rounded shrink-0"
                  />
                  <div>
                    <p className="font-black text-indigo-950 text-xs sm:text-sm">
                      Global Hide &apos;0&apos; Values (Leave Blank)
                    </p>
                    <p className="text-[11px] font-semibold text-indigo-700/85 mt-0.5">
                      Replaces 0 with blank (-) in the middle 9 columns (keeps Opening &amp; Closing
                      Balance visible).
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex-1 flex flex-col min-h-[260px]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 shrink-0">
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-slate-900">
                      Product-Specific Column Visibility
                    </h4>
                    <p className="text-[11px] text-slate-500 font-semibold">
                      Untick columns you want hidden for specific products (e.g., LPG or NFI).
                    </p>
                  </div>
                  <div className="relative sm:w-60">
                    <Search
                      size={13}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={settingsProdSearch}
                      onChange={(e) => setSettingsProdSearch(e.target.value)}
                      placeholder="Search product..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl w-full overflow-auto custom-scrollbar bg-slate-50 flex-1">
                  <table className="w-max min-w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 border-b border-slate-200 sticky top-0 z-20">
                      <tr>
                        <th className="p-3 font-black text-slate-700 md:sticky md:left-0 bg-slate-100 border-r border-slate-200 z-30 min-w-[200px]">
                          Product Name
                        </th>
                        <th className="p-2 text-center border-r border-slate-200 w-20 text-[10px] font-black text-slate-500 uppercase">
                          Quick
                        </th>
                        {REPORT_COLUMNS.map((col) => (
                          <th
                            key={col.key}
                            className="p-2 text-[9px] font-black text-slate-600 uppercase text-center border-r border-slate-200 w-20 whitespace-normal leading-tight"
                          >
                            {col.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredSettingsProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td
                            className="p-2.5 font-extrabold text-slate-800 md:sticky md:left-0 bg-white border-r border-slate-200 z-10 truncate max-w-[230px]"
                            title={p.name}
                          >
                            {p.name}
                          </td>
                          <td className="p-2 border-r border-slate-200 text-center">
                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleProductAll(p.id, true)}
                                className="text-[9px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200 font-black hover:bg-emerald-100 cursor-pointer"
                              >
                                All
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleProductAll(p.id, false)}
                                className="text-[9px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-200 font-black hover:bg-slate-200 cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          </td>
                          {REPORT_COLUMNS.map((col) => {
                            const isChecked = productColSettings[p.id]?.[col.key] ?? true;
                            return (
                              <td
                                key={col.key}
                                className={`p-2.5 text-center border-r border-slate-100 ${
                                  isChecked ? 'bg-white' : 'bg-rose-50/40'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleProductColumn(p.id, col.key)}
                                  className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-200 bg-amber-50/80 shrink-0 space-y-2.5">
              {settingsPwdErr && (
                <div className="p-2.5 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 text-xs font-bold">
                  ⚠️ {settingsPwdErr}
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase text-amber-950 shrink-0">
                    <KeyRound size={14} className="text-amber-700" />
                    Common Master Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={settingsMasterPwd}
                    onChange={(e) => {
                      setSettingsMasterPwd(e.target.value);
                      setSettingsPwdErr('');
                    }}
                    placeholder="Enter Common Master Password to authorize save"
                    className="flex-1 sm:max-w-xs px-3.5 py-2.5 rounded-xl bg-white border-2 border-amber-300 focus:border-indigo-600 text-xs sm:text-sm font-black text-slate-900 outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSavingGlobal}
                    onClick={() => setIsSettingsModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGlobal || !settingsMasterPwd.trim()}
                    className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs sm:text-sm shadow-md disabled:opacity-45 cursor-pointer"
                  >
                    {isSavingGlobal ? 'Verifying & Saving...' : 'Verify & Save Globally'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* THEME SETTINGS MODAL */}
      {isThemeModalOpen && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingGlobal && setIsThemeModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-base sm:text-lg">
                  Matrix Theme Configurator (Global)
                </h3>
                <p className="text-[11px] text-slate-300">
                  Customize Web, Excel &amp; PDF colors for all users
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsThemeModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 custom-scrollbar grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-black text-slate-500 uppercase tracking-wider mb-3 pb-2 border-b border-slate-200">
                  11-Column Header Colors
                </h4>
                <div className="space-y-2.5">
                  {REPORT_COLUMNS.map((col) => {
                    const colTheme = headerTheme[col.key] || DEFAULT_HEADER_COLORS[col.key];
                    return (
                      <div
                        key={col.key}
                        className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-200"
                      >
                        <span className="text-xs font-bold text-slate-800">{col.name}</span>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1 cursor-pointer">
                            <span className="text-[10px] font-bold text-slate-500">BG</span>
                            <input
                              type="color"
                              value={colTheme.bg}
                              onChange={(e) =>
                                setHeaderTheme({
                                  ...headerTheme,
                                  [col.key]: { ...colTheme, bg: e.target.value },
                                })
                              }
                              className="w-6 h-6 rounded cursor-pointer border-0 p-0"
                            />
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <span className="text-[10px] font-bold text-slate-500">Text</span>
                            <input
                              type="color"
                              value={colTheme.text}
                              onChange={(e) =>
                                setHeaderTheme({
                                  ...headerTheme,
                                  [col.key]: { ...colTheme, text: e.target.value },
                                })
                              }
                              className="w-6 h-6 rounded cursor-pointer border-0 p-0"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-black text-slate-500 uppercase tracking-wider mb-3 pb-2 border-b border-slate-200">
                  Section Soft Backgrounds
                </h4>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <span className="text-xs font-bold text-slate-800">Master Data Block</span>
                    <input
                      type="color"
                      value={sectionTheme.master}
                      onChange={(e) =>
                        setSectionTheme({ ...sectionTheme, master: e.target.value })
                      }
                      className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                    />
                  </div>
                  <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <span className="text-xs font-bold text-slate-800">
                      Accumulated Total Block
                    </span>
                    <input
                      type="color"
                      value={sectionTheme.accumulated}
                      onChange={(e) =>
                        setSectionTheme({ ...sectionTheme, accumulated: e.target.value })
                      }
                      className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                    />
                  </div>

                  <p className="text-[10px] font-black text-indigo-600 uppercase pt-2">
                    Dynamic DP Blocks (Auto-rotates)
                  </p>
                  {sectionTheme.dps.map((color, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-200"
                    >
                      <span className="text-xs font-bold text-slate-800">
                        DP Block Style #{idx + 1}
                      </span>
                      <input
                        type="color"
                        value={color}
                        onChange={(e) => {
                          const nextDps = [...sectionTheme.dps];
                          nextDps[idx] = e.target.value;
                          setSectionTheme({ ...sectionTheme, dps: nextDps });
                        }}
                        className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  setHeaderTheme(DEFAULT_HEADER_COLORS);
                  setSectionTheme(DEFAULT_SECTION_COLORS);
                }}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 bg-white px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={saveThemeConfig}
                disabled={isSavingGlobal}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-black py-2.5 px-6 rounded-xl text-xs sm:text-sm shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isSavingGlobal ? 'Saving...' : 'Save Themes Globally'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-STEP DP GROUP DELETE MODAL */}
      {isDeleteGroupModalOpen && groupToDelete && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingGlobal && setIsDeleteGroupModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
              ⚠️
            </div>
            {deleteGroupStep === 1 ? (
              <>
                <h4 className="font-black text-lg mb-2 text-slate-900">Delete DP Group?</h4>
                <p className="text-xs text-slate-600 mb-5 leading-relaxed">
                  You are about to remove global group{' '}
                  <strong className="text-indigo-700">&ldquo;{groupToDelete}&rdquo;</strong> for all
                  users.
                </p>
                <button
                  type="button"
                  onClick={() => setDeleteGroupStep(2)}
                  className="w-full bg-rose-500 hover:bg-rose-600 text-white font-black py-2.5 rounded-xl mb-2 text-xs shadow-md cursor-pointer"
                >
                  Proceed to Delete
                </button>
                <button
                  type="button"
                  onClick={() => setIsDeleteGroupModalOpen(false)}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <h4 className="font-black text-lg mb-2 text-rose-600">Final Confirmation</h4>
                <p className="text-xs text-slate-600 mb-5 bg-rose-50 p-3 rounded-xl border border-rose-200">
                  Click below to permanently delete <strong>{groupToDelete}</strong>.
                </p>
                <button
                  type="button"
                  onClick={confirmDeleteGroup}
                  disabled={isSavingGlobal}
                  className="w-full bg-rose-600 hover:bg-rose-700 text-white font-black py-2.5 rounded-xl mb-2 text-xs shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isSavingGlobal ? 'Deleting...' : 'Confirm Deletion'}
                </button>
                <button
                  type="button"
                  disabled={isSavingGlobal}
                  onClick={() => setIsDeleteGroupModalOpen(false)}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}