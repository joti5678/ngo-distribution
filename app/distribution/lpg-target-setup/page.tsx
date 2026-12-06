'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle,
  Database,
  FileText,
  Lock,
  RefreshCw,
  Save,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import SavedLpgTargetView from './components/SavedLpgTargetView';

const DEFAULT_PDF_COLUMNS = [
  'Camp 01 DP',
  'Camp 02 DP',
  'Camp 04 DP',
  'Camp 04 Ext DP',
  'Camp 07 DP',
  'Camp 17 DP',
  'Camp 21 DP',
  'Camp 26 DP',
  'KTP RC DP',
];

const MONTHS_MAP: Record<string, string> = {
  Jan: '01',
  Feb: '02',
  Mar: '03',
  Apr: '04',
  May: '05',
  Jun: '06',
  Jul: '07',
  Aug: '08',
  Sep: '09',
  Oct: '10',
  Nov: '11',
  Dec: '12',
};

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const preventArrowKeyStep = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
  }
};

interface SystemDp {
  id: string;
  name: string;
  code: string | null;
}

interface SavedMapping {
  pdf_dp_name: string;
  mapped_dp_id: string;
}

interface ParsedColumn {
  id: string;
  pdfName: string;
  mappedDp: string;
}

interface ParsedRow {
  date: string;
  isoDate: string;
  dayName: string;
  pdfTotal: number;
  [colId: string]: any;
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('user_session');
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.id) headers['x-user-id'] = String(parsed.id);
    }
  } catch {
    // সার্ভার HttpOnly কুকি দিয়ে অটো-অথেনটিকেশন সম্পন্ন করবে
  }
  return headers;
}

function formatExactDate(dateStr: string): string {
  const parts = String(dateStr || '').trim().split(/\s+/);
  if (parts.length === 3 && MONTHS_MAP[parts[1]]) {
    return `${parts[2]}-${MONTHS_MAP[parts[1]]}-${parts[0].padStart(2, '0')}`;
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getDayNameFromIso(isoDate: string): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return '-';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  });
}

