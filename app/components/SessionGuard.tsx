'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

const IDLE_LIMIT_MS = 45 * 60 * 1000; // ৪৫ মিনিট নিষ্ক্রিয় সময়সীমা
const WARNING_THRESHOLD_MS = 5 * 60 * 1000; // ৫ মিনিট বাকি থাকতে ওয়ার্নিং পপআপ
const KEEPALIVE_INTERVAL_MS = 5 * 60 * 1000; // অ্যাক্টিভ থাকলে প্রতি ৫ মিনিটে সার্ভার পিং
const SERVER_POLL_MS = 60 * 1000; // প্রতি ৬০ সেকেন্ডে Force Logout / সেশন স্ট্যাটাস চেক
const LAST_ACTIVITY_STORAGE_KEY = 'dp_last_activity_ts';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function SessionGuard() {
  const lastActivityRef = useRef<number>(0);
  const lastPingRef = useRef<number>(0);
  const lastStorageSyncRef = useRef<number>(0);
  const loggingOutRef = useRef<boolean>(false);

  const [warningOpen, setWarningOpen] = useState<boolean>(false);
  const [warningMode, setWarningMode] = useState<'idle' | 'absolute'>('idle');
  const [remainingMs, setRemainingMs] = useState<number>(WARNING_THRESHOLD_MS);
  const [extending, setExtending] = useState<boolean>(false);
  const [absoluteExpiryMs, setAbsoluteExpiryMs] = useState<number | null>(null);

  const performSecureLogout = useCallback(async (reason: string) => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
    } catch {
      // নেটওয়ার্ক সমস্যা হলেও লোকাল সেশন পরিষ্কার করে লগইনে পাঠানো হবে
    } finally {
      try {
        localStorage.removeItem('user_session');
        localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
      } catch {
        // ignore
      }
      document.cookie = 'user_session=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      window.location.replace(`/login?reason=${encodeURIComponent(reason)}`);
    }
  }, []);

  const pingServerSession = useCallback(
    async (touchActivity: boolean) => {
      if (loggingOutRef.current) return false;
      try {
        const res = await fetch('/api/auth/session', {
          method: touchActivity ? 'POST' : 'GET',
          cache: 'no-store',
        });
        if (res.status === 401) {
          const errData = await res.json().catch(() => ({}));
          await performSecureLogout(errData?.reason || 'session_expired');
          return false;
        }
        if (res.ok) {
          const data = await res.json();
          if (typeof data.absolute_remaining_ms === 'number') {
            setAbsoluteExpiryMs(Date.now() + data.absolute_remaining_ms);
          }
          if (touchActivity) {
            lastPingRef.current = Date.now();
          }
          return true;
        }
      } catch {
        // সাময়িক নেটওয়ার্ক বিভ্রাটে ইউজারকে হঠাৎ লগআউট করা হবে না
      }
      return false;
    },
    [performSecureLogout]
  );

  // "Stay Logged In (+45m)" — পেজ রিলোড ছাড়াই সেশন নবায়ন
  const handleStayLoggedIn = async () => {
    setExtending(true);
    const now = Date.now();
    lastActivityRef.current = now;
    try {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
    } catch {
      // ignore
    }
    const ok = await pingServerSession(true);
    setExtending(false);
    if (ok) {
      setWarningOpen(false);
    }
  };

  // ইউজারের অ্যাক্টিভিটি লিসেনার + অন্য ট্যাবের সাথে সিঙ্ক
  useEffect(() => {
    const recordActivity = () => {
      if (warningOpen) return;
      const now = Date.now();
      lastActivityRef.current = now;

      if (now - lastStorageSyncRef.current > 10000) {
        lastStorageSyncRef.current = now;
        try {
          localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
        } catch {
          // ignore
        }
      }

      if (now - lastPingRef.current >= KEEPALIVE_INTERVAL_MS) {
        lastPingRef.current = now;
        pingServerSession(true);
      }
    };

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === LAST_ACTIVITY_STORAGE_KEY && e.newValue) {
        const ts = Number(e.newValue);
        if (Number.isFinite(ts) && ts > lastActivityRef.current) {
          lastActivityRef.current = ts;
          if (warningOpen && Date.now() - ts < IDLE_LIMIT_MS - WARNING_THRESHOLD_MS) {
            setWarningOpen(false);
          }
        }
      }
      if (e.key === 'user_session' && e.newValue === null) {
        window.location.replace('/login');
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'input',
    ];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));
    window.addEventListener('storage', handleStorageSync);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [warningOpen, pingServerSession]);

  // মাউন্টের পর টাইমস্ট্যাম্প ইনিশিয়ালাইজ + প্রতি ৬০ সেকেন্ডে Force Logout পোলিং
  useEffect(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    lastPingRef.current = now;

    pingServerSession(true);
    const poll = setInterval(() => {
      pingServerSession(false);
    }, SERVER_POLL_MS);
    return () => clearInterval(poll);
  }, [pingServerSession]);

  // প্রতি ১ সেকেন্ডে Idle ও Absolute মেয়াদ গণনা
  useEffect(() => {
    const ticker = setInterval(() => {
      if (loggingOutRef.current || lastActivityRef.current === 0) return;
      const now = Date.now();
      const idleRem = IDLE_LIMIT_MS - (now - lastActivityRef.current);
      const absRem = absoluteExpiryMs !== null ? absoluteExpiryMs - now : Infinity;

      if (absRem <= 0) {
        performSecureLogout('absolute_timeout');
        return;
      }
      if (idleRem <= 0) {
        performSecureLogout('idle_timeout');
        return;
      }

      if (absRem <= WARNING_THRESHOLD_MS && absRem <= idleRem) {
        setWarningMode('absolute');
        setRemainingMs(absRem);
        setWarningOpen(true);
      } else if (idleRem <= WARNING_THRESHOLD_MS) {
        setWarningMode('idle');
        setRemainingMs(idleRem);
        setWarningOpen(true);
      } else if (warningOpen) {
        setWarningOpen(false);
      }
    }, 1000);

    return () => clearInterval(ticker);
  }, [absoluteExpiryMs, warningOpen, performSecureLogout]);

  if (!warningOpen) return null;

  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((remainingMs / WARNING_THRESHOLD_MS) * 100))
  );

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-amber-300 overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="px-6 py-5 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center text-2xl shrink-0 shadow-inner">
            ⏳
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-100">
              {warningMode === 'absolute' ? '10-Hour Shift Limit Reached' : 'Inactivity Warning'}
            </p>
            <h3 className="text-lg font-black leading-tight mt-0.5">
              Session Expiring Soon
            </h3>
          </div>
        </div>

        <div className="p-6 space-y-4 text-center">
          <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed">
            {warningMode === 'absolute' ? (
              <>
                Your 10-hour login session is ending soon. Please{' '}
                <strong className="text-slate-900">save your current work</strong> and sign in
                again.
              </>
            ) : (
              <>
                You have been inactive for 40 minutes. To protect your account, you will be logged
                out automatically. Click below to{' '}
                <strong className="text-slate-900">stay logged in without losing unsaved data</strong>.
              </>
            )}
          </p>

          <div className="p-4 rounded-2xl bg-slate-950 text-white space-y-2.5">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300 block">
              Auto Logout In
            </span>
            <p className="text-4xl font-black font-mono tabular-nums text-white tracking-wider">
              {formatCountdown(remainingMs)}
            </p>
            <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500 transition-all duration-1000"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {warningMode === 'idle' && (
              <button
                type="button"
                disabled={extending}
                onClick={handleStayLoggedIn}
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md transition disabled:opacity-50"
              >
                {extending ? 'Extending...' : '✓ Stay Logged In (+45m)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => performSecureLogout('user_logout_from_warning')}
              className="py-3 px-4 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 font-extrabold text-xs sm:text-sm transition"
            >
              Logout Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}