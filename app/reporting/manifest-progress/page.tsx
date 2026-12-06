'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx-js-style';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

type TabLayout = 'STANDARD' | 'PRODUCT_TARGETS' | 'CRI';

type ReportSection = {
  id: string;
  title: string;
  type: string;
  columns: string[];
};

type ReportTab = {
  id: string;
  tab_id?: string;
  title: string;
  layout: TabLayout;
  sections: ReportSection[];
  items: string[];
  manifestTypes: string[];
  baseTargetProduct?: string;
};

interface ReportDataDict {
  [tabId: string]: any[];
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

export default function ManifestProgressReportPage() {
  const [distributionPoints, setDistributionPoints] = useState<any[]>([]);
  const [manifestTypesList, setManifestTypesList] = useState<string[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);

  // Filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedDps, setSelectedDps] = useState<string[]>([]);
  const [dpSearch, setDpSearch] = useState('');

  // Report Configuration
  const [reportTabs, setReportTabs] = useState<ReportTab[]>([]);
  const [activeTabId, setActiveTabId] = useState('');
  const [reportData, setReportData] = useState<ReportDataDict>({});
  const [isInitLoading, setIsInitLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingGlobal, setIsSavingGlobal] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  // Add Tab Modal
  const [isAddTabOpen, setIsAddTabOpen] = useState(false);
  const [newTabTitle, setNewTabTitle] = useState('');
  const [newTabLayout, setNewTabLayout] = useState<TabLayout>('STANDARD');

  // Edit Tab Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeTabSettings, setActiveTabSettings] = useState<ReportTab | null>(null);
  const [modalProdSearch, setModalProdSearch] = useState('');

  // Master Password Protected Tab Delete Modal
  const [deleteTabTarget, setDeleteTabTarget] = useState<ReportTab | null>(null);
  const [deleteMasterPwd, setDeleteMasterPwd] = useState('');
  const [deletePwdErr, setDeletePwdErr] = useState('');
  const [isDeletingTab, setIsDeletingTab] = useState(false);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  const callApi = async (action: string, payload: any, masterPassword?: string) => {
    const res = await fetch('/api/reporting/manifest-progress', {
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
    setIsInitLoading(true);
    try {
      const res = await fetch('/api/reporting/manifest-progress', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load initial settings.');

      setDistributionPoints(data.distribution_points || []);
      setManifestTypesList(data.manifest_types || []);
      setAllProducts(data.products || []);
      setSelectedDps(data.selected_dp_ids || []);

      if (data.month_start_gmt6) setFromDate((prev) => prev || data.month_start_gmt6);
      if (data.today_gmt6) setToDate((prev) => prev || data.today_gmt6);

      const loadedTabs: ReportTab[] = data.tabs || [];
      setReportTabs(loadedTabs);
      if (loadedTabs.length > 0) {
        setActiveTabId((prev) =>
          prev && loadedTabs.some((t) => t.id === prev) ? prev : loadedTabs[0].id
        );
      }
    } catch (err: any) {
      showNotice(err?.message || 'Failed to load initial settings.', 'error');
    } finally {
      setIsInitLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const persistGlobalSettings = async (nextTabs: ReportTab[], nextSelectedDps: string[]) => {
    setIsSavingGlobal(true);
    try {
      await callApi('save_settings', { tabs: nextTabs, selected_dp_ids: nextSelectedDps });
      return true;
    } catch (err: any) {
      showNotice(err?.message || 'Failed to save global settings.', 'error');
      return false;
    } finally {
      setIsSavingGlobal(false);
    }
  };

  const handleDpToggle = (dpId: string) => {
    setSelectedDps((prev) =>
      prev.includes(dpId) ? prev.filter((id) => id !== dpId) : [...prev, dpId]
    );
  };

  const handleSaveGlobalDps = async () => {
    const ok = await persistGlobalSettings(reportTabs, selectedDps);
    if (ok) {
      showNotice(`Distribution Points (${selectedDps.length}) saved globally!`, 'success');
    }
  };

  const handleAddTab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTabTitle.trim()) return;

    const newTabId = `tab-${Date.now()}`;
    const newTab: ReportTab = {
      id: newTabId,
      tab_id: newTabId,
      title: newTabTitle.trim(),
      layout: newTabLayout,
      manifestTypes: [],
      sections: [],
      items: [],
      baseTargetProduct: '',
    };

    const nextTabs = [...reportTabs, newTab];
    const ok = await persistGlobalSettings(nextTabs, selectedDps);
    if (ok) {
      setReportTabs(nextTabs);
      setActiveTabId(newTab.id);
      setIsAddTabOpen(false);
      setNewTabTitle('');
      setNewTabLayout('STANDARD');
      setReportData({});
      showNotice(`Tab "${newTab.title}" created globally!`, 'success');
    }
  };

  const handleToggleManifestTypeSetting = (mType: string) => {
    if (!activeTabSettings) return;
    let newTypes = [...activeTabSettings.manifestTypes];
    let newSections = [...activeTabSettings.sections];

    if (newTypes.includes(mType)) {
      newTypes = newTypes.filter((t) => t !== mType);
      newSections = newSections.filter((s) => s.type !== mType);
    } else {
      newTypes.push(mType);
      if (activeTabSettings.layout === 'STANDARD') {
        newSections.push({
          id: `sec-${mType.replace(/\s+/g, '-').toLowerCase()}`,
          title: mType,
          type: mType,
          columns: ['Target', 'Achieved', 'Achievement %'],
        });
      }
    }
    setActiveTabSettings({ ...activeTabSettings, manifestTypes: newTypes, sections: newSections });
  };

  const handleToggleProductTargetItem = (prodName: string) => {
    if (!activeTabSettings) return;
    let newItems = [...activeTabSettings.items];
    let newSections = [...activeTabSettings.sections];

    if (newItems.includes(prodName)) {
      newItems = newItems.filter((i) => i !== prodName);
      newSections = newSections.filter((s) => s.title !== prodName);
    } else {
      newItems.push(prodName);
      newSections.push({
        id: `sec-prod-${prodName.replace(/\s+/g, '-').toLowerCase()}`,
        title: prodName,
        type: 'Product',
        columns: ['Target', 'Achieved', 'Achievement %'],
      });
    }
    setActiveTabSettings({ ...activeTabSettings, items: newItems, sections: newSections });
  };

  const saveTabSettings = async () => {
    if (!activeTabSettings) return;
    const updatedTab: ReportTab = {
      ...activeTabSettings,
      title: activeTabSettings.title.trim() || activeTabSettings.title,
    };
    const nextTabs = reportTabs.map((t) => (t.id === updatedTab.id ? updatedTab : t));
    const ok = await persistGlobalSettings(nextTabs, selectedDps);
    if (ok) {
      setReportTabs(nextTabs);
      setIsSettingsOpen(false);
      setModalProdSearch('');
      setReportData({});
      showNotice(`Tab "${updatedTab.title}" configuration saved globally!`, 'success');
    }
  };

  const handleConfirmDeleteTab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTabTarget) return;
    setDeletePwdErr('');

    if (!deleteMasterPwd.trim()) {
      setDeletePwdErr('Common Master Password is required.');
      return;
    }

    setIsDeletingTab(true);
    try {
      const updatedTabs = reportTabs.filter((t) => t.id !== deleteTabTarget.id);
      await callApi(
        'delete_tab',
        { tabs: updatedTabs, selected_dp_ids: selectedDps },
        deleteMasterPwd
      );

      setReportTabs(updatedTabs);
      setDeleteTabTarget(null);
      setIsSettingsOpen(false);
      setModalProdSearch('');
      setActiveTabId(updatedTabs.length > 0 ? updatedTabs[0].id : '');
      setReportData({});
      showNotice(`Tab "${deleteTabTarget.title}" deleted globally.`, 'success');
    } catch (err: any) {
      setDeletePwdErr(err?.message || 'Verification failed.');
    } finally {
      setIsDeletingTab(false);
    }
  };

  const handleGenerateReport = async () => {
    if (selectedDps.length === 0) {
      showNotice('Please select at least one Distribution Point.', 'error');
      return;
    }
    if (!fromDate || !toDate || toDate < fromDate) {
      showNotice('Please select a valid From Date and To Date.', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const data = await callApi('generate', {
        from_date: fromDate,
        to_date: toDate,
        selected_dp_ids: selectedDps,
        tabs: reportTabs,
      });
      setReportData(data.report_data || {});
      showNotice('Manifest progress report generated with live server totals!', 'success');
    } catch (err: any) {
      showNotice(err?.message || 'Error generating report.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const computeTabTotals = (tab: ReportTab, rows: any[]) => {
    const totals: Record<string, any> = {};
    if (tab.layout === 'STANDARD' || tab.layout === 'PRODUCT_TARGETS') {
      tab.sections.forEach((sec) => {
        let sumTarget = 0;
        let sumAchieved = 0;
        let sumDaily = 0;
        let sumBacklog = 0;
        let hasRefill = false;

        rows.forEach((r) => {
          if (r[`${sec.id}__is_refill`]) {
            hasRefill = true;
            sumDaily += Number(r[`${sec.id}__daily_target`]) || 0;
            sumBacklog += Number(r[`${sec.id}__backlog`]) || 0;
          }
          sec.columns.forEach((col) => {
            const lc = col.toLowerCase();
            if (lc === 'target') sumTarget += Number(r[`${sec.id}_${col}`]) || 0;
            if (lc === 'achieved') sumAchieved += Number(r[`${sec.id}_${col}`]) || 0;
          });
        });

        if (hasRefill) {
          totals[`${sec.id}__is_refill`] = true;
          totals[`${sec.id}__daily_target`] = sumDaily;
          totals[`${sec.id}__backlog`] = sumBacklog;
        }

        sec.columns.forEach((col) => {
          const lc = col.toLowerCase();
          if (lc === 'target') totals[`${sec.id}_${col}`] = sumTarget;
          else if (lc === 'achieved') totals[`${sec.id}_${col}`] = sumAchieved;
          else if (lc.includes('%') || lc.includes('achievement')) {
            totals[`${sec.id}_${col}`] =
              sumTarget > 0
                ? `${((sumAchieved / sumTarget) * 100).toFixed(2)}%`
                : sumAchieved > 0
                ? '100.00%'
                : '0.00%';
          }
        });
      });
    } else if (tab.layout === 'CRI') {
      const sumManifestTarget = rows.reduce(
        (s, r) => s + (Number(r['Total Manifest Target']) || 0),
        0
      );
      const sumPrevDist = rows.reduce((s, r) => s + (Number(r['Prev Distributed HH']) || 0), 0);
      const sumRangeTarget = rows.reduce((s, r) => s + (Number(r['HH Target']) || 0), 0);
      const sumCovered = rows.reduce((s, r) => s + (Number(r['HH Covered']) || 0), 0);

      totals['Total Manifest Target'] = sumManifestTarget;
      totals['Prev Distributed HH'] = sumPrevDist;
      totals['HH Target'] = sumRangeTarget;
      totals['HH Covered'] = sumCovered;
      totals['HH Achievement %'] =
        sumRangeTarget > 0
          ? `${((sumCovered / sumRangeTarget) * 100).toFixed(2)}%`
          : sumCovered > 0
          ? '100.00%'
          : '0.00%';

      tab.items.forEach((item) => {
        totals[item] = rows.reduce((s, r) => s + (Number(r[item]) || 0), 0);
      });
    }
    return totals;
  };

  const handleExportExcel = () => {
    if (Object.keys(reportData).length === 0) return;
    const wb = XLSX.utils.book_new();

    const borderStyle = {
      top: { style: 'thin', color: { rgb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
      left: { style: 'thin', color: { rgb: 'CBD5E1' } },
      right: { style: 'thin', color: { rgb: 'CBD5E1' } },
    };

    reportTabs.forEach((tab) => {
      const tabData = reportData[tab.id];
      if (!tabData || tabData.length === 0) return;
      const totals = computeTabTotals(tab, tabData);
      const aoa: any[][] = [];

      if (tab.layout === 'STANDARD' || tab.layout === 'PRODUCT_TARGETS') {
        const header1 = ['SL', 'Distribution Point'];
        const header2 = ['', ''];
        tab.sections.forEach((sec) => {
          const isRefill = String(sec.type || '').toLowerCase().includes('refill');
          header1.push(isRefill ? `${sec.title} (Incl. Monthly Backlog)` : sec.title);
          for (let i = 1; i < sec.columns.length; i++) header1.push('');
          sec.columns.forEach((col) => header2.push(col));
        });
        header1.push('Manifest Name');
        header2.push('');

        aoa.push([`${tab.title} — Manifest Progress Report (${fromDate} to ${toDate})`]);
        aoa.push([`Generated: ${getGmt6NowDisplay()}`]);
        aoa.push(header1);
        aoa.push(header2);

        tabData.forEach((row) => {
          const rowData = [row.sl, row.dp_name];
          tab.sections.forEach((sec) => {
            sec.columns.forEach((col) => rowData.push(row[`${sec.id}_${col}`] ?? 0));
          });
          rowData.push(row['Manifest Name'] || '-');
          aoa.push(rowData);
        });

        const totalRow = ['', 'GRAND TOTAL'];
        tab.sections.forEach((sec) => {
          sec.columns.forEach((col) => totalRow.push(totals[`${sec.id}_${col}`] ?? 0));
        });
        totalRow.push('');
        aoa.push(totalRow);
      } else {
        const header = [
          'SL',
          'Distribution Point',
          'Total Manifest Target',
          'Prev. Days Distributed HH',
          'Target HH (In Range)',
          'HH Covered',
          'HH Achievement %',
          ...tab.items,
          'Manifest Name',
        ];
        aoa.push([`${tab.title} — CRI HH Progress Report (${fromDate} to ${toDate})`]);
        aoa.push([`Generated: ${getGmt6NowDisplay()}`]);
        aoa.push(header);

        tabData.forEach((row) => {
          const rowData = [
            row.sl,
            row.dp_name,
            row['Total Manifest Target'] ?? 0,
            row['Prev Distributed HH'] ?? 0,
            row['HH Target'] ?? 0,
            row['HH Covered'] ?? 0,
            row['HH Achievement %'] ?? '0.00%',
          ];
          tab.items.forEach((item) => rowData.push(row[item] ?? 0));
          rowData.push(row['Manifest Name'] || '-');
          aoa.push(rowData);
        });

        const totalRow = [
          '',
          'GRAND TOTAL',
          totals['Total Manifest Target'] ?? 0,
          totals['Prev Distributed HH'] ?? 0,
          totals['HH Target'] ?? 0,
          totals['HH Covered'] ?? 0,
          totals['HH Achievement %'] ?? '0.00%',
        ];
        tab.items.forEach((item) => totalRow.push(totals[item] ?? 0));
        totalRow.push('');
        aoa.push(totalRow);
      }

      const ws = XLSX.utils.aoa_to_sheet(aoa) as any;
      const headerRows =
        tab.layout === 'STANDARD' || tab.layout === 'PRODUCT_TARGETS' ? [2, 3] : [2];
      const totalRowIndex = aoa.length - 1;

      for (const key in ws) {
        if (key[0] === '!') continue;
        const cell = ws[key];
        const rowNum = parseInt(key.replace(/[^\d]/g, ''), 10) - 1;

        cell.s = { alignment: { vertical: 'center', horizontal: 'center', wrapText: true } };

        if (rowNum === 0) {
          cell.s.font = { bold: true, sz: 14, color: { rgb: '0F172A' } };
          cell.s.alignment = { horizontal: 'left', vertical: 'center' };
        } else if (rowNum === 1) {
          cell.s.font = { italic: true, sz: 9, color: { rgb: '64748B' } };
          cell.s.alignment = { horizontal: 'left', vertical: 'center' };
        } else if (headerRows.includes(rowNum)) {
          cell.s.border = borderStyle;
          cell.s.font = { bold: true, sz: 10, color: { rgb: 'FFFFFF' } };
          cell.s.fill = { fgColor: { rgb: rowNum === 2 ? '1E293B' : '334155' } };
        } else if (rowNum === totalRowIndex) {
          cell.s.border = borderStyle;
          cell.s.font = { bold: true, sz: 10, color: { rgb: '0F172A' } };
          cell.s.fill = { fgColor: { rgb: 'DCFCE7' } };
        } else {
          cell.s.border = borderStyle;
          cell.s.font = { sz: 10, color: { rgb: '0F172A' } };
        }
      }

      if (
        (tab.layout === 'STANDARD' || tab.layout === 'PRODUCT_TARGETS') &&
        tab.sections.length > 0
      ) {
        if (!ws['!merges']) ws['!merges'] = [];
        ws['!merges'].push({ s: { r: 2, c: 0 }, e: { r: 3, c: 0 } });
        ws['!merges'].push({ s: { r: 2, c: 1 }, e: { r: 3, c: 1 } });

        let currentC = 2;
        tab.sections.forEach((sec) => {
          ws['!merges'].push({
            s: { r: 2, c: currentC },
            e: { r: 2, c: currentC + sec.columns.length - 1 },
          });
          currentC += sec.columns.length;
        });
        ws['!merges'].push({ s: { r: 2, c: currentC }, e: { r: 3, c: currentC } });
      }

      const refRow = aoa[2] || [];
      ws['!cols'] = refRow.map((_, colIdx) => {
        let maxLen = colIdx === 0 ? 6 : colIdx === 1 ? 26 : 13;
        for (let r = 2; r < aoa.length; r++) {
          const val = aoa[r][colIdx] !== undefined ? String(aoa[r][colIdx]) : '';
          if (val.length > maxLen) maxLen = val.length;
        }
        return { wch: Math.min(maxLen + 3, 38) };
      });

      XLSX.utils.book_append_sheet(wb, ws, tab.title.substring(0, 31));
    });

    XLSX.writeFile(wb, `Manifest_Progress_Report_${fromDate}_to_${toDate}.xlsx`);
  };

  const handleExportPDF = () => {
    if (Object.keys(reportData).length === 0) return;
    const doc = new jsPDF('landscape');
    let addedPages = 0;

    reportTabs.forEach((tab) => {
      const tabData = reportData[tab.id];
      if (!tabData || tabData.length === 0) return;
      const totals = computeTabTotals(tab, tabData);

      if (addedPages > 0) doc.addPage();
      addedPages += 1;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(`${tab.title} — Manifest Progress Report`, 14, 15);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Period: ${fromDate} to ${toDate} | Generated: ${getGmt6NowDisplay()}`, 14, 21);

      if (tab.layout === 'STANDARD' || tab.layout === 'PRODUCT_TARGETS') {
        const head1: any[] = [
          { content: 'SL', rowSpan: 2 },
          { content: 'Distribution Point', rowSpan: 2 },
        ];
        const head2: any[] = [];

        tab.sections.forEach((sec) => {
          const isRefill = String(sec.type || '').toLowerCase().includes('refill');
          head1.push({
            content: isRefill ? `${sec.title} (+Backlog)` : sec.title,
            colSpan: sec.columns.length,
            styles: { halign: 'center' },
          });
          sec.columns.forEach((col) => head2.push(col));
        });
        head1.push({ content: 'Manifest Name', rowSpan: 2, styles: { halign: 'center' } });

        const body = tabData.map((row) => {
          const r = [row.sl, row.dp_name];
          tab.sections.forEach((sec) =>
            sec.columns.forEach((col) => r.push(row[`${sec.id}_${col}`] ?? '0'))
          );
          r.push(row['Manifest Name'] || '-');
          return r;
        });

        const foot = ['', 'GRAND TOTAL'];
        tab.sections.forEach((sec) =>
          sec.columns.forEach((col) => foot.push(totals[`${sec.id}_${col}`] ?? '0'))
        );
        foot.push('');

        autoTable(doc, {
          head: [head1, head2],
          body,
          foot: [foot],
          startY: 26,
          styles: {
            fontSize: 7,
            cellPadding: 2,
            textColor: [15, 23, 42],
            lineColor: [203, 213, 225],
            lineWidth: 0.1,
          },
          headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
          footStyles: { fillColor: [220, 252, 231], textColor: [15, 23, 42], fontStyle: 'bold' },
          theme: 'grid',
        });
      } else {
        const head = [
          [
            'SL',
            'Distribution Point',
            'Total Manifest Target',
            'Prev. Days Dist. HH',
            'Target HH (Range)',
            'HH Covered',
            'HH %',
            ...tab.items,
            'Manifest Name',
          ],
        ];
        const body = tabData.map((row) => {
          const r = [
            row.sl,
            row.dp_name,
            row['Total Manifest Target'] ?? 0,
            row['Prev Distributed HH'] ?? 0,
            row['HH Target'] ?? 0,
            row['HH Covered'] ?? 0,
            row['HH Achievement %'] ?? '0.00%',
          ];
          tab.items.forEach((item) => r.push(row[item] ?? '0'));
          r.push(row['Manifest Name'] || '-');
          return r;
        });

        const foot = [
          '',
          'GRAND TOTAL',
          totals['Total Manifest Target'] ?? 0,
          totals['Prev Distributed HH'] ?? 0,
          totals['HH Target'] ?? 0,
          totals['HH Covered'] ?? 0,
          totals['HH Achievement %'] ?? '0.00%',
          ...tab.items.map((item) => totals[item] ?? 0),
          '',
        ];

        autoTable(doc, {
          head,
          body,
          foot: [foot],
          startY: 26,
          styles: {
            fontSize: 6.8,
            cellPadding: 2,
            textColor: [15, 23, 42],
            lineColor: [203, 213, 225],
            lineWidth: 0.1,
          },
          headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
          footStyles: { fillColor: [220, 252, 231], textColor: [15, 23, 42], fontStyle: 'bold' },
          theme: 'grid',
        });
      }
    });

    doc.save(`Manifest_Progress_Report_${fromDate}_to_${toDate}.pdf`);
  };

  const activeTab = reportTabs.find((t) => t.id === activeTabId) || null;
  const activeTabRows = activeTab ? reportData[activeTab.id] || [] : [];
  const activeTabTotals = useMemo(
    () =>
      activeTab && activeTabRows.length > 0 ? computeTabTotals(activeTab, activeTabRows) : null,
    [activeTab, activeTabRows]
  );

  const filteredDps = useMemo(() => {
    const q = dpSearch.trim().toLowerCase();
    if (!q) return distributionPoints;
    return distributionPoints.filter(
      (dp) =>
        String(dp.name || '').toLowerCase().includes(q) ||
        String(dp.code || '').toLowerCase().includes(q)
    );
  }, [distributionPoints, dpSearch]);

  const filteredModalProducts = useMemo(() => {
    const q = modalProdSearch.trim().toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.code || '').toLowerCase().includes(q)
    );
  }, [allProducts, modalProdSearch]);

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Floating Gradient Toast */}
      {msg.text && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              msg.type === 'error'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {msg.type === 'error' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{msg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setMsg({ text: '', type: '' })}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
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
              <BarChart3 size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Manifest Progress Report
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                LPG Refill (+Monthly Backlog) &amp; CRI HH Target Progress Tracking
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={Object.keys(reportData).length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet size={14} />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={Object.keys(reportData).length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileText size={14} />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1680px] mx-auto p-3.5 sm:p-5 space-y-5">
        {/* Filter Card with Interactive Sporty Calendar */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1 max-w-2xl">
              <SportyDatePicker
                label="From Date (GMT+6)"
                value={fromDate}
                onChange={setFromDate}
                required
              />
              <SportyDatePicker
                label="To Date (GMT+6)"
                value={toDate}
                onChange={setToDate}
                required
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveGlobalDps}
                disabled={isSavingGlobal || isInitLoading}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-3 bg-slate-900 hover:bg-black text-white text-xs font-extrabold rounded-xl shadow-xs transition disabled:opacity-45 cursor-pointer"
              >
                <Save size={14} />
                <span>{isSavingGlobal ? 'Saving...' : 'Save Global DPs'}</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateReport}
                disabled={isGenerating || isInitLoading}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-6 py-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition disabled:opacity-45 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Calculating...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={14} />
                    <span>Generate Report</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Distribution Points Multi-Selector */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] font-black text-slate-600 uppercase">
                  Distribution Points ({selectedDps.length} / {distributionPoints.length})
                </span>
                <span className="text-[9.5px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full uppercase">
                  Global
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
                    className="pl-7 pr-2.5 py-1 rounded-lg bg-slate-50 border border-slate-300 text-[11px] font-bold w-36 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDps(distributionPoints.map((d) => d.id))}
                  className="text-[10.5px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg hover:bg-indigo-100 cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDps([])}
                  className="text-[10.5px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg hover:bg-rose-100 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scrollbar p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              {isInitLoading ? (
                <span className="text-xs text-slate-400 font-bold p-1">Loading DPs...</span>
              ) : (
                filteredDps.map((dp) => {
                  const checked = selectedDps.includes(dp.id);
                  return (
                    <label
                      key={dp.id}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-xs font-bold transition ${
                        checked
                          ? 'bg-indigo-100 border-indigo-300 text-indigo-950'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleDpToggle(dp.id)}
                        className="w-3.5 h-3.5 accent-indigo-600 rounded"
                      />
                      <span>{dp.name}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Tabs & Report Matrix */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[520px]">
          <div className="flex bg-slate-100 border-b border-slate-200 px-2 pt-2 gap-1 overflow-x-auto custom-scrollbar shrink-0">
            {reportTabs.map((tab) => {
              const isActive = activeTabId === tab.id;
              return (
                <div
                  key={tab.id}
                  className={`flex items-center rounded-t-xl transition border-t border-x ${
                    isActive
                      ? 'bg-white border-slate-200 border-b-white z-10'
                      : 'bg-slate-200/60 border-transparent hover:bg-slate-200'
                  }`}
                  style={isActive ? { marginBottom: '-1px' } : undefined}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTabId(tab.id)}
                    className={`px-4 py-2.5 text-xs sm:text-sm font-black whitespace-nowrap cursor-pointer ${
                      isActive ? 'text-indigo-700' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.title}
                  </button>
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTabSettings(tab);
                        setModalProdSearch('');
                        setIsSettingsOpen(true);
                      }}
                      className="pr-3 text-slate-400 hover:text-indigo-700 transition cursor-pointer"
                      title="Configure Tab"
                    >
                      <Settings size={14} />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setIsAddTabOpen(true)}
              className="px-3 py-2.5 text-slate-500 hover:text-indigo-700 inline-flex items-center gap-1 text-xs font-black whitespace-nowrap cursor-pointer"
            >
              <Plus size={14} /> Add Tab
            </button>
          </div>

          <div className="flex-1 overflow-auto p-3 sm:p-4 custom-scrollbar bg-white relative">
            {isGenerating ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2">
                <Loader2 size={28} className="animate-spin text-indigo-600" />
                <p className="text-xs font-black uppercase tracking-wider">
                  Computing live targets, backlogs &amp; distributions...
                </p>
              </div>
            ) : Object.keys(reportData).length === 0 || !activeTab ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-400 text-center space-y-2">
                <span className="text-5xl opacity-60">📊</span>
                <p className="font-black text-slate-700 text-sm">
                  Select date range &amp; Distribution Points, then click &ldquo;Generate
                  Report&rdquo;
                </p>
                <p className="text-xs text-slate-500 max-w-md">
                  LPG Refill automatically includes monthly backlog, and CRI tracks Total Manifest
                  Target vs Previous Days vs In-Range Target HH.
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-max text-xs">
                <thead className="sticky top-0 z-20 bg-white">
                  {activeTab.layout === 'STANDARD' || activeTab.layout === 'PRODUCT_TARGETS' ? (
                    <>
                      <tr>
                        <th
                          rowSpan={2}
                          className="p-2.5 bg-slate-900 text-white border border-slate-700 text-[10.5px] font-black text-center w-12 uppercase"
                        >
                          SL
                        </th>
                        <th
                          rowSpan={2}
                          className="p-2.5 bg-slate-900 text-white border border-slate-700 text-[10.5px] font-black w-52 uppercase"
                        >
                          Distribution Point
                        </th>
                        {activeTab.sections.map((sec) => {
                          const isRefill = String(sec.type || '').toLowerCase().includes('refill');
                          return (
                            <th
                              key={`super-${sec.id}`}
                              colSpan={sec.columns.length}
                              className={`p-2 border text-[11px] font-black text-center uppercase tracking-wide ${
                                isRefill
                                  ? 'bg-orange-100 border-orange-300 text-orange-950'
                                  : 'bg-indigo-100 border-indigo-200 text-indigo-950'
                              }`}
                            >
                              {sec.title}
                              {isRefill && (
                                <span className="block text-[9px] font-extrabold text-orange-700 normal-case">
                                  (Target includes Monthly Backlog)
                                </span>
                              )}
                            </th>
                          );
                        })}
                        <th
                          rowSpan={2}
                          className="p-2.5 bg-slate-900 text-white border border-slate-700 text-[10.5px] font-black uppercase"
                        >
                          Manifest Name
                        </th>
                      </tr>
                      <tr>
                        {activeTab.sections.map((sec) =>
                          sec.columns.map((col, idx) => (
                            <th
                              key={`col-${sec.id}-${idx}`}
                              className="p-2 bg-slate-100 border border-slate-300 text-[10px] font-black text-slate-700 text-center uppercase"
                            >
                              {col}
                            </th>
                          ))
                        )}
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <th className="p-2.5 bg-slate-900 text-white border border-slate-700 text-[10px] font-black text-center w-12 uppercase">
                        SL
                      </th>
                      <th className="p-2.5 bg-slate-900 text-white border border-slate-700 text-[10px] font-black w-52 uppercase">
                        Distribution Point
                      </th>
                      <th className="p-2.5 bg-slate-800 text-cyan-200 border border-slate-700 text-[10px] font-black text-center uppercase max-w-[115px]">
                        Total Manifest Target
                      </th>
                      <th className="p-2.5 bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-black text-center uppercase max-w-[115px]">
                        Prev. Days Distributed HH
                      </th>
                      <th className="p-2.5 bg-indigo-100 text-indigo-950 border border-indigo-300 text-[10px] font-black text-center uppercase max-w-[115px]">
                        Target HH (In Range)
                      </th>
                      <th className="p-2.5 bg-sky-100 text-sky-950 border border-sky-300 text-[10px] font-black text-center uppercase max-w-[110px]">
                        HH Covered
                      </th>
                      <th className="p-2.5 bg-indigo-100 text-indigo-950 border border-indigo-300 text-[10px] font-black text-center uppercase w-28">
                        HH Achievement %
                      </th>
                      {activeTab.items.map((item, idx) => (
                        <th
                          key={`col-${idx}`}
                          className="p-2 bg-emerald-50 border border-emerald-200 text-[10px] font-black text-emerald-950 text-center uppercase max-w-[120px]"
                        >
                          {item}
                        </th>
                      ))}
                      <th className="p-2.5 bg-slate-900 text-white border border-slate-700 text-[10px] font-black uppercase">
                        Manifest Name
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody className="divide-y divide-slate-200">
                  {activeTabRows.map((row: any, idx: number) => (
                    <tr
                      key={row.dp_id || idx}
                      className="hover:bg-indigo-50/30 transition-colors"
                    >
                      <td className="p-2.5 border border-slate-200 font-black text-slate-600 text-center bg-slate-50/70">
                        {row.sl}
                      </td>
                      <td className="p-2.5 border border-slate-200">
                        <p className="font-extrabold text-slate-900 text-xs sm:text-sm leading-tight">
                          {row.dp_name}
                        </p>
                        {row.dp_code && (
                          <p className="text-[10px] text-slate-500 font-mono font-bold mt-0.5">
                            {row.dp_code}
                          </p>
                        )}
                      </td>

                      {activeTab.layout === 'STANDARD' ||
                      activeTab.layout === 'PRODUCT_TARGETS' ? (
                        <>
                          {activeTab.sections.map((sec) =>
                            sec.columns.map((col, cIdx) => {
                              const cellVal = row[`${sec.id}_${col}`];
                              const lc = col.toLowerCase();
                              const isPct = lc.includes('%') || lc.includes('achievement');
                              const isTarget = lc === 'target';
                              const isRefillTarget =
                                isTarget && Boolean(row[`${sec.id}__is_refill`]);
                              const dailyTgt = Number(row[`${sec.id}__daily_target`]) || 0;
                              const backlogTgt = Number(row[`${sec.id}__backlog`]) || 0;

                              if (isPct) {
                                const pct = parseFloat(String(cellVal || '0')) || 0;
                                const barColor =
                                  pct >= 100
                                    ? 'bg-emerald-500'
                                    : pct >= 50
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500';
                                return (
                                  <td
                                    key={`data-${sec.id}-${cIdx}`}
                                    className="p-2 border border-slate-200 text-center align-middle"
                                  >
                                    <div className="flex flex-col items-center gap-1 px-1.5 min-w-[78px]">
                                      <span className="font-black text-xs text-slate-900 tabular-nums">
                                        {cellVal || '0.00%'}
                                      </span>
                                      <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                                        <div
                                          className={`h-1.5 rounded-full ${barColor}`}
                                          style={{ width: `${Math.min(pct, 100)}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                );
                              }

                              const numVal = Number(cellVal) || 0;
                              return (
                                <td
                                  key={`data-${sec.id}-${cIdx}`}
                                  className="p-2 border border-slate-200 text-center align-middle tabular-nums"
                                >
                                  <span
                                    className={`font-black text-sm ${
                                      isTarget
                                        ? 'text-indigo-700'
                                        : numVal > 0
                                        ? 'text-emerald-700'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {numVal > 0 ? numVal.toLocaleString() : '-'}
                                  </span>
                                  {isRefillTarget && backlogTgt > 0 && (
                                    <span className="block text-[9.5px] font-bold text-amber-700 mt-0.5 whitespace-nowrap">
                                      {dailyTgt.toLocaleString()} + {backlogTgt.toLocaleString()} BL
                                    </span>
                                  )}
                                </td>
                              );
                            })
                          )}
                          <td className="p-2 border border-slate-200 align-middle">
                            <div className="text-[10px] font-bold text-slate-800 bg-slate-100 p-1.5 rounded border border-slate-200 break-words max-w-[210px] leading-tight">
                              {row['Manifest Name'] || '-'}
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-2 border border-slate-200 text-center align-middle font-black text-sm text-slate-800 bg-slate-50/60 tabular-nums">
                            {Number(row['Total Manifest Target'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2 border border-slate-200 text-center align-middle font-extrabold text-sm text-amber-800 bg-amber-50/40 tabular-nums">
                            {Number(row['Prev Distributed HH'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2 border border-slate-200 text-center align-middle font-black text-sm text-indigo-700 bg-indigo-50/40 tabular-nums">
                            {Number(row['HH Target'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2 border border-slate-200 text-center align-middle font-black text-sm text-sky-800 bg-sky-50/40 tabular-nums">
                            {Number(row['HH Covered'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2 border border-slate-200 text-center align-middle">
                            {(() => {
                              const pctStr = row['HH Achievement %'] || '0.00%';
                              const pct = parseFloat(pctStr) || 0;
                              const barColor =
                                pct >= 100
                                  ? 'bg-emerald-500'
                                  : pct >= 50
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500';
                              return (
                                <div className="flex flex-col items-center gap-1 px-1.5">
                                  <span className="font-black text-xs text-slate-900 tabular-nums">
                                    {pctStr}
                                  </span>
                                  <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                                    <div
                                      className={`h-1.5 rounded-full ${barColor}`}
                                      style={{ width: `${Math.min(pct, 100)}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })()}
                          </td>
                          {activeTab.items.map((item, iIdx) => (
                            <td
                              key={`data-item-${iIdx}`}
                              className="p-2 border border-slate-200 text-center align-middle font-bold text-sm text-emerald-700 tabular-nums"
                            >
                              {Number(row[item] || 0).toLocaleString()}
                            </td>
                          ))}
                          <td className="p-2 border border-slate-200 align-middle">
                            <div className="text-[10px] font-bold text-slate-800 bg-slate-100 p-1.5 rounded border border-slate-200 break-words max-w-[210px] leading-tight">
                              {row['Manifest Name'] || '-'}
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>

                {activeTabTotals && (
                  <tfoot>
                    <tr className="bg-emerald-50 border-t-2 border-emerald-500 font-black text-slate-950">
                      <td className="p-3 border border-emerald-200 text-center">∑</td>
                      <td className="p-3 border border-emerald-200 uppercase text-xs tracking-wider text-emerald-950">
                        Grand Total ({activeTabRows.length} DPs)
                      </td>

                      {activeTab.layout === 'STANDARD' ||
                      activeTab.layout === 'PRODUCT_TARGETS' ? (
                        <>
                          {activeTab.sections.map((sec) =>
                            sec.columns.map((col, cIdx) => {
                              const val = activeTabTotals[`${sec.id}_${col}`];
                              const isTarget = col.toLowerCase() === 'target';
                              const isRefill =
                                isTarget && Boolean(activeTabTotals[`${sec.id}__is_refill`]);
                              const sumDaily =
                                Number(activeTabTotals[`${sec.id}__daily_target`]) || 0;
                              const sumBl = Number(activeTabTotals[`${sec.id}__backlog`]) || 0;
                              return (
                                <td
                                  key={`tot-${sec.id}-${cIdx}`}
                                  className="p-2.5 border border-emerald-200 text-center tabular-nums"
                                >
                                  <span className="text-sm font-black">
                                    {typeof val === 'number' ? val.toLocaleString() : val || '-'}
                                  </span>
                                  {isRefill && sumBl > 0 && (
                                    <span className="block text-[9.5px] font-extrabold text-amber-800">
                                      {sumDaily.toLocaleString()} + {sumBl.toLocaleString()} BL
                                    </span>
                                  )}
                                </td>
                              );
                            })
                          )}
                          <td className="p-2.5 border border-emerald-200" />
                        </>
                      ) : (
                        <>
                          <td className="p-2.5 border border-emerald-200 text-center text-sm tabular-nums">
                            {Number(activeTabTotals['Total Manifest Target'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2.5 border border-emerald-200 text-center text-sm text-amber-900 tabular-nums">
                            {Number(activeTabTotals['Prev Distributed HH'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2.5 border border-emerald-200 text-center text-sm text-indigo-900 tabular-nums">
                            {Number(activeTabTotals['HH Target'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2.5 border border-emerald-200 text-center text-sm text-sky-900 tabular-nums">
                            {Number(activeTabTotals['HH Covered'] || 0).toLocaleString()}
                          </td>
                          <td className="p-2.5 border border-emerald-200 text-center text-sm text-emerald-900 tabular-nums">
                            {activeTabTotals['HH Achievement %'] || '0.00%'}
                          </td>
                          {activeTab.items.map((item, idx) => (
                            <td
                              key={`tot-item-${idx}`}
                              className="p-2.5 border border-emerald-200 text-center text-sm text-emerald-800 tabular-nums"
                            >
                              {Number(activeTabTotals[item] || 0).toLocaleString()}
                            </td>
                          ))}
                          <td className="p-2.5 border border-emerald-200" />
                        </>
                      )}
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
          </div>
        </div>
      </div>

      {/* ADD TAB MODAL */}
      {isAddTabOpen && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingGlobal && setIsAddTabOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <h4 className="font-black text-base">Add New Report Tab</h4>
              <button
                type="button"
                onClick={() => setIsAddTabOpen(false)}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddTab} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[10.5px] font-black text-slate-600 uppercase mb-1">
                  Tab Title *
                </label>
                <input
                  type="text"
                  value={newTabTitle}
                  onChange={(e) => setNewTabTitle(e.target.value)}
                  required
                  placeholder="e.g. WASH Distribution / CRI"
                  className="w-full px-3.5 py-2.5 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:border-indigo-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-black text-slate-600 uppercase mb-1">
                  Layout Format
                </label>
                <select
                  value={newTabLayout}
                  onChange={(e) => setNewTabLayout(e.target.value as TabLayout)}
                  className="w-full px-3.5 py-2.5 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:border-indigo-500 outline-none cursor-pointer"
                >
                  <option value="STANDARD">
                    Standard (Target per Manifest Type + LPG Backlog)
                  </option>
                  <option value="PRODUCT_TARGETS">Product Targets (Target per item)</option>
                  <option value="CRI">CRI Format (Full HH Target Breakdown &amp; Items)</option>
                </select>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddTabOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingGlobal}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isSavingGlobal ? 'Creating...' : 'Create Tab'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB SETTINGS MODAL */}
      {isSettingsOpen && activeTabSettings && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingGlobal && setIsSettingsOpen(false)}
        >
          <div
            className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  Global Tab Configuration
                </p>
                <h3 className="font-black text-base mt-0.5">{activeTabSettings.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsSettingsOpen(false);
                  setModalProdSearch('');
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-5 custom-scrollbar text-xs">
              <div>
                <label className="block text-[10.5px] font-black text-slate-600 uppercase mb-1.5">
                  Tab Title
                </label>
                <input
                  type="text"
                  value={activeTabSettings.title}
                  onChange={(e) =>
                    setActiveTabSettings({ ...activeTabSettings, title: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:border-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black text-slate-600 uppercase mb-2">
                  Assign Manifest Types
                </label>
                <div className="flex flex-wrap gap-2 p-3 border-2 border-slate-200 rounded-2xl bg-slate-50">
                  {manifestTypesList.map((mType) => (
                    <label
                      key={mType}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer text-xs font-bold transition ${
                        activeTabSettings.manifestTypes.includes(mType)
                          ? 'bg-indigo-100 border-indigo-300 text-indigo-950'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={activeTabSettings.manifestTypes.includes(mType)}
                        onChange={() => handleToggleManifestTypeSetting(mType)}
                        className="w-3.5 h-3.5 accent-indigo-600 rounded"
                      />
                      <span>{mType}</span>
                    </label>
                  ))}
                </div>
              </div>

              {activeTabSettings.layout === 'STANDARD' ? (
                <div className="space-y-2.5">
                  <label className="block text-[10.5px] font-black text-slate-600 uppercase">
                    Generated Sections
                  </label>
                  {activeTabSettings.sections.length === 0 ? (
                    <p className="text-xs text-rose-600 font-bold">
                      Select Manifest Types above to generate report sections.
                    </p>
                  ) : (
                    activeTabSettings.sections.map((sec) => (
                      <div
                        key={sec.id}
                        className="p-3 border border-slate-200 rounded-xl bg-slate-50 flex flex-wrap justify-between items-center gap-2"
                      >
                        <span className="font-black text-indigo-800">{sec.title}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {sec.columns.map((col, idx) => (
                            <span
                              key={idx}
                              className="text-[10px] bg-white border border-slate-300 px-2 py-0.5 rounded font-bold text-slate-700"
                            >
                              {col}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {activeTabSettings.layout === 'CRI' && (
                    <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                      <label className="block text-[10.5px] font-black text-indigo-950 uppercase">
                        HH Target Calculation Mode (Optional Base Product)
                      </label>
                      <select
                        value={activeTabSettings.baseTargetProduct || ''}
                        onChange={(e) =>
                          setActiveTabSettings({
                            ...activeTabSettings,
                            baseTargetProduct: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 bg-white border border-indigo-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
                      >
                        <option value="">
                          ✨ Auto — Manifest Max HH Target (Recommended for New System)
                        </option>
                        {allProducts.map((prod) => (
                          <option key={prod.id} value={prod.name}>
                            Specific Base Product: {prod.name}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10.5px] font-semibold text-indigo-800">
                        In Auto mode, each manifest&apos;s HH target is extracted automatically and
                        reduced by previous days&apos; distributed HH.
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <label className="block text-[10.5px] font-black text-slate-600 uppercase">
                        Included Products ({activeTabSettings.items.length})
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeTabSettings.layout === 'PRODUCT_TARGETS') {
                              setActiveTabSettings({
                                ...activeTabSettings,
                                items: allProducts.map((p) => p.name),
                                sections: allProducts.map((prod) => ({
                                  id: `sec-prod-${prod.name.replace(/\s+/g, '-').toLowerCase()}`,
                                  title: prod.name,
                                  type: 'Product',
                                  columns: ['Target', 'Achieved', 'Achievement %'],
                                })),
                              });
                            } else {
                              setActiveTabSettings({
                                ...activeTabSettings,
                                items: allProducts.map((p) => p.name),
                              });
                            }
                          }}
                          className="text-[10.5px] font-extrabold text-indigo-600 hover:underline cursor-pointer"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTabSettings({
                              ...activeTabSettings,
                              items: [],
                              sections:
                                activeTabSettings.layout === 'PRODUCT_TARGETS'
                                  ? []
                                  : activeTabSettings.sections,
                            })
                          }
                          className="text-[10.5px] font-extrabold text-rose-600 hover:underline cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={modalProdSearch}
                      onChange={(e) => setModalProdSearch(e.target.value)}
                      placeholder="Search products by name or code..."
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                    />

                    <div className="p-3 border-2 border-slate-200 rounded-2xl bg-slate-50 max-h-52 overflow-y-auto custom-scrollbar flex flex-wrap gap-1.5">
                      {filteredModalProducts.map((prod) => {
                        const checked = activeTabSettings.items.includes(prod.name);
                        return (
                          <label
                            key={prod.id}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-xs font-bold transition ${
                              checked
                                ? 'bg-indigo-100 border-indigo-300 text-indigo-950'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                if (activeTabSettings.layout === 'PRODUCT_TARGETS') {
                                  handleToggleProductTargetItem(prod.name);
                                } else {
                                  const nextItems = checked
                                    ? activeTabSettings.items.filter((i) => i !== prod.name)
                                    : [...activeTabSettings.items, prod.name];
                                  setActiveTabSettings({ ...activeTabSettings, items: nextItems });
                                }
                              }}
                              className="w-3.5 h-3.5 accent-indigo-600 rounded"
                            />
                            <span>{prod.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap justify-between items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDeleteTabTarget(activeTabSettings);
                  setDeleteMasterPwd('');
                  setDeletePwdErr('');
                }}
                disabled={isSavingGlobal}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-extrabold rounded-xl text-xs transition cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Delete Tab</span>
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    setModalProdSearch('');
                  }}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveTabSettings}
                  disabled={isSavingGlobal}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isSavingGlobal ? 'Saving...' : 'Save Global Config'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD TAB DELETE MODAL */}
      {deleteTabTarget && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isDeletingTab && setDeleteTabTarget(null)}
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
                <h3 className="text-base font-black mt-0.5">Delete Report Tab</h3>
              </div>
              <button
                type="button"
                disabled={isDeletingTab}
                onClick={() => setDeleteTabTarget(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmDeleteTab} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950">
                Permanently delete global report tab{' '}
                <strong>&ldquo;{deleteTabTarget.title}&rdquo;</strong> for all users?
              </div>

              {deletePwdErr && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold">
                  ⚠️ {deletePwdErr}
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  <KeyRound size={12} /> Common Master Password *
                </label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={deleteMasterPwd}
                  onChange={(e) => {
                    setDeleteMasterPwd(e.target.value);
                    setDeletePwdErr('');
                  }}
                  placeholder="Enter Common Master Password"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-rose-500 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isDeletingTab}
                  onClick={() => setDeleteTabTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeletingTab || !deleteMasterPwd.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black shadow-md disabled:opacity-45 cursor-pointer"
                >
                  {isDeletingTab ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}