function getDayBadgeStyle(dayName: string): string {
  const d = dayName.toLowerCase();
  if (d === 'friday' || d === 'saturday') {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  if (d === 'sunday') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (d === 'thursday') return 'bg-amber-100 text-amber-900 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export default function LpgTargetSetupPage() {
  const router = useRouter();

  // ২-ট্যাব নেভিগেশন: Tab 1 (Upload & Confirm) | Tab 2 (Saved Targets)
  const [activeTab, setActiveTab] = useState<'upload' | 'saved'>('upload');
  const [savedRefreshTrigger, setSavedRefreshTrigger] = useState<number>(0);
  const [lastSavedMonth, setLastSavedMonth] = useState<string>('');

  // সার্ভার-ভেরিফাইড পারমিশন ও ইনিশিয়াল ডেটা স্টেট
  const [initLoading, setInitLoading] = useState<boolean>(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);

  // আপলোড ও পার্সিং স্টেট
  const [loadingPdf, setLoadingPdf] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');

  const [systemDps, setSystemDps] = useState<SystemDp[]>([]);
  const [savedMappings, setSavedMappings] = useState<SavedMapping[]>([]);
  const [columns, setColumns] = useState<ParsedColumn[]>([]);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [backlogs, setBacklogs] = useState<Record<string, number>>({});

  // কনফার্ম মোডাল + নোটিফিকেশন পপআপ
  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);
  const [errorPopup, setErrorPopup] = useState<string | null>(null);
  const [successPopup, setSuccessPopup] = useState<{
    month: string;
    dayCount: number;
    dpCount: number;
    grandTotal: number;
  } | null>(null);

  useEffect(() => {
    const fetchInitialData = async () => {
      setInitLoading(true);
      try {
        const headers = buildAuthHeaders();
        const res = await fetch('/api/dp/lpg-target-setup', {
          headers,
          cache: 'no-store',
        });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load LPG target setup metadata.');
        }

        setSystemDps(data.distribution_points || []);
        setSavedMappings(data.saved_mappings || []);
        const adminFlag = Boolean(data.is_super_admin);
        setIsSuperAdmin(adminFlag);
        if (!adminFlag) {
          setActiveTab('saved');
        }
      } catch (error: any) {
        console.error('Error fetching initial LPG setup data:', error);
        setErrorPopup(error?.message || 'Unable to load initial LPG target setup data.');
      } finally {
        setInitLoading(false);
      }
    };
    fetchInitialData();
  }, []);

  const extractDataFromLines = (lines: string[]) => {
    const tempCols: ParsedColumn[] = DEFAULT_PDF_COLUMNS.map((name, i) => {
      const existingMap = savedMappings.find((m) => m.pdf_dp_name === name);
      return {
        id: `col_${i}`,
        pdfName: name,
        mappedDp: existingMap ? existingMap.mapped_dp_id : '',
      };
    });

    const tempRows: ParsedRow[] = [];
    const tempBacklogs: Record<string, number> = {};

    lines.forEach((line, index) => {
      const dateMatch = line.match(/^(\d{2}\s+[A-Za-z]{3}\s+\d{4})\s+(.*)/);
      if (dateMatch) {
        const dateStr = dateMatch[1];
        const isoDate = formatExactDate(dateStr);
        const dayName = getDayNameFromIso(isoDate);
        const valuesArray = dateMatch[2]
          .split(/\s+/)
          .map((v) => parseInt(v.replace(/,/g, ''), 10) || 0);

        const rowData: ParsedRow = {
          date: dateStr,
          isoDate,
          dayName,
          pdfTotal: valuesArray[valuesArray.length - 1] || 0,
        };
        tempCols.forEach((col, idx) => {
          rowData[col.id] = valuesArray[idx] || 0;
        });
        tempRows.push(rowData);
      }

      if (line.startsWith('#of HHs')) {
        const valuesArray = line
          .replace('#of HHs', '')
          .trim()
          .split(/\s+/)
          .map((v) => parseInt(v.replace(/,/g, ''), 10) || 0);
        tempCols.forEach((col, idx) => {
          tempBacklogs[col.id] = valuesArray[idx] || 0;
        });

        const nextLine = lines[index + 1];
        if (nextLine && /^\d{1,3}(,\d{3})*$/.test(nextLine.trim())) {
          tempBacklogs.pdfTotal = parseInt(nextLine.trim().replace(/,/g, ''), 10) || 0;
        } else {
          tempBacklogs.pdfTotal = valuesArray[valuesArray.length - 1] || 0;
        }
      }
    });

    tempRows.sort((a, b) => a.isoDate.localeCompare(b.isoDate));

    if (tempRows.length === 0) {
      setErrorPopup(
        'Could not detect any valid daily target dates in this PDF. Please verify you uploaded the LPG Refill Daily Target Report PDF.'
      );
      return;
    }

    setColumns(tempCols);
    setRows(tempRows);
    setBacklogs(tempBacklogs);
  };

  const processFile = async (selectedFile: File) => {
    if (!isSuperAdmin) {
      setErrorPopup('Only Admin / Super Admin accounts can upload monthly LPG target PDFs.');
      return;
    }
    setLoadingPdf(true);
    setErrorPopup(null);
    setUploadedFileName(selectedFile.name);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch('/api/parse-lpg-pdf', { method: 'POST', body: formData });
      if (response.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await response.json();
      if (data.success) {
        extractDataFromLines(data.lines || []);
      } else {
        setErrorPopup(`PDF Parse Error: ${data.error || 'Unable to read file.'}`);
      }
    } catch {
      setErrorPopup('A network error occurred while uploading the PDF.');
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
      e.target.value = '';
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const updateMapping = (colId: string, value: string) => {
    setColumns((prev) => prev.map((c) => (c.id === colId ? { ...c, mappedDp: value } : c)));
  };

  const updateRowValue = (isoDate: string, colId: string, value: string) => {
    const cleaned = value === '' ? 0 : Math.max(0, parseInt(value, 10) || 0);
    setRows((prev) => prev.map((r) => (r.isoDate === isoDate ? { ...r, [colId]: cleaned } : r)));
  };

  const updateBacklogValue = (colId: string, value: string) => {
    const cleaned = value === '' ? 0 : Math.max(0, parseInt(value, 10) || 0);
    setBacklogs((prev) => ({ ...prev, [colId]: cleaned }));
  };

  const removeColumn = (colId: string, dpName: string) => {
    if (confirm(`Remove "${dpName}" column from this upload?`)) {
      setColumns((prev) => prev.filter((c) => c.id !== colId));
    }
  };

  const handleResetUpload = () => {
    setColumns([]);
    setRows([]);
    setBacklogs({});
    setUploadedFileName('');
  };

  // লাইভ সামারি ক্যালকুলেশন
  const uploadSummary = useMemo(() => {
    const detectedMonth = rows.length > 0 ? rows[0].date.split(/\s+/).slice(1).join(' ') : '';
    const unmappedCount = columns.filter((c) => !c.mappedDp).length;

    const colDailyTotals: Record<string, number> = {};
    columns.forEach((col) => {
      colDailyTotals[col.id] = rows.reduce((sum, r) => sum + (Number(r[col.id]) || 0), 0);
    });

    const dailyExtractedGrand = columns.reduce((sum, col) => sum + (colDailyTotals[col.id] || 0), 0);
    const dailyPdfGrand = rows.reduce((sum, r) => sum + (Number(r.pdfTotal) || 0), 0);

    const backlogExtractedTotal = columns.reduce(
      (sum, col) => sum + (Number(backlogs[col.id]) || 0),
      0
    );
    const backlogPdfTotal = Number(backlogs.pdfTotal) || 0;
    const backlogMatched = backlogExtractedTotal === backlogPdfTotal;

    const mismatchedRowsCount = rows.filter((r) => {
      const ext = columns.reduce((sum, col) => sum + (Number(r[col.id]) || 0), 0);
      return ext !== (Number(r.pdfTotal) || 0);
    }).length;

    const colCombinedTotals: Record<string, number> = {};
    columns.forEach((col) => {
      colCombinedTotals[col.id] = (colDailyTotals[col.id] || 0) + (Number(backlogs[col.id]) || 0);
    });

    const grandCombinedTotal = dailyExtractedGrand + backlogExtractedTotal;

    return {
      detectedMonth,
      unmappedCount,
      colDailyTotals,
      dailyExtractedGrand,
      dailyPdfGrand,
      backlogExtractedTotal,
      backlogPdfTotal,
      backlogMatched,
      mismatchedRowsCount,
      colCombinedTotals,
      grandCombinedTotal,
    };
  }, [columns, rows, backlogs]);

  const handleInitiateSave = () => {
    if (!isSuperAdmin) {
      setErrorPopup('Only Admin / Super Admin accounts can save monthly LPG targets.');
      return;
    }
    if (uploadSummary.unmappedCount > 0) {
      setErrorPopup(
        `Please map all Distribution Points to System DPs before saving (${uploadSummary.unmappedCount} unmapped remaining).`
      );
      return;
    }
    if (!uploadSummary.detectedMonth) {
      setErrorPopup('Could not determine the target month from uploaded rows.');
      return;
    }
    setConfirmSaveOpen(true);
  };

  // সিকিউর সার্ভার API রুটের মাধ্যমে ডেটাবেজে সেভ
  const handleConfirmSaveToDatabase = async () => {
    setIsSaving(true);
    setErrorPopup(null);

    try {
      const targetMonth = uploadSummary.detectedMonth;
      if (!targetMonth) throw new Error('Could not determine target month from data.');

      const targets: {
        target_date: string;
        dp_id: string;
        pdf_dp_name: string;
        target_quantity: number;
      }[] = [];

      rows.forEach((row) => {
        const exactDate = row.isoDate || formatExactDate(row.date);
        columns.forEach((col) => {
          targets.push({
            target_date: exactDate,
            dp_id: col.mappedDp,
            pdf_dp_name: col.pdfName,
            target_quantity: Math.max(0, Number(row[col.id]) || 0),
          });
        });
      });

      const backlogPayload = columns.map((col) => ({
        dp_id: col.mappedDp,
        pdf_dp_name: col.pdfName,
        backlog_quantity: Math.max(0, Number(backlogs[col.id]) || 0),
      }));

      const mappingPayload = columns.map((col) => ({
        pdf_dp_name: col.pdfName,
        mapped_dp_id: col.mappedDp,
      }));

      const headers = buildAuthHeaders();
      const res = await fetch('/api/dp/lpg-target-setup', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_targets',
          payload: {
            target_month: targetMonth,
            targets,
            backlogs: backlogPayload,
            mappings: mappingPayload,
          },
        }),
      });

      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save LPG target data.');
      }

      setSavedMappings(mappingPayload);
      setLastSavedMonth(targetMonth);
      setSavedRefreshTrigger((prev) => prev + 1);
      setConfirmSaveOpen(false);

      setSuccessPopup({
        month: targetMonth,
        dayCount: rows.length,
        dpCount: columns.length,
        grandTotal: uploadSummary.grandCombinedTotal,
      });
    } catch (error: any) {
      console.error('Database Save Error:', error);
      setConfirmSaveOpen(false);
      setErrorPopup(error?.message || 'Failed to save LPG target data.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800">
      {/* Sticky Sporty Dark Gradient Top Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-teal-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => router.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight leading-tight truncate">
                ⛽ LPG Refill Monthly Target Setup
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                Upload Monthly Target PDF, verify day-wise figures &amp; explore saved targets
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'saved' && (
              <button
                type="button"
                onClick={() => setSavedRefreshTrigger((n) => n + 1)}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition cursor-pointer"
              >
                <RefreshCw size={14} /> Refresh DB
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-[1680px] mx-auto p-3 sm:p-4 md:p-6 space-y-5 pb-12">
        {/* ২-ট্যাব ইন্টার‍্যাক্টিভ সুইচার */}
        <div className="bg-white border border-slate-200 rounded-2xl p-2 shadow-sm flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`flex-1 min-w-[220px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 text-white shadow-md'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {initLoading || isSuperAdmin ? <UploadCloud size={18} /> : <Lock size={16} />}
            <span>1. Upload &amp; Confirm Target PDF</span>
            {rows.length > 0 && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/20 text-white font-black">
                {uploadSummary.detectedMonth || `${rows.length} rows`}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`flex-1 min-w-[220px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
              activeTab === 'saved'
                ? 'bg-gradient-to-r from-slate-900 via-emerald-900 to-teal-800 text-white shadow-md'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Database size={18} />
            <span>2. Saved Targets (Month &amp; Date-Wise)</span>
          </button>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: SPORTY PDF UPLOAD & CONFIRMATION WORKFLOW                  */}
        {/* ================================================================= */}
        {activeTab === 'upload' && (
          <div className="space-y-5">
            {initLoading ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-500 shadow-sm">
                Verifying permissions &amp; loading system DP mappings...
              </div>
            ) : !isSuperAdmin ? (
              <div className="bg-white rounded-3xl border-2 border-dashed border-amber-300 p-10 text-center space-y-3 shadow-sm">
                <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Lock size={30} />
                </div>
                <h2 className="text-lg font-black text-slate-900">Admin Access Required</h2>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                  Only Admin / Super Admin accounts can upload or overwrite monthly LPG refill
                  targets. You can still view and export saved targets in Tab 2.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('saved')}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm shadow-md transition cursor-pointer"
                >
                  <Database size={16} />
                  <span>Go to Saved Targets →</span>
                </button>
              </div>
            ) : columns.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-indigo-900 text-white flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-black tracking-wide">
                      Upload Monthly LPG Refill Daily Target PDF
                    </h2>
                    <p className="text-[11px] text-indigo-200 font-semibold mt-0.5">
                      Automatically extracts all daily DP targets, day names &amp; monthly backlog
                      (#of HHs)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                    <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">
                      1. Upload PDF
                    </span>
                    <span className="text-indigo-300">→</span>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">
                      2. Verify &amp; Map DPs
                    </span>
                    <span className="text-indigo-300">→</span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200">
                      3. Save via Secure API
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-8">
                  <div
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    className={`rounded-3xl border-2 border-dashed p-10 sm:p-14 flex flex-col items-center justify-center text-center transition-all ${
                      dragActive
                        ? 'border-indigo-600 bg-indigo-50/80 scale-[1.01] shadow-inner'
                        : 'border-slate-300 bg-gradient-to-b from-slate-50 to-white hover:border-indigo-400 hover:bg-indigo-50/30'
                    }`}
                  >
                    <div
                      className={`w-20 h-20 rounded-2xl flex items-center justify-center mb-5 shadow-md transition-transform ${
                        dragActive
                          ? 'bg-indigo-600 text-white scale-110'
                          : 'bg-gradient-to-br from-indigo-600 to-sky-500 text-white'
                      }`}
                    >
                      <UploadCloud size={40} />
                    </div>

                    <h3 className="text-lg sm:text-xl font-black text-slate-900">
                      {loadingPdf
                        ? 'Extracting Daily Targets & Backlog from PDF...'
                        : 'Drag & Drop Target PDF Here'}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 font-semibold mt-1.5 max-w-md">
                      Supports official &ldquo;LPG Refill Daily Target Report&rdquo; multi-page
                      PDFs with DP columns and pending backlog row.
                    </p>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <label
                        className={`cursor-pointer inline-flex items-center gap-2 px-7 py-3 rounded-xl font-black text-sm shadow-lg transition-all ${
                          loadingPdf
                            ? 'bg-slate-400 text-white cursor-not-allowed'
                            : 'bg-indigo-600 hover:bg-indigo-700 text-white hover:scale-[1.02] active:scale-[0.98]'
                        }`}
                      >
                        <FileText size={18} />
                        <span>{loadingPdf ? 'Processing PDF...' : 'Browse & Upload PDF'}</span>
                        <input
                          type="file"
                          accept=".pdf"
                          className="hidden"
                          onChange={handleFileUpload}
                          disabled={loadingPdf}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => setActiveTab('saved')}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white border-2 border-slate-200 hover:border-emerald-400 text-slate-800 hover:text-emerald-900 font-extrabold text-sm transition cursor-pointer"
                      >
                        <Calendar size={16} />
                        <span>View Saved Months</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Sporty KPI & Validation Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 text-white p-4 shadow-md border border-indigo-800">
                    <span className="text-[10px] font-black uppercase text-indigo-300">
                      Target Month
                    </span>
                    <p className="text-xl sm:text-2xl font-black mt-1">
                      {uploadSummary.detectedMonth || '-'}
                    </p>
                    <p className="text-[10px] font-semibold text-indigo-200 mt-0.5 truncate">
                      {uploadedFileName || 'Parsed PDF'}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white p-4 shadow-sm border-2 border-sky-200">
                    <span className="text-[10px] font-black uppercase text-sky-700">
                      Daily Target Sum
                    </span>
                    <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-1">
                      {uploadSummary.dailyExtractedGrand.toLocaleString()}
                    </p>
                    <p className="text-[10px] font-bold text-slate-500 mt-0.5">
                      {rows.length} Days • PDF: {uploadSummary.dailyPdfGrand.toLocaleString()}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-amber-50 p-4 shadow-sm border-2 border-amber-200">
                    <span className="text-[10px] font-black uppercase text-amber-800">
                      Monthly Backlog
                    </span>
                    <p className="text-xl sm:text-2xl font-black text-amber-950 tabular-nums mt-1">
                      {uploadSummary.backlogExtractedTotal.toLocaleString()}
                    </p>
                    <p
                      className={`text-[10px] font-extrabold mt-0.5 ${
                        uploadSummary.backlogMatched ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      PDF: {uploadSummary.backlogPdfTotal.toLocaleString()} (
                      {uploadSummary.backlogMatched ? 'Matched ✓' : 'Mismatch ⚠'})
                    </p>
                  </div>

                  <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 shadow-md border border-emerald-500">
                    <span className="text-[10px] font-black uppercase text-emerald-100">
                      Grand Monthly Total
                    </span>
                    <p className="text-xl sm:text-2xl font-black tabular-nums mt-1">
                      {uploadSummary.grandCombinedTotal.toLocaleString()}
                    </p>
                    <p className="text-[10px] font-semibold text-emerald-100 mt-0.5">
                      Daily + Backlog ({columns.length} DPs)
                    </p>
                  </div>

                  <div
                    className={`col-span-2 lg:col-span-1 rounded-2xl p-4 shadow-sm border-2 flex flex-col justify-between ${
                      uploadSummary.mismatchedRowsCount === 0 &&
                      uploadSummary.backlogMatched &&
                      uploadSummary.unmappedCount === 0
                        ? 'bg-emerald-50 border-emerald-300'
                        : 'bg-rose-50 border-rose-300'
                    }`}
                  >
                    <span className="text-[10px] font-black uppercase text-slate-600">
                      Validation Check
                    </span>
                    <div className="mt-1 space-y-0.5 text-xs font-extrabold">
                      {uploadSummary.unmappedCount > 0 ? (
                        <p className="text-rose-700">
                          ⚠ {uploadSummary.unmappedCount} DP(s) unmapped
                        </p>
                      ) : (
                        <p className="text-emerald-700">✓ All {columns.length} DPs mapped</p>
                      )}
                      {uploadSummary.mismatchedRowsCount > 0 ? (
                        <p className="text-rose-700">
                          ⚠ {uploadSummary.mismatchedRowsCount} day(s) mismatch
                        </p>
                      ) : (
                        <p className="text-emerald-700">✓ All daily totals match</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Editable Verification Matrix */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm sm:text-base font-black">
                        Map System DPs &amp; Confirm Extracted Targets —{' '}
                        {uploadSummary.detectedMonth}
                      </h2>
                      <p className="text-[11px] text-slate-300 font-semibold">
                        Verify DP mappings, day-wise counts &amp; backlog before saving to database
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResetUpload}
                        disabled={isSaving}
                        className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-extrabold transition disabled:opacity-40 cursor-pointer"
                      >
                        ↺ Re-Upload PDF
                      </button>
                      <button
                        type="button"
                        onClick={handleInitiateSave}
                        disabled={isSaving || columns.length === 0}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-black shadow-md transition disabled:opacity-40 cursor-pointer"
                      >
                        <Save size={16} />
                        <span>{isSaving ? 'Saving...' : 'Confirm & Save to DB'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 border-b-2 border-slate-300 text-[10px] font-black uppercase text-slate-700">
                          <th className="px-3.5 py-3 border-r border-slate-200 min-w-[115px] sticky left-0 bg-slate-100 z-20">
                            Eligible Date
                          </th>
                          <th className="px-3 py-3 text-center border-r border-slate-200 min-w-[105px] sticky left-[115px] bg-slate-100 z-20">
                            Day
                          </th>
                          {columns.map((col) => {
                            const isMapped = Boolean(col.mappedDp);
                            return (
                              <th
                                key={col.id}
                                className={`px-2 py-2.5 border-r border-slate-200 min-w-[155px] align-top ${
                                  isMapped ? 'bg-indigo-50/50' : 'bg-amber-50/70'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 mb-1.5">
                                  <span className="font-black text-indigo-900 truncate">
                                    {col.pdfName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removeColumn(col.id, col.pdfName)}
                                    disabled={isSaving}
                                    title="Remove DP Column"
                                    className="text-rose-500 hover:bg-rose-100 p-1 rounded transition cursor-pointer"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                                <select
                                  value={col.mappedDp}
                                  onChange={(e) => updateMapping(col.id, e.target.value)}
                                  disabled={isSaving}
                                  className={`w-full px-2 py-1.5 rounded-lg text-[11px] font-bold outline-none border ${
                                    isMapped
                                      ? 'bg-white border-emerald-400 text-slate-900'
                                      : 'bg-amber-100/80 border-amber-400 text-amber-950'
                                  }`}
                                >
                                  <option value="">-- Select System DP --</option>
                                  {systemDps.map((dp) => (
                                    <option key={dp.id} value={dp.id}>
                                      {dp.code ? `[${dp.code}] ` : ''}
                                      {dp.name}
                                    </option>
                                  ))}
                                </select>
                              </th>
                            );
                          })}
                          <th className="px-3 py-3 border-r border-slate-200 bg-indigo-100/70 text-indigo-950 text-center whitespace-nowrap">
                            Extracted
                            <br />
                            Total
                          </th>
                          <th className="px-3 py-3 border-r border-slate-200 bg-sky-100/70 text-sky-950 text-center whitespace-nowrap">
                            PDF
                            <br />
                            Total
                          </th>
                          <th className="px-3 py-3 bg-slate-200/70 text-slate-800 text-center whitespace-nowrap">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {rows.map((row, idx) => {
                          const extractedTotal = columns.reduce(
                            (sum, col) => sum + (Number(row[col.id]) || 0),
                            0
                          );
                          const isMatched = extractedTotal === (Number(row.pdfTotal) || 0);

                          return (
                            <tr
                              key={row.isoDate || idx}
                              className={
                                !isMatched
                                  ? 'bg-rose-50/40'
                                  : idx % 2 === 1
                                  ? 'bg-slate-50/50 hover:bg-indigo-50/25'
                                  : 'hover:bg-indigo-50/25'
                              }
                            >
                              <td className="px-3.5 py-2 font-extrabold text-slate-900 border-r border-slate-200 whitespace-nowrap sticky left-0 bg-inherit z-10">
                                {row.date}
                              </td>
                              <td className="px-3 py-2 text-center border-r border-slate-200 whitespace-nowrap sticky left-[115px] bg-inherit z-10">
                                <span
                                  className={`inline-block text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${getDayBadgeStyle(
                                    row.dayName
                                  )}`}
                                >
                                  {row.dayName}
                                </span>
                              </td>
                              {columns.map((col) => (
                                <td key={col.id} className="px-2 py-1.5 border-r border-slate-200">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    value={row[col.id] ?? 0}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    onKeyDown={preventArrowKeyStep}
                                    onChange={(e) =>
                                      updateRowValue(row.isoDate, col.id, e.target.value)
                                    }
                                    disabled={isSaving}
                                    className={`w-full px-2 py-1.5 border border-slate-200 rounded-lg text-right font-bold text-slate-900 bg-white focus:border-indigo-500 outline-none ${NO_SPINNER_CLS}`}
                                  />
                                </td>
                              ))}
                              <td className="px-3 py-2 border-r border-slate-200 font-black text-right bg-indigo-50/50 text-indigo-950 tabular-nums">
                                {extractedTotal.toLocaleString()}
                              </td>
                              <td className="px-3 py-2 border-r border-slate-200 font-bold text-right bg-sky-50/50 text-sky-900 tabular-nums">
                                {(Number(row.pdfTotal) || 0).toLocaleString()}
                              </td>
                              <td className="px-3 py-2 text-center whitespace-nowrap">
                                <span
                                  className={`inline-block text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                    isMatched
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : 'bg-rose-100 text-rose-800 border-rose-300'
                                  }`}
                                >
                                  {isMatched ? 'Matched ✓' : 'Mismatch ⚠'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>

                      <tfoot>
                        {/* Daily Total Row */}
                        <tr className="bg-slate-800 text-white font-black text-xs border-t-2 border-slate-900">
                          <td className="px-3.5 py-3 uppercase border-r border-slate-700 sticky left-0 bg-slate-800 z-10">
                            Daily Total
                          </td>
                          <td className="px-3 py-3 text-center text-[10px] text-slate-300 border-r border-slate-700 sticky left-[115px] bg-slate-800 z-10">
                            {rows.length} Days
                          </td>
                          {columns.map((col) => (
                            <td
                              key={col.id}
                              className="px-3 py-3 text-right border-r border-slate-700 tabular-nums text-sky-200"
                            >
                              {(uploadSummary.colDailyTotals[col.id] || 0).toLocaleString()}
                            </td>
                          ))}
                          <td className="px-3 py-3 text-right border-r border-slate-700 tabular-nums text-emerald-300">
                            {uploadSummary.dailyExtractedGrand.toLocaleString()}
                          </td>
                          <td className="px-3 py-3 text-right border-r border-slate-700 tabular-nums text-sky-300">
                            {uploadSummary.dailyPdfGrand.toLocaleString()}
                          </td>
                          <td className="px-3 py-3 text-center text-[10px]">
                            {uploadSummary.dailyExtractedGrand === uploadSummary.dailyPdfGrand ? (
                              <span className="text-emerald-300">Matched ✓</span>
                            ) : (
                              <span className="text-rose-300">Mismatch ⚠</span>
                            )}
                          </td>
                        </tr>

                        {/* Monthly Backlog Row */}
                        <tr className="bg-amber-50 border-t-2 border-amber-300">
                          <td className="px-3.5 py-3 font-black text-amber-950 uppercase border-r border-amber-200 sticky left-0 bg-amber-50 z-10">
                            Monthly Backlog
                          </td>
                          <td className="px-3 py-3 text-center text-[10px] font-extrabold text-amber-800 border-r border-amber-200 sticky left-[115px] bg-amber-50 z-10">
                            #of HHs
                          </td>
                          {columns.map((col) => (
                            <td key={col.id} className="px-2 py-2 border-r border-amber-200">
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={backlogs[col.id] ?? 0}
                                onWheel={(e) => e.currentTarget.blur()}
                                onKeyDown={preventArrowKeyStep}
                                onChange={(e) => updateBacklogValue(col.id, e.target.value)}
                                disabled={isSaving}
                                className={`w-full px-2 py-1.5 border border-amber-300 rounded-lg text-right font-black text-amber-950 bg-white focus:border-amber-600 outline-none ${NO_SPINNER_CLS}`}
                              />
                            </td>
                          ))}
                          <td className="px-3 py-3 border-r border-amber-200 font-black text-right bg-amber-100/80 text-amber-950 tabular-nums">
                            {uploadSummary.backlogExtractedTotal.toLocaleString()}
                          </td>
                          <td className="px-3 py-3 border-r border-amber-200 font-bold text-right bg-amber-100/50 text-amber-900 tabular-nums">
                            {uploadSummary.backlogPdfTotal.toLocaleString()}
                          </td>
                          <td className="px-3 py-3 text-center whitespace-nowrap">
                            <span
                              className={`inline-block text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                uploadSummary.backlogMatched
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : 'bg-rose-100 text-rose-800 border-rose-300'
                              }`}
                            >
                              {uploadSummary.backlogMatched ? 'Matched ✓' : 'Mismatch ⚠'}
                            </span>
                          </td>
                        </tr>

                        {/* Grand Combined Monthly Total Row */}
                        <tr className="bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white font-black text-xs border-t-2 border-emerald-900">
                          <td className="px-3.5 py-3.5 uppercase border-r border-emerald-600/60 sticky left-0 bg-emerald-800 z-10">
                            Grand Total
                          </td>
                          <td className="px-3 py-3.5 text-center text-[10px] text-emerald-100 border-r border-emerald-600/60 sticky left-[115px] bg-emerald-800 z-10">
                            Daily + Backlog
                          </td>
                          {columns.map((col) => (
                            <td
                              key={col.id}
                              className="px-3 py-3.5 text-right border-r border-emerald-600/60 tabular-nums"
                            >
                              {(uploadSummary.colCombinedTotals[col.id] || 0).toLocaleString()}
                            </td>
                          ))}
                          <td className="px-3 py-3.5 text-right border-r border-emerald-600/60 tabular-nums text-amber-300 text-sm">
                            {uploadSummary.grandCombinedTotal.toLocaleString()}
                          </td>
                          <td className="px-3 py-3.5 text-right border-r border-emerald-600/60 tabular-nums text-emerald-100">
                            {(
                              uploadSummary.dailyPdfGrand + uploadSummary.backlogPdfTotal
                            ).toLocaleString()}
                          </td>
                          <td className="px-3 py-3.5 text-center text-[10px] text-emerald-100">
                            Ready
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: SAVED TARGETS (MONTH & DATE-WISE INTERACTIVE VIEW)         */}
        {/* ================================================================= */}
        {activeTab === 'saved' && (
          <SavedLpgTargetView
            refreshTrigger={savedRefreshTrigger}
            preferredMonth={lastSavedMonth || undefined}
          />
        )}
      </div>

      {/* CONFIRM SAVE MODAL */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isSaving && setConfirmSaveOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-indigo-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-indigo-950">
                  Confirm Save Monthly LPG Targets
                </h3>
                <p className="text-xs font-bold text-indigo-700 mt-0.5">
                  Month: {uploadSummary.detectedMonth}
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setConfirmSaveOpen(false)}
                className="px-2.5 py-1 bg-white border border-indigo-200 text-indigo-700 rounded-lg font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">Target Month:</span>
                  <span className="font-black text-slate-900">{uploadSummary.detectedMonth}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">Distribution Points:</span>
                  <span className="font-black text-slate-900">{columns.length} Mapped DPs</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">Eligible Days:</span>
                  <span className="font-black text-slate-900">{rows.length} Days</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200">
                  <span className="text-slate-600 font-bold">Daily Target Sum:</span>
                  <span className="font-black text-indigo-800">
                    {uploadSummary.dailyExtractedGrand.toLocaleString()} HH
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 font-bold">Monthly Backlog:</span>
                  <span className="font-black text-amber-800">
                    {uploadSummary.backlogExtractedTotal.toLocaleString()} HH
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm">
                  <span className="font-black text-slate-900">Grand Monthly Target:</span>
                  <span className="font-black text-emerald-700">
                    {uploadSummary.grandCombinedTotal.toLocaleString()} HH
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                If targets already exist for <strong>{uploadSummary.detectedMonth}</strong>, they
                will be cleanly replaced via the secure server API.
              </p>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmSaveToDatabase}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? 'Saving via Secure API...' : '✓ Yes, Save Target Data Now'}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setConfirmSaveOpen(false)}
                className="w-full py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ERROR POPUP */}
      {errorPopup && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => setErrorPopup(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-rose-200 p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto w-16 h-16 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
              <XCircle size={34} />
            </div>
            <h3 className="text-lg font-black text-slate-900">Attention Required</h3>
            <p className="text-xs font-semibold text-slate-600 mt-2 leading-relaxed">{errorPopup}</p>
            <button
              type="button"
              onClick={() => setErrorPopup(null)}
              className="mt-5 w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-extrabold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* BIG GREEN TICK SUCCESS POPUP */}
      {successPopup && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4"
          onClick={() => {
            setSuccessPopup(null);
            handleResetUpload();
            setActiveTab('saved');
          }}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-emerald-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50 shadow-inner mb-4">
                <div className="w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg">
                  <CheckCircle size={34} />
                </div>
              </div>
              <h3 className="text-xl font-black text-slate-900">LPG Targets Saved Successfully!</h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5">
                Saved <strong>{successPopup.dayCount}</strong> days across{' '}
                <strong>{successPopup.dpCount}</strong> DPs for{' '}
                <strong>{successPopup.month}</strong>.
              </p>
              <div className="mt-3 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-black text-emerald-900">
                Grand Monthly Target: {successPopup.grandTotal.toLocaleString()} HH
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setSuccessPopup(null);
                  handleResetUpload();
                  setActiveTab('saved');
                }}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md cursor-pointer"
              >
                View Saved Data in Tab 2 →
              </button>
              <button
                type="button"
                onClick={() => {
                  setSuccessPopup(null);
                  handleResetUpload();
                }}
                className="w-full py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Upload Another Month
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}