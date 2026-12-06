'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Handshake,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { StyledExcelColumn, exportStyledExcelWorkbook } from '@/lib/styledExcel';

interface PartnerRecord {
  id: string;
  name: string;
  type: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  created_at?: string | null;
}

const PARTNER_TYPES = ['Partner', 'Donor', 'Implementing NGO', 'UN Agency'] as const;

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function PartnerSetupPage() {
  const [partners, setPartners] = useState<PartnerRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Create Form States
  const [name, setName] = useState('');
  const [type, setType] = useState<string>('Partner');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [showMobileForm, setShowMobileForm] = useState(false);

  // Filters & Export
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [exportingExcel, setExportingExcel] = useState(false);

  // Interactive Edit Modal (Common Master Password Protected)
  const [partnerToEdit, setPartnerToEdit] = useState<PartnerRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState('Partner');
  const [editContact, setEditContact] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editMasterPwd, setEditMasterPwd] = useState('');
  const [editErr, setEditErr] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Common Master Password Delete Modal
  const [partnerToDelete, setPartnerToDelete] = useState<PartnerRecord | null>(null);
  const [deleteMasterPwd, setDeleteMasterPwd] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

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

  const fetchPartners = useCallback(async () => {
    setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/master-setup?section=partners', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load partners.');
      setPartners(data.partners || []);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load partners.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPartners();
  }, [fetchPartners]);

  const handleAddPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !type.trim()) return;

    setIsCreating(true);
    try {
      const res = await callApi('create_partner', {
        name: name.trim(),
        type: type.trim(),
        contact_person: contactPerson.trim(),
        email: email.trim(),
        phone: phone.trim(),
      });
      if (res.item) {
        setPartners((prev) => [res.item, ...prev]);
      }
      setName('');
      setContactPerson('');
      setEmail('');
      setPhone('');
      setShowMobileForm(false);
      showNotice('ok', res.message || 'Partner registered successfully!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to add partner.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (p: PartnerRecord) => {
    setPartnerToEdit(p);
    setEditName(p.name || '');
    setEditType(p.type || 'Partner');
    setEditContact(p.contact_person || '');
    setEditEmail(p.email || '');
    setEditPhone(p.phone || '');
    setEditMasterPwd('');
    setEditErr('');
  };

  const handleConfirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerToEdit) return;
    setEditErr('');

    if (!editName.trim()) {
      setEditErr('Organization Name is required.');
      return;
    }
    if (!editMasterPwd.trim()) {
      setEditErr('Common Master Password is required.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await callApi(
        'update_partner',
        {
          id: partnerToEdit.id,
          name: editName.trim(),
          type: editType.trim(),
          contact_person: editContact.trim(),
          email: editEmail.trim(),
          phone: editPhone.trim(),
        },
        editMasterPwd
      );
      if (res.item) {
        setPartners((prev) => prev.map((p) => (p.id === partnerToEdit.id ? res.item : p)));
      }
      setPartnerToEdit(null);
      showNotice('ok', res.message || 'Partner updated successfully!');
    } catch (err: any) {
      setEditErr(err?.message || 'Update failed.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerToDelete) return;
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
      const res = await callApi('delete_partner', { id: partnerToDelete.id }, deleteMasterPwd);
      setPartners((prev) => prev.filter((p) => p.id !== partnerToDelete.id));
      setPartnerToDelete(null);
      showNotice('ok', res.message || 'Partner deleted permanently.');
    } catch (err: any) {
      setDeleteErr(err?.message || 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredPartners = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return partners.filter((p) => {
      const matchType =
        typeFilter === 'ALL' || String(p.type || '').toLowerCase() === typeFilter.toLowerCase();
      const matchSearch =
        !q ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.contact_person || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q);
      return matchType && matchSearch;
    });
  }, [partners, typeFilter, searchTerm]);

  const stats = useMemo(() => {
    const donors = partners.filter((p) => String(p.type || '').toLowerCase() === 'donor').length;
    return {
      total: partners.length,
      donors,
      implementing: partners.length - donors,
    };
  }, [partners]);

  const handleExportExcel = async () => {
    if (filteredPartners.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'name', header: 'Organization Name', width: 32, align: 'left' },
        { key: 'type', header: 'Partner Type', width: 18, align: 'center' },
        { key: 'contact', header: 'Contact Person', width: 24, align: 'left' },
        { key: 'phone', header: 'Phone', width: 18, align: 'center' },
        { key: 'email', header: 'Email', width: 28, align: 'left' },
      ];
      const rows = filteredPartners.map((p, idx) => ({
        sl: idx + 1,
        name: p.name,
        type: p.type,
        contact: p.contact_person || '-',
        phone: p.phone || '-',
        email: p.email || '-',
      }));
      await exportStyledExcelWorkbook(`Partners_Registry_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Partners',
          title: 'Partners, Donors & Agencies Registry',
          subtitle: `Total Listed: ${rows.length}  |  Exported (GMT+6): ${getTodayGmt6()}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const getTypeBadge = (t: string) => {
    const low = String(t || '').toLowerCase();
    if (low === 'donor' || low.includes('un')) {
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    }
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Sporty Header */}
      <header className="bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950 text-white border-b border-emerald-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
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
            <div className="w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <Handshake size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Partner &amp; Donor Setup
              </h1>
              <p className="text-[11px] font-semibold text-emerald-200/85 truncate">
                Register NGOs, Donors &amp; Agencies (Edit &amp; Delete Master Password protected)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileForm((v) => !v)}
              className="xl:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black"
            >
              <Plus size={14} />
              <span>{showMobileForm ? 'Hide Form' : 'Add Partner'}</span>
            </button>

            <button
              type="button"
              disabled={filteredPartners.length === 0 || exportingExcel}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold disabled:opacity-40 cursor-pointer"
            >
              <Download size={14} />
              <span>{exportingExcel ? '...' : 'Excel'}</span>
            </button>

            <button
              type="button"
              onClick={fetchPartners}
              disabled={isLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white"
              title="Refresh"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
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
              Only Super Admin / Admin accounts can manage partners and donors.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Register Partner Form */}
            <div
              className={`xl:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm xl:sticky xl:top-20 ${
                showMobileForm ? 'block' : 'hidden xl:block'
              }`}
            >
              <h2 className="text-base font-black text-slate-900 mb-4 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
                  <Plus size={17} />
                </span>
                Register New Partner
              </h2>

              <form onSubmit={handleAddPartner} className="space-y-3.5">
                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    Organization Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="e.g. IOM / UNHCR / Save the Children"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    Partner Type *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                  >
                    {PARTNER_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Focal person name"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                      Phone
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+880..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-extrabold text-slate-500 uppercase mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="focal@org.org"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isCreating}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-sm shadow-md transition disabled:opacity-50 cursor-pointer"
                >
                  {isCreating ? 'Saving...' : 'Save Partner'}
                </button>
              </form>
            </div>

            {/* RIGHT: Partner Registry */}
            <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-black text-slate-900 uppercase">
                    Partners ({filteredPartners.length})
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-extrabold">
                    {stats.donors} Donor
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold">
                    {stats.implementing} Partner/NGO
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">All Types</option>
                    {PARTNER_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>

                  <div className="relative flex-1 sm:w-52">
                    <Search
                      size={14}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search partner, contact..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {isLoading ? (
                  <div className="p-12 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 size={18} className="animate-spin text-emerald-600" />
                    <span>Loading partners...</span>
                  </div>
                ) : filteredPartners.length === 0 ? (
                  <div className="p-12 text-center text-sm font-bold text-slate-400">
                    No partners registered yet.
                  </div>
                ) : (
                  filteredPartners.map((p) => (
                    <div
                      key={p.id}
                      className="p-4 hover:bg-emerald-50/25 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center justify-center shrink-0">
                          <Building2 size={18} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-black text-slate-900 text-sm truncate">{p.name}</p>
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${getTypeBadge(
                                p.type
                              )}`}
                            >
                              {p.type}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <User size={12} className="text-slate-400" />
                              {p.contact_person || 'No contact person'}
                            </span>
                            {p.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone size={12} className="text-slate-400" />
                                {p.phone}
                              </span>
                            )}
                            {p.email && (
                              <span className="inline-flex items-center gap-1">
                                <Mail size={12} className="text-slate-400" />
                                {p.email}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-xs font-extrabold transition cursor-pointer"
                        >
                          <Edit3 size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPartnerToDelete(p);
                            setDeleteMasterPwd('');
                            setDeleteConfirmed(false);
                            setDeleteErr('');
                          }}
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                          title="Delete Partner"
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

      {/* INTERACTIVE EDIT PARTNER MODAL (COMMON MASTER PASSWORD) */}
      {partnerToEdit && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setPartnerToEdit(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-slate-900 via-emerald-950 to-teal-950 text-white flex items-center justify-between shrink-0">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  Master Password Protected Edit
                </p>
                <h3 className="text-base font-black mt-0.5">Edit Partner Details</h3>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setPartnerToEdit(null)}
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
                  Organization Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-emerald-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Partner Type *
                </label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-emerald-500 text-sm font-bold text-slate-900 outline-none"
                >
                  {!PARTNER_TYPES.includes(editType as any) && (
                    <option value={editType}>{editType}</option>
                  )}
                  {PARTNER_TYPES.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={editContact}
                  onChange={(e) => setEditContact(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-emerald-500 text-xs font-bold text-slate-900 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-emerald-500 text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-emerald-500 text-xs font-bold text-slate-900 outline-none"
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
                  placeholder="Enter Common Master Password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 focus:border-emerald-600 text-sm font-black text-slate-900 outline-none"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setPartnerToEdit(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit || !editMasterPwd.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-md disabled:opacity-45 cursor-pointer"
                >
                  {isSavingEdit ? 'Verifying...' : 'Verify & Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD DELETE MODAL */}
      {partnerToDelete && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setPartnerToDelete(null)}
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
                <h3 className="text-base font-black mt-0.5">Delete Partner Permanently</h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPartnerToDelete(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950">
                Permanently delete <strong>{partnerToDelete.name}</strong> ({partnerToDelete.type})?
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
                  I confirm I want to delete this partner record permanently.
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
                  onClick={() => setPartnerToDelete(null)}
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