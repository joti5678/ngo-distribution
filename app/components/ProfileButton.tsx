'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface ShellUserInfo {
  id?: string;
  full_name?: string;
  email?: string;
  role_name?: string;
  user_roles?: { role_name?: string } | null;
}

export default function ProfileButton({
  user: propUser,
}: {
  user?: ShellUserInfo | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [fallbackUser, setFallbackUser] = useState<ShellUserInfo | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const pathname = usePathname();
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (propUser) return;
    try {
      const sessionStr = localStorage.getItem('user_session');
      if (sessionStr) {
        setFallbackUser(JSON.parse(sessionStr));
      } else {
        setFallbackUser(null);
      }
    } catch {
      setFallbackUser(null);
    }
  }, [pathname, propUser]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const user = propUser || fallbackUser;

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'user_logout' }),
      });
    } catch {
      // নেটওয়ার্ক এরর হলেও লোকাল সেশন পরিষ্কার করে লগইনে পাঠানো হবে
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

  if (!user) return null;

  const displayName = user.full_name || user.email || 'User';
  const roleLabel = user.role_name || user.user_roles?.role_name || 'User';
  const initial = displayName.charAt(0).toUpperCase() || 'U';

  const gradients = [
    'from-indigo-500 via-purple-500 to-pink-500',
    'from-cyan-400 via-blue-500 to-indigo-600',
    'from-emerald-400 via-teal-500 to-cyan-500',
    'from-rose-400 via-red-500 to-orange-500',
  ];
  const gradientClass = gradients[(initial.charCodeAt(0) || 65) % gradients.length];

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradientClass} flex items-center justify-center text-white font-black text-sm shadow-md hover:scale-105 transition-transform ring-2 ring-white/25 cursor-pointer`}
        title={displayName}
      >
        {initial}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2.5 w-60 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in slide-in-from-top-2 z-[999]">
          <div className="p-4 border-b border-slate-100 bg-slate-50 relative overflow-hidden">
            <div className={`absolute inset-0 opacity-10 bg-gradient-to-br ${gradientClass}`} />
            <div className="relative z-10">
              <p className="text-sm font-black text-slate-900 truncate">{displayName}</p>
              {user.email && (
                <p className="text-[11px] font-semibold text-slate-500 truncate mt-0.5">
                  {user.email}
                </p>
              )}
              <span className="inline-block mt-2 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[9px] font-black uppercase tracking-wider">
                {roleLabel}
              </span>
            </div>
          </div>

          <div className="p-2 space-y-1">
            <Link
              href="/profile"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 rounded-xl transition-colors"
            >
              <span>👤</span>
              <span>My Profile</span>
            </Link>

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 text-xs font-extrabold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors disabled:opacity-50"
            >
              <span>🚪</span>
              <span>{loggingOut ? 'Logging out...' : 'Secure Logout'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}