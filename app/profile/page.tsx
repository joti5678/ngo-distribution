'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  User,
  Warehouse,
  XCircle,
} from 'lucide-react';

interface ProfileData {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  designation: string;
  status: string;
  created_at: string | null;
  role_name: string;
  role_description: string;
  is_super_admin: boolean;
}

interface FacilityItem {
  id: string;
  name: string;
  code: string | null;
  location_name: string | null;
}

interface AccessSummary {
  has_full_access: boolean;
  total_system_dps: number;
  total_system_whs: number;
  assigned_dps: FacilityItem[];
  assigned_warehouses: FacilityItem[];
  active_session_count: number;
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

function getPasswordStrength(pwd: string): {
  label: string;
  pct: number;
  colorCls: string;
} {
  if (!pwd) return { label: '', pct: 0, colorCls: 'bg-slate-200' };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (score <= 2) return { label: 'Weak', pct: 33, colorCls: 'bg-rose-500' };
  if (score <= 3) return { label: 'Medium', pct: 66, colorCls: 'bg-amber-500' };
  return { label: 'Strong', pct: 100, colorCls: 'bg-emerald-500' };
}

export default function MyProfilePage() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [access, setAccess] = useState<AccessSummary | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwds, setShowPwds] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);

  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/profile', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load profile.');

      setProfile(data.profile);
      setAccess(data.access);
      setFullName(data.profile?.full_name || '');
      setPhone(data.profile?.phone || '');
      setDesignation(data.profile?.designation || '');
    } catch (err: any) {
      showToast('err', err?.message || 'Unable to load your profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showToast('err', 'Full Name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'update_profile',
          payload: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            designation: designation.trim(),
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update profile.');

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              full_name: fullName.trim(),
              phone: phone.trim(),
              designation: designation.trim(),
            }
          : prev
      );

      try {
        const raw = localStorage.getItem('user_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          localStorage.setItem(
            'user_session',
            JSON.stringify({
              ...parsed,
              full_name: fullName.trim(),
              phone: phone.trim(),
              designation: designation.trim(),
            })
          );
        }
      } catch {
        // ignore storage errors
      }

      showToast('ok', data.message || 'Profile updated successfully!');
    } catch (err: any) {
      showToast('err', err?.message || 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 8) {
      showToast('err', 'New password must be at least 8 characters long.');
      return;
    }
    if (newPwd !== confirmPwd) {
      showToast('err', 'New password and confirmation do not match.');
      return;
    }

    setSavingPwd(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'change_password',
          payload: {
            current_password: currentPwd,
            new_password: newPwd,
            confirm_password: confirmPwd,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password update failed.');

      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      showToast('ok', data.message || 'Password updated securely!');
    } catch (err: any) {
      showToast('err', err?.message || 'Unable to change password.');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRevokeAllDevices = async () => {
    setRevokingAll(true);
    try {
      await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ action: 'logout_all_sessions' }),
      });
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'user_logout_all_devices' }),
      });
    } catch {
      // ignore network error
    } finally {
      try {
        localStorage.removeItem('user_session');
        localStorage.removeItem('dp_last_activity_ts');
      } catch {
        // ignore
      }
      document.cookie = 'user_session=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      window.location.replace('/login');
    }
  };

  const pwdStrength = useMemo(() => getPasswordStrength(newPwd), [newPwd]);
  const initial = (profile?.full_name || profile?.email || 'U').charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {toast && (
        <div className="fixed top-4 sm:top-6 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md animate-in slide-in-from-top-3">
          <div
            className={`px-4 py-3.5 rounded-2xl text-white shadow-2xl border border-white/20 flex items-center justify-between gap-3 ${
              toast.type === 'ok'
                ? 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
                : 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {toast.type === 'ok' ? (
                <CheckCircle2 size={19} className="shrink-0" />
              ) : (
                <XCircle size={19} className="shrink-0" />
              )}
              <span className="text-xs sm:text-sm font-extrabold leading-snug">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-white/80 hover:text-white font-black text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-cyan-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-4 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 text-white font-black text-base flex items-center justify-center shadow-lg shrink-0">
              {initial}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                  {profile?.full_name || 'My Profile'}
                </h1>
                {profile?.role_name && (
                  <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/35">
                    {profile.role_name}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                {profile?.email || 'Manage your personal profile, security & facility scope'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadProfile}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setLogoutAllOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-600 text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              <LogOut size={14} />
              <span>Sign Out All</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto p-3.5 sm:p-5 md:p-6">
        {loading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-14 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2.5 shadow-sm">
            <Loader2 size={20} className="animate-spin text-indigo-600" />
            <span>Loading your account details...</span>
          </div>
        ) : !profile ? (
          <div className="bg-white rounded-3xl border border-rose-200 p-12 text-center text-sm font-bold text-rose-700">
            Could not load profile record. Please refresh or sign in again.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Personal Info + Password Change */}
            <div className="xl:col-span-7 space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                      <User size={16} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        Account Details
                      </h2>
                      <p className="text-[11px] font-semibold text-slate-500">
                        Update your display name, designation, and phone number
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {profile.status}
                  </span>
                </div>

                <form onSubmit={handleSaveProfile} className="p-5 space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Email Address (Fixed)
                      </label>
                      <div className="relative">
                        <Mail
                          size={14}
                          className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="email"
                          value={profile.email}
                          disabled
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 font-mono font-bold cursor-not-allowed"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Member Since (GMT+6)
                      </label>
                      <div className="relative">
                        <Calendar
                          size={14}
                          className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={formatGmt6Date(profile.created_at)}
                          disabled
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 font-bold cursor-not-allowed"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-sm font-bold text-slate-900 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Designation
                      </label>
                      <div className="relative">
                        <Briefcase
                          size={14}
                          className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={designation}
                          onChange={(e) => setDesignation(e.target.value)}
                          placeholder="e.g. Warehouse Officer"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-xs font-bold text-slate-900 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Phone Number
                      </label>
                      <div className="relative">
                        <Phone
                          size={14}
                          className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="017xxxxxxxx"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-xs font-bold text-slate-900 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-black text-xs sm:text-sm shadow-md transition disabled:opacity-50 cursor-pointer"
                    >
                      {savingProfile ? (
                        <>
                          <Loader2 size={15} className="animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save size={15} />
                          <span>Save Profile Changes</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* Password Change Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
                      <KeyRound size={16} />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-black text-slate-900">
                        Update Account Password
                      </h2>
                      <p className="text-[11px] font-semibold text-slate-500">
                        Server-verified bcrypt encryption (minimum 8 characters)
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPwds((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-600 hover:text-indigo-700 cursor-pointer"
                  >
                    {showPwds ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span>{showPwds ? 'Hide' : 'Show'}</span>
                  </button>
                </div>

                <form onSubmit={handleChangePassword} className="p-5 space-y-4 text-xs">
                  <div>
                    <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                      Current Password *
                    </label>
                    <input
                      type={showPwds ? 'text' : 'password'}
                      required
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                      placeholder="Enter your current password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-sm font-bold text-slate-900 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        New Password (8+ chars) *
                      </label>
                      <input
                        type={showPwds ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder="Enter strong new password"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-sm font-bold text-slate-900 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Confirm New Password *
                      </label>
                      <input
                        type={showPwds ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPwd}
                        onChange={(e) => setConfirmPwd(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white text-sm font-bold text-slate-900 outline-none"
                      />
                    </div>
                  </div>

                  {newPwd && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] font-black">
                        <span className="text-slate-500 uppercase">Password Strength</span>
                        <span className="text-slate-800">{pwdStrength.label}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${pwdStrength.colorCls}`}
                          style={{ width: `${pwdStrength.pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-1 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingPwd || !currentPwd || newPwd.length < 8}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-black text-xs sm:text-sm shadow-md transition disabled:opacity-45 cursor-pointer"
                    >
                      {savingPwd ? (
                        <>
                          <Loader2 size={15} className="animate-spin" />
                          <span>Updating...</span>
                        </>
                      ) : (
                        <>
                          <Lock size={14} />
                          <span>Update Password</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* RIGHT COLUMN: Role Scope & Assigned Facilities */}
            <div className="xl:col-span-5 space-y-5">
              <div className="bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white rounded-2xl border border-indigo-800 p-5 shadow-md space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                      Assigned Role &amp; Scope
                    </span>
                    <h2 className="text-xl font-black mt-0.5">{profile.role_name}</h2>
                    {profile.role_description && (
                      <p className="text-xs text-slate-300 font-medium mt-1">
                        {profile.role_description}
                      </p>
                    )}
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-emerald-300 shrink-0">
                    <ShieldCheck size={20} />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                    <span className="block text-[9.5px] font-bold uppercase text-indigo-200">
                      DPs Scope
                    </span>
                    <span className="text-lg font-black text-white tabular-nums">
                      {access?.assigned_dps.length || 0}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                    <span className="block text-[9.5px] font-bold uppercase text-emerald-200">
                      WHs Scope
                    </span>
                    <span className="text-lg font-black text-emerald-300 tabular-nums">
                      {access?.assigned_warehouses.length || 0}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/10">
                    <span className="block text-[9.5px] font-bold uppercase text-cyan-200">
                      Sessions
                    </span>
                    <span className="text-lg font-black text-cyan-300 tabular-nums">
                      {access?.active_session_count || 1}
                    </span>
                  </div>
                </div>

                {access?.has_full_access && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs font-bold flex items-center gap-2">
                    <Sparkles size={15} className="shrink-0" />
                    <span>
                      Full System Access across all {access.total_system_dps} DPs and{' '}
                      {access.total_system_whs} Warehouses.
                    </span>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-indigo-50/70 border-b border-indigo-100 flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-1.5">
                    <Building2 size={14} className="text-indigo-600" />
                    Assigned Distribution Points ({access?.assigned_dps.length || 0})
                  </h3>
                </div>
                <div className="p-3 space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                  {!access?.assigned_dps.length ? (
                    <p className="text-xs font-semibold text-slate-400 text-center py-4">
                      No Distribution Points assigned yet.
                    </p>
                  ) : (
                    access.assigned_dps.map((dp) => (
                      <div
                        key={dp.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {dp.name}
                          </p>
                          {dp.location_name && (
                            <p className="text-[10.5px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                              <MapPin size={10} /> {dp.location_name}
                            </p>
                          )}
                        </div>
                        {dp.code && (
                          <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                            {dp.code}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase text-emerald-950 flex items-center gap-1.5">
                    <Warehouse size={14} className="text-emerald-600" />
                    Assigned Warehouses ({access?.assigned_warehouses.length || 0})
                  </h3>
                </div>
                <div className="p-3 space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                  {!access?.assigned_warehouses.length ? (
                    <p className="text-xs font-semibold text-slate-400 text-center py-4">
                      No Warehouses assigned yet.
                    </p>
                  ) : (
                    access.assigned_warehouses.map((wh) => (
                      <div
                        key={wh.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {wh.name}
                          </p>
                          {wh.location_name && (
                            <p className="text-[10.5px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                              <MapPin size={10} /> {wh.location_name}
                            </p>
                          )}
                        </div>
                        {wh.code && (
                          <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            {wh.code}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {logoutAllOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !revokingAll && setLogoutAllOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-rose-700 to-red-700 text-white">
              <p className="text-[10px] font-black uppercase tracking-widest opacity-80">
                Session Security
              </p>
              <h3 className="text-base font-black mt-0.5">Sign Out of All Devices?</h3>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="font-semibold text-slate-600 leading-relaxed">
                This will immediately revoke all active login sessions for your account across every
                browser and phone, including this device.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={revokingAll}
                  onClick={() => setLogoutAllOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={revokingAll}
                  onClick={handleRevokeAllDevices}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {revokingAll ? 'Signing Out...' : 'Yes, Sign Out All'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}