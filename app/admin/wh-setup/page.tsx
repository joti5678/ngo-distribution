'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Warehouse,
  X,
  XCircle,
} from 'lucide-react';
import { StyledExcelColumn, exportStyledExcelWorkbook } from '@/lib/styledExcel';

interface WarehouseRecord {
  id: string;
  name: string;
  code: string | null;
  location_name: string | null;
  gps_coordinates: string | null;
  created_at?: string | null;
}

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function WarehouseSetupPage() {
  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Create Form States
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [locationName, setLocationName] = useState('');
  const [gpsCoordinates, setGpsCoordinates] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [showMobileForm, setShowMobileForm] = useState(false);

  // Interactive Edit Modal States (Common Master Password Protected)
  const [whToEdit, setWhToEdit] = useState<WarehouseRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editGps, setEditGps] = useState('');
  const [editMasterPwd, setEditMasterPwd] = useState('');
  const [editErr, setEditErr] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Search & Export
  const [searchTerm, setSearchTerm] = useState('');
  const [exportingExcel, setExportingExcel] = useState(false);

  // Bulk Upload States
  const [isBulkPreviewOpen, setIsBulkPreviewOpen] = useState(false);
  const [bulkData, setBulkData] = useState<any[]>([]);
  const [invalidRows, setInvalidRows] = useState<any[]>([]);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Common Master Password Delete Modal
  const [whToDelete, setWhToDelete] = useState<WarehouseRecord | null>(null);
  const [deleteMasterPwd, setDeleteMasterPwd] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Toast Notice
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const callApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/admin/master-setup', {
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

  const fetchWarehouses = useCallback(async () => {
    setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/master-setup?section=warehouses', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load warehouses.');
      setWarehouses(data.warehouses || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load warehouses.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWarehouses();
  }, [fetchWarehouses]);

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;

    setIsCreating(true);
    try {
      const res = await callApi('create_wh', {
        name: name.trim(),
        code: code.trim(),
        location_name: locationName.trim(),
        gps_coordinates: gpsCoordinates.trim(),
      });
      if (res.item) {
        setWarehouses((prev) => [res.item, ...prev]);
      }
      showNotice('ok', res.message || 'Warehouse created successfully!');
      setName('');
      setCode('');
      setLocationName('');
      setGpsCoordinates('');
      setShowMobileForm(false);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create warehouse.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (w: WarehouseRecord) => {
    setWhToEdit(w);
    setEditName(w.name || '');
    setEditCode(w.code || '');
    setEditLocation(w.location_name || '');
    setEditGps(w.gps_coordinates || '');
    setEditMasterPwd('');
    setEditErr('');
  };

  const handleConfirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whToEdit) return;
    setEditErr('');

    if (!editName.trim() || !editCode.trim()) {
      setEditErr('Warehouse Name and Warehouse Code are required.');
      return;
    }
    if (!editMasterPwd.trim()) {
      setEditErr('Common Master Password is required to update.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await callApi(
        'update_wh',
        {
          id: whToEdit.id,
          name: editName.trim(),
          code: editCode.trim(),
          location_name: editLocation.trim(),
          gps_coordinates: editGps.trim(),
        },
        editMasterPwd
      );

      if (res.item) {
        setWarehouses((prev) => prev.map((w) => (w.id === whToEdit.id ? res.item : w)));
      }
      setWhToEdit(null);
      showNotice('ok', res.message || 'Warehouse updated successfully!');
    } catch (err: any) {
      setEditErr(err?.message || 'Failed to update warehouse.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whToDelete) return;
    setDeleteErr('');

    if (!deleteConfirmed) {
      setDeleteErr('Please tick the confirmation checkbox first.');
      return;
    }
    if (!deleteMasterPwd.trim()) {
      setDeleteErr('Common Master Password is required.');
      return;
    }

    setIsDeleting(true);
    try {
      const res = await callApi('delete_wh', { id: whToDelete.id }, deleteMasterPwd);
      setWarehouses((prev) => prev.filter((w) => w.id !== whToDelete.id));
      setWhToDelete(null);
      showNotice('ok', res.message || 'Warehouse deleted permanently.');
    } catch (err: any) {
      setDeleteErr(err?.message || 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const downloadDemoExcel = async () => {
    await exportStyledExcelWorkbook('Warehouse_Upload_Format.xlsx', [
      {
        sheetName: 'Warehouses',
        title: 'Warehouses Bulk Upload Template',
        subtitle: 'Warehouse Name and Warehouse Code are mandatory. Keep codes unique.',
        columns: [
          { key: 'Warehouse Name', header: 'Warehouse Name', width: 28, align: 'left' },
          { key: 'Warehouse Code', header: 'Warehouse Code', width: 18, align: 'center' },
          { key: 'Location', header: 'Location', width: 24, align: 'left' },
          { key: 'GPS', header: 'GPS', width: 22, align: 'center' },
        ],
        rows: [
          { 'Warehouse Name': 'Central WH Ukhiya', 'Warehouse Code': 'CWH-UKH-01', Location: 'Ukhiya', GPS: '21.2100, 92.1500' },
          { 'Warehouse Name': 'LPG Sub-WH Camp 4', 'Warehouse Code': 'LPG-C04-02', Location: 'Camp 4', GPS: '21.1980, 92.1420' },
        ],
      },
    ]);
  };

  const handleExportExcel = async () => {
    if (filteredWarehouses.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'code', header: 'Warehouse Code', width: 18, align: 'center' },
        { key: 'name', header: 'Warehouse Name', width: 32, align: 'left' },
        { key: 'location', header: 'Location', width: 26, align: 'left' },
        { key: 'gps', header: 'GPS Coordinates', width: 22, align: 'center' },
      ];
      const rows = filteredWarehouses.map((w, idx) => ({
        sl: idx + 1,
        code: w.code || '-',
        name: w.name,
        location: w.location_name || '-',
        gps: w.gps_coordinates || '-',
      }));
      await exportStyledExcelWorkbook(`Warehouses_Master_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Warehouses',
          title: 'Warehouses Master Registry',
          subtitle: `Total Warehouses: ${rows.length}  |  Exported (GMT+6): ${getTodayGmt6()}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];

        const headerIdx = matrix.findIndex(
          (row) =>
            Array.isArray(row) &&
            row.some((c) => ['warehouse name', 'name'].includes(String(c || '').trim().toLowerCase()))
        );
        const rows: any[] =
          headerIdx > 0
            ? XLSX.utils.sheet_to_json(sheet, { range: headerIdx, defval: '' })
            : XLSX.utils.sheet_to_json(sheet, { defval: '' });

        const validItems: any[] = [];
        const invalidItems: any[] = [];
        const seenCodes = new Set(warehouses.map((w) => String(w.code || '').toLowerCase()));

        rows.forEach((row: any, idx: number) => {
          const wName = String(row['Warehouse Name'] || row['Name'] || row['name'] || '').trim();
          const wCode = String(row['Warehouse Code'] || row['Code'] || row['code'] || '').trim();
          const wLoc = String(row['Location'] || row['location'] || '').trim();
          const wGps = String(row['GPS'] || row['gps'] || '').trim();
          const rowNum = (headerIdx > 0 ? headerIdx : 0) + idx + 2;

          if (!wName || !wCode) {
            invalidItems.push({
              row: rowNum,
              details: `Name: ${wName || '-'}, Code: ${wCode || '-'}`,
              error: 'Warehouse Name and Code are required',
            });
            return;
          }
          if (seenCodes.has(wCode.toLowerCase())) {
            invalidItems.push({
              row: rowNum,
              details: `Code: ${wCode}`,
              error: 'Duplicate Warehouse Code',
            });
            return;
          }
          seenCodes.add(wCode.toLowerCase());
          validItems.push({ name: wName, code: wCode, location_name: wLoc, gps_coordinates: wGps });
        });

        setBulkData(validItems);
        setInvalidRows(invalidItems);
        setIsBulkPreviewOpen(true);
      } catch {
        showNotice('err', 'Failed to read Excel file. Please use the Demo Format.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const confirmBulkUpload = async () => {
    if (bulkData.length === 0) return;
    setIsBulkSaving(true);
    try {
      const res = await callApi('bulk_create_whs', { items: bulkData });
      if (Array.isArray(res.items)) {
        setWarehouses((prev) => [...res.items, ...prev]);
      }
      setIsBulkPreviewOpen(false);
      setBulkData([]);
      showNotice('ok', res.message || 'Warehouses imported successfully!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Bulk upload failed.');
    } finally {
      setIsBulkSaving(false);
    }
  };

  const filteredWarehouses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return warehouses;
    return warehouses.filter(
      (w) =>
        (w.name || '').toLowerCase().includes(q) ||
        (w.code || '').toLowerCase().includes(q) ||
        (w.location_name || '').toLowerCase().includes(q)
    );
  }, [warehouses, searchTerm]);

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-rose-950 to-red-950 text-white border-b border-rose-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1580px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-rose-500/25 border border-rose-400/50 flex items-center justify-center text-rose-300 shrink-0">
              <Warehouse size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Warehouse Setup
              </h1>
              <p className="text-[11px] font-semibold text-rose-200/85 truncate">
                Configure central, sub-warehouse &amp; LPG storage facilities (Master Password guarded)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileForm((v) => !v)}
              className="xl:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black"
            >
              <Plus size={14} />
              <span>{showMobileForm ? 'Hide Form' : 'Add WH'}</span>
            </button>

            <Link
              href="/admin/dp-wh-connection"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition"
            >
              <Link2 size={14} className="text-rose-300" />
              <span>DP Mapping</span>
            </Link>

            <button
              type="button"
              onClick={downloadDemoExcel}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Download size={14} />
              <span>Demo</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition cursor-pointer"
            >
              <Upload size={14} />
              <span>Bulk Upload</span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".xlsx,.xls"
              className="hidden"
            />
          </div>
        </div>
      </header>

      <div className="max-w-[1580px] mx-auto p-3.5 sm:p-5 space-y-5">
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
              Only Super Admin / Admin accounts can manage Warehouse master setup.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Add New Warehouse Form */}
            <div
              className={`xl:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm xl:sticky xl:top-20 ${
                showMobileForm ? 'block' : 'hidden xl:block'
              }`}
            >
              <h2 className="text-base font-black text-slate-900 mb-4 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
                  <Plus size={17} />
                </span>
                Add New Warehouse
              </h2>

              <form onSubmit={handleCreateWarehouse} className="space-y-3.5">
                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    Warehouse Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="e.g. Central WH Ukhiya"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    Warehouse Code (Unique) *
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                    placeholder="e.g. CWH-UKH-01"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    Location Name
                  </label>
                  <input
                    type="text"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="e.g. Balukhali, Ukhiya"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    GPS Coordinates
                  </label>
                  <input
                    type="text"
                    value={gpsCoordinates}
                    onChange={(e) => setGpsCoordinates(e.target.value)}
                    placeholder="e.g. 21.1938, 92.1487"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-semibold text-slate-900 outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isCreating}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white font-black text-sm shadow-md transition disabled:opacity-50 cursor-pointer"
                >
                  {isCreating ? 'Saving...' : 'Save Warehouse'}
                </button>
              </form>
            </div>

            {/* RIGHT: Warehouses List */}
            <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-black text-slate-900 uppercase">
                    Warehouses ({filteredWarehouses.length})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:w-56">
                    <Search
                      size={14}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search warehouse, code..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-rose-500"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={filteredWarehouses.length === 0 || exportingExcel}
                    onClick={handleExportExcel}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold disabled:opacity-40 cursor-pointer"
                  >
                    <Download size={13} />
                    <span>{exportingExcel ? '...' : 'Excel'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={fetchWarehouses}
                    disabled={isLoading}
                    className="p-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700"
                    title="Refresh"
                  >
                    <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {isLoading ? (
                  <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 size={18} className="animate-spin text-rose-600" />
                    <span>Loading Warehouses...</span>
                  </div>
                ) : filteredWarehouses.length === 0 ? (
                  <div className="p-12 text-center text-sm font-bold text-slate-400">
                    No warehouses configured yet.
                  </div>
                ) : (
                  filteredWarehouses.map((w, idx) => (
                    <div
                      key={w.id}
                      className="p-4 hover:bg-rose-50/25 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span className="w-8 h-8 rounded-xl bg-rose-100 text-rose-800 border border-rose-200 font-black text-xs flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-black text-slate-900 text-sm truncate">{w.name}</p>
                            <span className="font-mono text-[10.5px] font-black px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                              {w.code || 'N/A'}
                            </span>
                            <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Active
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-semibold">
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={12} className="text-slate-400" />
                              {w.location_name || 'No location specified'}
                            </span>
                            {w.gps_coordinates && (
                              <span className="font-mono text-[10px] text-slate-400">
                                ({w.gps_coordinates})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(w)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-xs font-extrabold transition cursor-pointer"
                        >
                          <Edit3 size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWhToDelete(w);
                            setDeleteMasterPwd('');
                            setDeleteConfirmed(false);
                            setDeleteErr('');
                          }}
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                          title="Delete Warehouse"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* INTERACTIVE EDIT WAREHOUSE MODAL (COMMON MASTER PASSWORD REQUIRED) */}
      {/* ================================================================= */}
      {whToEdit && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setWhToEdit(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-slate-900 via-rose-950 to-red-950 text-white flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">
                  Master Password Protected Edit
                </p>
                <h3 className="text-base font-black truncate mt-0.5">Edit Warehouse</h3>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setWhToEdit(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleConfirmEdit}
              className="p-5 space-y-3.5 overflow-y-auto custom-scrollbar text-xs"
            >
              {editErr && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold">
                  ⚠️ {editErr}
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Warehouse Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-rose-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Warehouse Code (Unique) *
                </label>
                <input
                  type="text"
                  required
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-rose-500 text-sm font-mono font-bold text-slate-900 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Location Name
                  </label>
                  <input
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    placeholder="e.g. Ukhiya"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-rose-500 text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    GPS Coordinates
                  </label>
                  <input
                    type="text"
                    value={editGps}
                    onChange={(e) => setEditGps(e.target.value)}
                    placeholder="21.19, 92.14"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-rose-500 text-xs font-mono font-semibold text-slate-900 outline-none"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-200 space-y-1.5">
                <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-amber-900">
                  <KeyRound size={13} /> Common Master Password *
                </label>
                <input
                  type="password"
                  required
                  value={editMasterPwd}
                  onChange={(e) => {
                    setEditMasterPwd(e.target.value);
                    setEditErr('');
                  }}
                  placeholder="Enter Common Master Password to authorize"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 focus:border-rose-600 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setWhToEdit(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit || !editMasterPwd.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white font-black shadow-md flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  {isSavingEdit ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    'Verify & Update WH'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK UPLOAD PREVIEW MODAL */}
      {isBulkPreviewOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isBulkSaving && setIsBulkPreviewOpen(false)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-black text-base">Bulk Warehouse Import Validation</h3>
                <p className="text-xs text-rose-300 font-bold mt-0.5">
                  {bulkData.length} Valid • {invalidRows.length} Invalid
                </p>
              </div>
              <button
                type="button"
                disabled={isBulkSaving}
                onClick={() => setIsBulkPreviewOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-slate-50 space-y-4 custom-scrollbar text-xs">
              {invalidRows.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 space-y-1.5">
                  <p className="font-black text-rose-800 uppercase text-[10.5px]">
                    Skipped Errors ({invalidRows.length})
                  </p>
                  {invalidRows.map((err, i) => (
                    <p key={i} className="text-rose-700 font-semibold">
                      Row {err.row}: {err.details} — {err.error}
                    </p>
                  ))}
                </div>
              )}

              {bulkData.length > 0 ? (
                <div className="bg-white border border-emerald-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-emerald-50 border-b border-emerald-200 text-[10px] font-black uppercase text-emerald-900">
                      <tr>
                        <th className="px-3.5 py-2.5">Warehouse Name</th>
                        <th className="px-3.5 py-2.5">Code</th>
                        <th className="px-3.5 py-2.5">Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulkData.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3.5 py-2 font-bold text-slate-900">{item.name}</td>
                          <td className="px-3.5 py-2 font-mono font-bold text-rose-700">
                            {item.code}
                          </td>
                          <td className="px-3.5 py-2 text-slate-600">{item.location_name || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-center p-8 text-slate-400 font-bold">
                  No valid Warehouses found in the uploaded file.
                </p>
              )}
            </div>

            <div className="p-4 bg-white border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={isBulkSaving}
                onClick={() => setIsBulkPreviewOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkData.length === 0 || isBulkSaving}
                onClick={confirmBulkUpload}
                className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs shadow-md disabled:opacity-45 cursor-pointer"
              >
                {isBulkSaving ? 'Importing...' : `Import ${bulkData.length} Warehouse(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD DELETE MODAL */}
      {whToDelete && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setWhToDelete(null)}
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
                <h3 className="text-base font-black mt-0.5">Delete Warehouse Permanently</h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setWhToDelete(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950">
                Delete <strong>{whToDelete.name}</strong> ({whToDelete.code})? Any Distribution
                Point links and user warehouse assignments will be unlinked safely before deletion.
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteConfirmed}
                  onChange={(e) => {
                    setDeleteConfirmed(e.target.checked);
                    setDeleteErr('');
                  }}
                  className="mt-0.5 w-4 h-4 accent-rose-600 rounded shrink-0"
                />
                <span className="font-bold text-slate-800 leading-snug">
                  I confirm I want to permanently remove this Warehouse.
                </span>
              </label>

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
                  value={deleteMasterPwd}
                  onChange={(e) => {
                    setDeleteMasterPwd(e.target.value);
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
                  onClick={() => setWhToDelete(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeleting || !deleteConfirmed || !deleteMasterPwd.trim()}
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