'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icons } from './Icons';

export interface NavChildItem {
  id: string;
  title: string;
  path: string;
}

export interface NavMenuGroup {
  id: string;
  title: string;
  path: string;
  icon_name: string;
  children: NavChildItem[];
}

export interface ShellBranding {
  appName: string;
  logoText: string;
  logoType?: 'text' | 'image';
  logoUrl?: string;
}

export interface ShellUser {
  id: string;
  full_name: string;
  email: string;
  role_name: string;
  is_super_admin: boolean;
}

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
  branding: ShellBranding | null;
  user: ShellUser | null;
  menus: NavMenuGroup[];
  isLoading: boolean;
}

export default function Sidebar({
  isOpen,
  setIsOpen,
  branding,
  user,
  menus,
  isLoading,
}: SidebarProps) {
  const pathname = usePathname();
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [menuSearch, setMenuSearch] = useState<string>('');
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  useEffect(() => {
    if (menus.length === 0) return;
    setOpenFolders((prev) => {
      const next = new Set(prev);
      for (const menu of menus) {
        const matchesParent = pathname.startsWith(menu.path);
        const matchesChild = menu.children.some(
          (c) => pathname === c.path || pathname.startsWith(`${c.path}/`)
        );
        if (matchesParent || matchesChild) {
          next.add(menu.id);
        }
      }
      return next;
    });
  }, [pathname, menus]);

  const filteredMenus = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return menus;
    return menus
      .map((menu) => {
        const parentMatches = menu.title.toLowerCase().includes(q);
        const matchingChildren = menu.children.filter((c) =>
          c.title.toLowerCase().includes(q)
        );
        if (parentMatches) return menu;
        if (matchingChildren.length > 0) {
          return { ...menu, children: matchingChildren };
        }
        return null;
      })
      .filter(Boolean) as NavMenuGroup[];
  }, [menus, menuSearch]);

  const toggleFolder = (folderId: string) => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setOpenFolders(new Set([folderId]));
      return;
    }
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleSecureLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'user_logout' }),
      });
    } catch {
      // ignore network error during logout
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

  const renderIcon = (iconName: string) => {
    switch (iconName) {
      case 'Dashboard':
        return <Icons.Dashboard />;
      case 'Users':
        return <Icons.Users />;
      case 'Catalog':
        return <Icons.Catalog />;
      case 'Manifest':
        return <Icons.Manifest />;
      case 'Filter':
        return <Icons.Filter />;
      case 'Plus':
        return <Icons.Plus />;
      case 'Shield':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
        );
      case 'Database':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"
            />
          </svg>
        );
      default:
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
            />
          </svg>
        );
    }
  };

  const userInitial = (user?.full_name || user?.email || 'U').charAt(0).toUpperCase();
  const isSearching = menuSearch.trim().length > 0;
  const hasBrandData = Boolean(branding && (branding.appName || branding.logoUrl));

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/70 z-[55] md:hidden backdrop-blur-xs transition-opacity"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-[60] md:z-40 bg-gradient-to-b from-slate-950 via-[#0f172a] to-slate-950 text-slate-300 flex flex-col h-screen border-r border-slate-800/80 shrink-0 shadow-2xl md:shadow-none transition-all duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } ${isCollapsed ? 'w-72 md:w-[82px]' : 'w-72'}`}
      >
        {/* ১. ব্র্যান্ড হেডার (কোনো হার্ডকোডেড ফলব্যাক ফ্ল্যাশ নেই) */}
        <div
          className={`px-4 py-4 flex items-center border-b border-slate-800/80 shrink-0 ${
            isCollapsed ? 'md:justify-center justify-between' : 'justify-between'
          }`}
        >
          <Link
            href="/dashboard"
            onClick={() => setIsOpen(false)}
            className={`flex items-center gap-3 min-w-0 group ${
              isCollapsed ? 'md:justify-center' : ''
            }`}
            title={branding?.appName || ''}
          >
            {!hasBrandData ? (
              <>
                <div className="w-10 h-10 rounded-xl bg-slate-800 animate-pulse shrink-0" />
                <div className={`space-y-1.5 min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
                  <div className="h-4 w-32 rounded-md bg-slate-800 animate-pulse" />
                  <div className="h-2.5 w-20 rounded-md bg-slate-800/80 animate-pulse" />
                </div>
              </>
            ) : (
              <>
                {branding?.logoType === 'image' && branding.logoUrl ? (
                  <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                    <img
                      src={branding.logoUrl}
                      alt={branding.appName || 'Logo'}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-blue-500 to-cyan-400 flex items-center justify-center text-white font-black text-base shadow-lg shadow-indigo-500/30 shrink-0 group-hover:scale-105 transition-transform">
                    {branding?.logoText || '•'}
                  </div>
                )}
                <div className={`min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
                  <h2 className="text-base font-black text-white tracking-wide truncate leading-tight">
                    {branding?.appName || ''}
                  </h2>
                  <span className="inline-block mt-0.5 text-[9.5px] font-extrabold uppercase tracking-widest text-cyan-400 truncate max-w-[155px]">
                    {user?.role_name || (isLoading ? 'Syncing...' : '')}
                  </span>
                </div>
              </>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="md:hidden p-1.5 rounded-lg bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors"
            title="Close Menu"
          >
            <Icons.Close />
          </button>

          {!isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              className="hidden md:flex p-1.5 rounded-lg bg-slate-800/70 hover:bg-indigo-600/30 text-slate-400 hover:text-white border border-slate-700/60 transition-colors shrink-0"
              title="Collapse Sidebar"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.2}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>
          )}
        </div>

        {isCollapsed && (
          <div className="hidden md:flex justify-center py-2.5 border-b border-slate-800/60 shrink-0">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-indigo-600 text-slate-300 hover:text-white transition-colors"
              title="Expand Sidebar"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
          </div>
        )}

        {/* ২. কুইক মেনু সার্চ বার */}
        <div className={`px-3.5 pt-3.5 pb-2 shrink-0 ${isCollapsed ? 'md:hidden' : ''}`}>
          <div className="relative">
            <svg
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.2}
                d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z"
              />
            </svg>
            <input
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Quick find menu..."
              className="w-full pl-8 pr-7 py-2 rounded-xl bg-slate-900/90 border border-slate-800 text-xs font-semibold text-slate-200 placeholder:text-slate-500 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40 transition-all"
            />
            {menuSearch && (
              <button
                type="button"
                onClick={() => setMenuSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-bold"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* ৩. নেভিগেশন মেনু লিস্ট */}
        <div
          className={`px-4 pt-2 pb-1 text-[10px] font-extrabold text-slate-500 uppercase tracking-widest shrink-0 ${
            isCollapsed ? 'md:hidden' : ''
          }`}
        >
          Main Navigation
        </div>

        <nav className="flex-1 px-3 py-1.5 space-y-1.5 overflow-y-auto sidebar-scrollbar">
          {isLoading ? (
            <div className="space-y-2 px-1 py-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-10 rounded-xl bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : filteredMenus.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-slate-500">
              <span className="text-2xl mb-1.5 block opacity-60">
                {isSearching ? '🔍' : '🔒'}
              </span>
              {isSearching ? 'No matching menu found.' : 'No menus assigned.'}
            </div>
          ) : (
            filteredMenus.map((menu) => {
              const isExpanded = isSearching || openFolders.has(menu.id);
              const isActiveFolder =
                pathname === menu.path ||
                pathname.startsWith(`${menu.path}/`) ||
                menu.children.some(
                  (c) => pathname === c.path || pathname.startsWith(`${c.path}/`)
                );

              return (
                <div key={menu.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => toggleFolder(menu.id)}
                    title={menu.title}
                    className={`w-full flex items-center rounded-xl transition-all duration-200 relative group cursor-pointer ${
                      isCollapsed
                        ? 'md:justify-center md:px-2 px-3.5 py-2.5'
                        : 'justify-between px-3.5 py-2.5'
                    } ${
                      isActiveFolder
                        ? 'bg-gradient-to-r from-indigo-600/90 to-blue-600/80 text-white shadow-md shadow-indigo-950/50'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`shrink-0 ${
                          isActiveFolder
                            ? 'text-cyan-200'
                            : 'text-slate-400 group-hover:text-indigo-400'
                        }`}
                      >
                        {renderIcon(menu.icon_name)}
                      </span>
                      <span
                        className={`text-[13px] font-bold tracking-wide truncate text-left ${
                          isCollapsed ? 'md:hidden' : ''
                        }`}
                      >
                        {menu.title}
                      </span>
                    </div>

                    {menu.children.length > 0 && (
                      <svg
                        className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        } ${isCollapsed ? 'md:hidden' : ''} ${
                          isActiveFolder ? 'text-white/90' : 'text-slate-500'
                        }`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2.2}
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    )}
                  </button>

                  {isExpanded && menu.children.length > 0 && (
                    <div
                      className={`pl-4 pr-1 py-1 space-y-0.5 ml-3 border-l border-slate-800 ${
                        isCollapsed ? 'md:hidden' : ''
                      }`}
                    >
                      {menu.children.map((child) => {
                        const isChildActive =
                          pathname === child.path || pathname.startsWith(`${child.path}/`);
                        return (
                          <Link
                            key={child.id}
                            href={child.path}
                            onClick={() => setIsOpen(false)}
                            className={`flex items-center gap-2 w-full px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                              isChildActive
                                ? 'bg-indigo-500/20 text-cyan-300 border border-indigo-500/30 shadow-2xs'
                                : 'text-slate-400 hover:bg-slate-800/70 hover:text-white'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isChildActive
                                  ? 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]'
                                  : 'bg-slate-600'
                              }`}
                            />
                            <span className="truncate">{child.title}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {/* ৪. পিনড প্রোফাইল ও সিকিউর লগআউট ফুটার */}
        <div className="p-3 border-t border-slate-800/90 bg-slate-950/90 shrink-0">
          {isCollapsed ? (
            <div className="hidden md:flex flex-col items-center gap-2">
              <Link
                href="/profile"
                className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-600 flex items-center justify-center text-white font-black text-sm shadow-md hover:scale-105 transition-transform"
                title={`My Profile (${user?.full_name || 'User'})`}
              >
                {userInitial}
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleSecureLogout}
                className="w-10 h-9 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 flex items-center justify-center transition-colors"
                title="Secure Logout"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.2}
                    d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                  />
                </svg>
              </button>
            </div>
          ) : null}

          <div
            className={`rounded-2xl bg-slate-900/95 border border-slate-800 p-2.5 space-y-2.5 ${
              isCollapsed ? 'md:hidden' : ''
            }`}
          >
            <Link
              href="/profile"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 p-1 rounded-xl hover:bg-slate-800/80 transition-colors group"
              title="Open My Profile"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 flex items-center justify-center text-white font-black text-sm shadow-md shrink-0">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-white truncate group-hover:text-cyan-300 transition-colors">
                  {user?.full_name || 'Loading...'}
                </p>
                <p className="text-[10px] font-semibold text-slate-400 truncate">
                  {user?.email || ''}
                </p>
              </div>
            </Link>

            <div className="grid grid-cols-2 gap-1.5">
              <Link
                href="/profile"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-bold transition-colors"
              >
                <span>👤</span>
                <span>Profile</span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleSecureLogout}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/25 text-[11px] font-bold transition-colors disabled:opacity-50"
              >
                <span>🚪</span>
                <span>{loggingOut ? '...' : 'Logout'}</span>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}