'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { saveAs } from 'file-saver';
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';

export interface SessionLogItem {
  id: string;
  user_id: string;
  ip_address: string;
  user_agent: string;
  device_type: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
  device_label: string;
  created_at: string;
  last_active_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
  is_active: boolean;
  status_label: string;
  is_current_session: boolean;
}

export interface AuditLogItem {
  id: string;
  event_type: string;
  severity: 'INFO' | 'WARN' | 'CRITICAL' | string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  target_user_id: string | null;
  target_email: string | null;
  ip_address: string | null;
  user_agent: string | null;
  device_label: string | null;
  summary: string;
  metadata?: Record<string, any> | null;
  created_at: string;
}

export interface UserLogsCacheEntry {
  loading: boolean;
  error?: string;
  active_sessions: SessionLogItem[];
  sessions: SessionLogItem[];
  audit_logs: AuditLogItem[];
}

const LOGS_PER_PAGE = 10;
const GLOBAL_LOGS_PER_PAGE = 15;
const INITIAL_VISIBLE_PAGES = 5;

export function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatGmt6LogStamp(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  const sec = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${sec} GMT+6`;
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return '-';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatGmt6DateTime(iso);
}

function getTodayGmt6FileTag(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function renderDeviceIcon(deviceType: SessionLogItem['device_type'], size = 16) {
  if (deviceType === 'mobile') return <Smartphone size={size} />;
  if (deviceType === 'tablet') return <Tablet size={size} />;
  return <Monitor size={size} />;
}

function getSeverityBadge(severity?: string | null) {
  const sev = String(severity || 'INFO').toUpperCase();
  if (sev === 'CRITICAL') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-rose-100 text-rose-800 border border-rose-300">
        CRITICAL
      </span>
    );
  }
  if (sev === 'WARN') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300">
        WARN
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-sky-100 text-sky-800 border border-sky-200">
      INFO
    </span>
  );
}

function getSessionStatusBadge(sess: SessionLogItem) {
  if (sess.is_active) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Active
      </span>
    );
  }
  const lbl = sess.status_label.toLowerCase();
  if (lbl.includes('force') || lbl.includes('revoked')) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-rose-100 text-rose-800 border border-rose-200">
        {sess.status_label}
      </span>
    );
  }
  if (lbl.includes('timeout') || lbl.includes('expired')) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-200">
        {sess.status_label}
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase bg-slate-200 text-slate-700 border border-slate-300">
      {sess.status_label}
    </span>
  );
}

function CompactPagination({
  totalItems,
  perPage,
  currentPage,
  visibleLimit,
  onGoToPage,
  onLoadMore,
}: {
  totalItems: number;
  perPage: number;
  currentPage: number;
  visibleLimit: number;
  onGoToPage: (p: number) => void;
  onLoadMore: () => void;
}) {
  if (totalItems <= perPage) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * perPage;
  const shownCount = Math.min(totalPages, visibleLimit);
  const remaining = Math.max(0, totalPages - shownCount);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 text-[11px]">
      <span className="font-bold text-slate-600">
        Showing <strong>{startIdx + 1}</strong>–
        <strong>{Math.min(startIdx + perPage, totalItems)}</strong> of{' '}
        <strong>{totalItems.toLocaleString()}</strong> (Page {safePage}/{totalPages})
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onGoToPage(safePage - 1)}
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-indigo-50 text-slate-700 font-extrabold disabled:opacity-35 cursor-pointer"
        >
          <ChevronLeft size={12} />
          <span>Prev</span>
        </button>

        {Array.from({ length: shownCount }, (_, i) => i + 1).map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => onGoToPage(num)}
            className={`min-w-[26px] h-6 px-1.5 rounded-lg font-black text-[10.5px] border transition cursor-pointer ${
              safePage === num
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50'
            }`}
          >
            {num}
          </button>
        ))}

        {remaining > 0 && (
          <button
            type="button"
            onClick={onLoadMore}
            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-black text-[10.5px] cursor-pointer"
          >
            <Plus size={10} />
            <span>+{Math.min(5, remaining)}</span>
          </button>
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onGoToPage(safePage + 1)}
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-indigo-50 text-slate-700 font-extrabold disabled:opacity-35 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight size={12} />
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// 1. PER-USER FOLDING PANEL: ACTIVE DEVICES + PAGINATED LOGIN & AUDIT LOGS
// =========================================================================
export function UserSessionsLogsPanel({
  userName,
  userEmail,
  isSelf,
  entry,
  onReload,
  onForceLogoutDevice,
  onForceLogoutAll,
  onNotice,
}: {
  userName: string;
  userEmail: string;
  isSelf: boolean;
  entry?: UserLogsCacheEntry;
  onReload: () => void;
  onForceLogoutDevice: (session: SessionLogItem) => void;
  onForceLogoutAll: () => void;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [innerTab, setInnerTab] = useState<'sessions' | 'audit'>('sessions');
  const [sessFilter, setSessFilter] = useState<'ALL' | 'ACTIVE' | 'REVOKED' | 'LOGGED_OUT'>('ALL');
  const [auditSeverity, setAuditSeverity] = useState<'ALL' | 'INFO' | 'WARN' | 'CRITICAL'>('ALL');
  const [searchText, setSearchText] = useState('');

  const [sessPage, setSessPage] = useState(1);
  const [sessVisLimit, setSessVisLimit] = useState(INITIAL_VISIBLE_PAGES);
  const [auditPage, setAuditPage] = useState(1);
  const [auditVisLimit, setAuditVisLimit] = useState(INITIAL_VISIBLE_PAGES);

  const sessions = useMemo(() => entry?.sessions || [], [entry?.sessions]);
  const activeSessions = useMemo(() => entry?.active_sessions || [], [entry?.active_sessions]);
  const auditLogs = useMemo(() => entry?.audit_logs || [], [entry?.audit_logs]);

  const filteredSessions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return sessions.filter((s) => {
      if (sessFilter === 'ACTIVE' && !s.is_active) return false;
      if (
        sessFilter === 'REVOKED' &&
        (s.is_active || !s.status_label.toLowerCase().includes('revoked'))
      ) {
        return false;
      }
      if (
        sessFilter === 'LOGGED_OUT' &&
        (s.is_active || s.status_label.toLowerCase().includes('revoked'))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.device_label.toLowerCase().includes(q) ||
        s.ip_address.toLowerCase().includes(q) ||
        s.status_label.toLowerCase().includes(q) ||
        s.user_agent.toLowerCase().includes(q)
      );
    });
  }, [sessions, sessFilter, searchText]);

  const filteredAuditLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (auditSeverity !== 'ALL' && String(l.severity || '').toUpperCase() !== auditSeverity) {
        return false;
      }
      if (!q) return true;
      return (
        String(l.event_type || '').toLowerCase().includes(q) ||
        String(l.summary || '').toLowerCase().includes(q) ||
        String(l.ip_address || '').toLowerCase().includes(q) ||
        String(l.device_label || '').toLowerCase().includes(q) ||
        String(l.actor_email || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSeverity, searchText]);

  const handleDownloadUserLogFile = () => {
    const lines: string[] = [
      '================================================================================',
      `FORENSIC USER ACTIVITY & SESSION LOG`,
      `User       : ${userName} <${userEmail}>`,
      `Exported   : ${formatGmt6LogStamp(new Date().toISOString())}`,
      `Active Dev : ${activeSessions.length} | Total Sessions: ${sessions.length} | Audit Events: ${auditLogs.length}`,
      '================================================================================',
      '',
      '--- [1] SECURITY AUDIT EVENTS ---',
    ];

    if (auditLogs.length === 0) {
      lines.push('(No security audit events recorded yet)');
    } else {
      auditLogs.forEach((l) => {
        lines.push(
          `[${formatGmt6LogStamp(l.created_at)}] [${String(l.severity || 'INFO').toUpperCase()}] [${
            l.event_type
          }] actor=${l.actor_email || '-'} ip=${l.ip_address || 'unknown'} device="${
            l.device_label || 'Unknown'
          }" msg="${l.summary}"`
        );
      });
    }

    lines.push('', '--- [2] DEVICE LOGIN & SESSION HISTORY ---');
    if (sessions.length === 0) {
      lines.push('(No login sessions recorded yet)');
    } else {
      sessions.forEach((s) => {
        lines.push(
          `[${formatGmt6LogStamp(s.created_at)}] [${s.status_label.toUpperCase()}] session_id=${
            s.id
          } ip=${s.ip_address} device="${s.device_label}" last_active="${formatGmt6LogStamp(
            s.last_active_at
          )}"${s.revoked_at ? ` ended="${formatGmt6LogStamp(s.revoked_at)}" reason="${s.revoke_reason || '-'}"` : ''}`
        );
      });
    }

    const safeTag = userEmail.replace(/[^a-z0-9@._-]/gi, '_');
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    saveAs(blob, `User_Log_${safeTag}_${getTodayGmt6FileTag()}.log`);
    onNotice('ok', `Forensic .log file downloaded for ${userName}!`);
  };

  if (!entry || entry.loading) {
    return (
      <div className="p-6 bg-slate-900/5 border-t border-indigo-200 flex items-center justify-center gap-2 text-indigo-700 text-xs font-extrabold">
        <Loader2 size={16} className="animate-spin" />
        <span>Loading logged-in devices, session history &amp; security audit logs...</span>
      </div>
    );
  }

  if (entry.error) {
    return (
      <div className="p-4 bg-rose-50 border-t border-rose-200 flex items-center justify-between gap-2 text-xs font-bold text-rose-800">
        <span>⚠️ {entry.error}</span>
        <button
          type="button"
          onClick={onReload}
          className="px-3 py-1 rounded-lg bg-rose-600 text-white font-black cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const sessTotalPages = Math.max(1, Math.ceil(filteredSessions.length / LOGS_PER_PAGE));
  const safeSessPage = Math.min(sessPage, sessTotalPages);
  const sessStart = (safeSessPage - 1) * LOGS_PER_PAGE;
  const pageSessions = filteredSessions.slice(sessStart, sessStart + LOGS_PER_PAGE);

  const auditTotalPages = Math.max(1, Math.ceil(filteredAuditLogs.length / LOGS_PER_PAGE));
  const safeAuditPage = Math.min(auditPage, auditTotalPages);
  const auditStart = (safeAuditPage - 1) * LOGS_PER_PAGE;
  const pageAuditLogs = filteredAuditLogs.slice(auditStart, auditStart + LOGS_PER_PAGE);

  return (
    <div className="p-3.5 sm:p-4 bg-gradient-to-br from-slate-100 via-indigo-50/45 to-cyan-50/35 border-t-2 border-indigo-200 space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
            <Activity size={14} className="text-indigo-600" />
            <span>Devices &amp; Security Log — {userName}</span>
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10.5px] font-black">
            {activeSessions.length} Active Device{activeSessions.length === 1 ? '' : 's'}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200 text-[10.5px] font-extrabold">
            {sessions.length} Total Login{sessions.length === 1 ? '' : 's'}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-800 text-[10.5px] font-extrabold">
            {auditLogs.length} Audit Event{auditLogs.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadUserLogFile}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-black text-white text-[11px] font-black shadow-2xs cursor-pointer"
            title="Download readable .log text archive for investigation"
          >
            <Download size={12} />
            <span>Export .log</span>
          </button>

          {!isSelf && activeSessions.length > 0 && (
            <button
              type="button"
              onClick={onForceLogoutAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black shadow-2xs cursor-pointer"
            >
              <LogOut size={12} />
              <span>Force Logout All ({activeSessions.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onReload}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold cursor-pointer"
          >
            <RefreshCw size={11} />
            <span>Reload</span>
          </button>
        </div>
      </div>

      {/* SECTION A: CURRENTLY LOGGED-IN ACTIVE DEVICES CARDS */}
      <div className="space-y-2">
        <h4 className="text-[10.5px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
          <Monitor size={12} className="text-emerald-600" />
          <span>Active Logged-In Devices ({activeSessions.length})</span>
        </h4>

        {activeSessions.length === 0 ? (
          <div className="px-4 py-3 rounded-xl bg-white/80 border border-dashed border-slate-300 text-xs font-bold text-slate-500">
            No active devices currently logged in for this user.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {activeSessions.map((sess) => (
              <div
                key={sess.id}
                className="p-3 rounded-2xl bg-white border-2 border-emerald-200 shadow-2xs flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      {renderDeviceIcon(sess.device_type, 17)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-black text-slate-900 text-xs leading-tight truncate">
                          {sess.device_label}
                        </p>
                        {sess.is_current_session && (
                          <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase">
                            This Device
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] font-mono font-bold text-slate-500 flex items-center gap-1 mt-0.5">
                        <Globe size={10} className="text-indigo-500 shrink-0" />
                        <span className="truncate">{sess.ip_address}</span>
                      </p>
                    </div>
                  </div>

                  {!sess.is_current_session && (
                    <button
                      type="button"
                      onClick={() => onForceLogoutDevice(sess)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10.5px] font-black transition shrink-0 cursor-pointer"
                      title="Force Logout This Specific Device"
                    >
                      <LogOut size={11} />
                      <span>Logout</span>
                    </button>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={10} className="text-slate-400" />
                    In: {formatGmt6DateTime(sess.created_at)}
                  </span>
                  <span className="text-emerald-700 font-extrabold">
                    Active {formatRelativeTime(sess.last_active_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION B: PAGINATED LOGIN HISTORY & SECURITY AUDIT TABS */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setInnerTab('sessions');
                setSessPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer ${
                innerTab === 'sessions'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-indigo-50'
              }`}
            >
              Login History ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setInnerTab('audit');
                setAuditPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition inline-flex items-center gap-1 cursor-pointer ${
                innerTab === 'audit'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-indigo-50'
              }`}
            >
              <Terminal size={12} />
              <span>Security Audit Trail ({auditLogs.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {innerTab === 'sessions' ? (
              <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[10px]">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'ACTIVE', label: 'Active' },
                    { id: 'LOGGED_OUT', label: 'Ended' },
                    { id: 'REVOKED', label: 'Revoked' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setSessFilter(f.id);
                      setSessPage(1);
                    }}
                    className={`px-2 py-1 rounded-md font-black cursor-pointer ${
                      sessFilter === f.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[10px]">
                {(['ALL', 'INFO', 'WARN', 'CRITICAL'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => {
                      setAuditSeverity(sev);
                      setAuditPage(1);
                    }}
                    className={`px-2 py-1 rounded-md font-black cursor-pointer ${
                      auditSeverity === sev
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            )}

            <div className="relative flex-1 sm:w-52">
              <Search
                size={12}
                className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setSessPage(1);
                  setAuditPage(1);
                }}
                placeholder="Filter IP, device, event..."
                className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* TABLE BODY */}
        <div className="p-3">
          {innerTab === 'sessions' ? (
            pageSessions.length === 0 ? (
              <div className="p-6 text-center text-xs font-bold text-slate-400">
                No login sessions found for this filter.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px] min-w-[680px]">
                    <thead className="bg-slate-800 text-white text-[9.5px] uppercase tracking-wider">
                      <tr>
                        <th className="py-2 px-2.5 text-center w-10">#</th>
                        <th className="py-2 px-2.5">Device &amp; Browser</th>
                        <th className="py-2 px-2.5">IP Address</th>
                        <th className="py-2 px-2.5">Login Time (GMT+6)</th>
                        <th className="py-2 px-2.5">Last Active</th>
                        <th className="py-2 px-2.5 text-center">Status</th>
                        <th className="py-2 px-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pageSessions.map((s, idx) => (
                        <tr
                          key={s.id}
                          className={
                            s.is_active
                              ? 'bg-emerald-50/35 hover:bg-emerald-50/60'
                              : idx % 2 === 0
                              ? 'bg-white hover:bg-slate-50'
                              : 'bg-slate-50/50 hover:bg-slate-100/60'
                          }
                        >
                          <td className="py-2 px-2.5 text-center font-bold text-slate-400">
                            {sessStart + idx + 1}
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-500 shrink-0">
                                {renderDeviceIcon(s.device_type, 13)}
                              </span>
                              <div className="min-w-0">
                                <p className="font-extrabold text-slate-900 leading-tight">
                                  {s.device_label}
                                </p>
                                <p
                                  className="text-[9.5px] text-slate-400 truncate max-w-[210px]"
                                  title={s.user_agent}
                                >
                                  {s.user_agent}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-2.5 font-mono font-bold text-slate-700 whitespace-nowrap">
                            {s.ip_address}
                          </td>
                          <td className="py-2 px-2.5 font-semibold text-slate-700 whitespace-nowrap">
                            {formatGmt6DateTime(s.created_at)}
                          </td>
                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <span className="font-bold text-slate-800 block leading-tight">
                              {formatRelativeTime(s.last_active_at)}
                            </span>
                            <span className="text-[9.5px] text-slate-400">
                              {formatGmt6DateTime(s.last_active_at)}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                            {getSessionStatusBadge(s)}
                          </td>
                          <td className="py-2 px-2.5 text-right whitespace-nowrap">
                            {s.is_active && !s.is_current_session ? (
                              <button
                                type="button"
                                onClick={() => onForceLogoutDevice(s)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10px] font-black transition cursor-pointer"
                              >
                                <LogOut size={10} />
                                <span>Force Out</span>
                              </button>
                            ) : s.is_current_session ? (
                              <span className="text-[10px] font-black text-indigo-600">Current</span>
                            ) : (
                              <span className="text-[10px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <CompactPagination
                  totalItems={filteredSessions.length}
                  perPage={LOGS_PER_PAGE}
                  currentPage={safeSessPage}
                  visibleLimit={sessVisLimit}
                  onGoToPage={(p) => {
                    setSessPage(p);
                    if (p > sessVisLimit) setSessVisLimit(Math.ceil(p / 5) * 5);
                  }}
                  onLoadMore={() => setSessVisLimit((v) => Math.min(sessTotalPages, v + 5))}
                />
              </>
            )
          ) : pageAuditLogs.length === 0 ? (
            <div className="p-6 text-center text-xs font-bold text-slate-400">
              No security audit events recorded for this user yet.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px] min-w-[680px]">
                  <thead className="bg-slate-800 text-white text-[9.5px] uppercase tracking-wider">
                    <tr>
                      <th className="py-2 px-2.5 text-center w-10">#</th>
                      <th className="py-2 px-2.5">Timestamp (GMT+6)</th>
                      <th className="py-2 px-2.5 text-center">Level</th>
                      <th className="py-2 px-2.5">Event</th>
                      <th className="py-2 px-2.5">IP &amp; Device</th>
                      <th className="py-2 px-2.5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageAuditLogs.map((l, idx) => (
                      <tr
                        key={l.id}
                        className={
                          String(l.severity).toUpperCase() === 'CRITICAL'
                            ? 'bg-rose-50/45'
                            : String(l.severity).toUpperCase() === 'WARN'
                            ? 'bg-amber-50/35'
                            : idx % 2 === 0
                            ? 'bg-white'
                            : 'bg-slate-50/50'
                        }
                      >
                        <td className="py-2 px-2.5 text-center font-bold text-slate-400">
                          {auditStart + idx + 1}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-700 whitespace-nowrap">
                          {formatGmt6DateTime(l.created_at)}
                        </td>
                        <td className="py-2 px-2.5 text-center whitespace-nowrap">
                          {getSeverityBadge(l.severity)}
                        </td>
                        <td className="py-2 px-2.5 font-mono font-black text-indigo-800 whitespace-nowrap">
                          {l.event_type}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="font-mono font-bold text-slate-700 block leading-tight">
                            {l.ip_address || 'unknown'}
                          </span>
                          <span className="text-[9.5px] text-slate-400">
                            {l.device_label || 'Unknown'}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-700">
                          {l.summary}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <CompactPagination
                totalItems={filteredAuditLogs.length}
                perPage={LOGS_PER_PAGE}
                currentPage={safeAuditPage}
                visibleLimit={auditVisLimit}
                onGoToPage={(p) => {
                  setAuditPage(p);
                  if (p > auditVisLimit) setAuditVisLimit(Math.ceil(p / 5) * 5);
                }}
                onLoadMore={() => setAuditVisLimit((v) => Math.min(auditTotalPages, v + 5))}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. GLOBAL SECURITY AUDIT LOG VIEWER + .LOG EXPORT + DB PRUNE MODAL
// =========================================================================
export function GlobalAuditLogModal({
  open,
  onClose,
  onNotice,
}: {
  open: boolean;
  onClose: () => void;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'CRITICAL'>('ALL');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [visLimit, setVisLimit] = useState(INITIAL_VISIBLE_PAGES);

  // Archive & Prune Controls
  const [showPruneBox, setShowPruneBox] = useState(false);
  const [pruneDays, setPruneDays] = useState<number>(60);
  const [pruneMasterPwd, setPruneMasterPwd] = useState('');
  const [pruneErr, setPruneErr] = useState('');
  const [pruning, setPruning] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users?mode=global_audit_logs', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load security audit logs.');
      setTableMissing(Boolean(data.table_missing));
      setLogs(data.logs || []);
      setPage(1);
    } catch (err: any) {
      onNotice('err', err?.message || 'Unable to load security logs.');
    } finally {
      setLoading(false);
    }
  }, [onNotice]);

  useEffect(() => {
    if (open) {
      fetchLogs();
      setShowPruneBox(false);
      setPruneMasterPwd('');
      setPruneErr('');
    }
  }, [open, fetchLogs]);

  const eventOptions = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => l.event_type && set.add(l.event_type));
    return Array.from(set).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (severityFilter !== 'ALL' && String(l.severity).toUpperCase() !== severityFilter) {
        return false;
      }
      if (eventFilter !== 'ALL' && l.event_type !== eventFilter) return false;
      if (!q) return true;
      return (
        String(l.event_type || '').toLowerCase().includes(q) ||
        String(l.summary || '').toLowerCase().includes(q) ||
        String(l.actor_email || '').toLowerCase().includes(q) ||
        String(l.target_email || '').toLowerCase().includes(q) ||
        String(l.ip_address || '').toLowerCase().includes(q) ||
        String(l.device_label || '').toLowerCase().includes(q)
      );
    });
  }, [logs, severityFilter, eventFilter, search]);

  const handleDownloadGlobalLog = (sourceList: AuditLogItem[], tag = 'Security_Audit') => {
    const lines = [
      '================================================================================',
      `SYSTEM SECURITY & FORENSIC AUDIT LOG ARCHIVE`,
      `Exported : ${formatGmt6LogStamp(new Date().toISOString())}`,
      `Records  : ${sourceList.length}`,
      '================================================================================',
      '',
      ...sourceList.map(
        (l) =>
          `[${formatGmt6LogStamp(l.created_at)}] [${String(l.severity || 'INFO').toUpperCase()}] [${
            l.event_type
          }] actor=${l.actor_email || '-'}${
            l.target_email && l.target_email !== l.actor_email ? ` target=${l.target_email}` : ''
          } ip=${l.ip_address || 'unknown'} device="${l.device_label || 'Unknown'}" msg="${
            l.summary
          }"`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    saveAs(blob, `${tag}_${getTodayGmt6FileTag()}.log`);
    onNotice('ok', `Exported ${sourceList.length} forensic record(s) to .log text file!`);
  };

  const handlePruneOldLogs = async (e: React.FormEvent) => {
    e.preventDefault();
    setPruneErr('');
    if (!pruneMasterPwd.trim()) {
      setPruneErr('Common Master Password is required.');
      return;
    }

    // Auto-download full backup .log before pruning DB
    if (logs.length > 0) {
      handleDownloadGlobalLog(logs, `Backup_Before_Prune_${pruneDays}d`);
    }

    setPruning(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'prune_audit_logs',
          masterPassword: pruneMasterPwd,
          payload: { older_than_days: pruneDays },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Prune failed.');

      onNotice('ok', data.message || 'Old logs pruned & DB kept light!');
      setShowPruneBox(false);
      setPruneMasterPwd('');
      await fetchLogs();
    } catch (err: any) {
      setPruneErr(err?.message || 'Failed to prune old logs.');
    } finally {
      setPruning(false);
    }
  };

  if (!open) return null;

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / GLOBAL_LOGS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * GLOBAL_LOGS_PER_PAGE;
  const pageRows = filteredLogs.slice(startIdx, startIdx + GLOBAL_LOGS_PER_PAGE);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-6xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0">
              <Terminal size={20} />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black truncate">
                Forensic Security &amp; Activity Logs (.log Archive)
              </h3>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                Works on Vercel, Localhost &amp; VPS — Download .log text files &amp; prune old DB
                rows to stay fast
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'INFO', 'WARN', 'CRITICAL'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => {
                    setSeverityFilter(sev);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                    severityFilter === sev
                      ? sev === 'CRITICAL'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : sev === 'WARN'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-indigo-50'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={filteredLogs.length === 0}
                onClick={() => handleDownloadGlobalLog(filteredLogs)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs disabled:opacity-40 cursor-pointer"
              >
                <Download size={14} />
                <span>Download .log ({filteredLogs.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPruneBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Archive &amp; Prune DB</span>
              </button>

              <button
                type="button"
                onClick={fetchLogs}
                disabled={loading}
                className="p-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                title="Refresh Logs"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-8 relative">
              <Search
                size={14}
                className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search email, IP address, device, event, message..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
              />
            </div>
            <select
              value={eventFilter}
              onChange={(e) => {
                setEventFilter(e.target.value);
                setPage(1);
              }}
              className="sm:col-span-4 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="ALL">All Event Types ({eventOptions.length})</option>
              {eventOptions.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </div>

          {/* Archive & Prune Box */}
          {showPruneBox && (
            <form
              onSubmit={handlePruneOldLogs}
              className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 flex flex-col lg:flex-row lg:items-end gap-3 text-xs"
            >
              <div className="flex-1 space-y-1">
                <p className="font-black text-amber-950 flex items-center gap-1.5">
                  <ShieldAlert size={14} className="text-amber-600" />
                  Keep Database Light (Auto-Downloads .log Backup First)
                </p>
                <p className="text-[11px] font-semibold text-amber-900">
                  Removes audit events &amp; ended sessions older than selected days. Active
                  sessions are never deleted.
                </p>
                {pruneErr && <p className="text-rose-700 font-black">⚠️ {pruneErr}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={pruneDays}
                  onChange={(e) => setPruneDays(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl bg-white border border-amber-300 font-black text-xs cursor-pointer"
                >
                  <option value={30}>Older than 30 days</option>
                  <option value={60}>Older than 60 days</option>
                  <option value={90}>Older than 90 days</option>
                  <option value={180}>Older than 180 days</option>
                </select>

                <div className="relative">
                  <KeyRound
                    size={13}
                    className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                  />
                  <input
                    type="password"
                    required
                    value={pruneMasterPwd}
                    onChange={(e) => {
                      setPruneMasterPwd(e.target.value);
                      setPruneErr('');
                    }}
                    placeholder="Master Password"
                    className="pl-8 pr-3 py-2 rounded-xl bg-white border border-amber-300 font-black text-xs outline-none focus:border-amber-600 w-44"
                  />
                </div>

                <button
                  type="submit"
                  disabled={pruning || !pruneMasterPwd.trim()}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow-sm disabled:opacity-45 cursor-pointer"
                >
                  {pruning ? 'Pruning...' : 'Backup & Prune'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Logs List */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          {loading ? (
            <div className="py-14 text-center flex flex-col items-center gap-2 text-indigo-700 text-xs font-extrabold">
              <Loader2 size={22} className="animate-spin" />
              <span>Loading forensic security audit trail...</span>
            </div>
          ) : tableMissing ? (
            <div className="p-8 text-center rounded-2xl bg-amber-50 border-2 border-dashed border-amber-300 space-y-2">
              <AlertTriangle size={28} className="mx-auto text-amber-600" />
              <p className="text-sm font-black text-amber-950">
                Table <code>security_audit_logs</code> not found yet
              </p>
              <p className="text-xs font-semibold text-amber-900 max-w-md mx-auto">
                Run the SQL setup script in Supabase SQL Editor once to enable full forensic event
                logging.
              </p>
            </div>
          ) : pageRows.length === 0 ? (
            <div className="py-12 text-center text-xs font-bold text-slate-400">
              <ShieldCheck size={28} className="mx-auto mb-2 text-emerald-500 opacity-70" />
              No security audit events match your current filters.
            </div>
          ) : (
            <>
              <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px] min-w-[820px]">
                  <thead className="bg-slate-900 text-white text-[9.5px] uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-2.5 text-center w-10">#</th>
                      <th className="py-2.5 px-2.5">Timestamp (GMT+6)</th>
                      <th className="py-2.5 px-2.5 text-center">Level</th>
                      <th className="py-2.5 px-2.5">Event</th>
                      <th className="py-2.5 px-2.5">Actor / Target</th>
                      <th className="py-2.5 px-2.5">IP &amp; Device</th>
                      <th className="py-2.5 px-2.5">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageRows.map((l, idx) => (
                      <tr
                        key={l.id}
                        className={
                          String(l.severity).toUpperCase() === 'CRITICAL'
                            ? 'bg-rose-50/50'
                            : String(l.severity).toUpperCase() === 'WARN'
                            ? 'bg-amber-50/40'
                            : idx % 2 === 0
                            ? 'bg-white'
                            : 'bg-slate-50/50'
                        }
                      >
                        <td className="py-2 px-2.5 text-center font-bold text-slate-400">
                          {startIdx + idx + 1}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-700 whitespace-nowrap">
                          {formatGmt6DateTime(l.created_at)}
                        </td>
                        <td className="py-2 px-2.5 text-center whitespace-nowrap">
                          {getSeverityBadge(l.severity)}
                        </td>
                        <td className="py-2 px-2.5 font-mono font-black text-indigo-800 whitespace-nowrap">
                          {l.event_type}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="font-bold text-slate-900 block leading-tight">
                            {l.actor_email || 'System'}
                          </span>
                          {l.target_email && l.target_email !== l.actor_email && (
                            <span className="text-[9.5px] text-slate-500">
                              → {l.target_email}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="font-mono font-bold text-slate-700 block leading-tight">
                            {l.ip_address || 'unknown'}
                          </span>
                          <span className="text-[9.5px] text-slate-400">
                            {l.device_label || 'Unknown'}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-700">{l.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <CompactPagination
                totalItems={filteredLogs.length}
                perPage={GLOBAL_LOGS_PER_PAGE}
                currentPage={safePage}
                visibleLimit={visLimit}
                onGoToPage={(p) => {
                  setPage(p);
                  if (p > visLimit) setVisLimit(Math.ceil(p / 5) * 5);
                }}
                onLoadMore={() => setVisLimit((v) => Math.min(totalPages, v + 5))}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}