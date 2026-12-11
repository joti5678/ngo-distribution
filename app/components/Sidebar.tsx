'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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

function normalizePath(path?: string | null): string {
  const cleaned = String(path || '').trim();
  if (!cleaned) return '';
  if (cleaned === '/') return '/';
  return cleaned.replace(/\/+$/, '');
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
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [hoveredGroupId, setHoveredGroupId] = useState<string | null>(null);
  const [menuSearch, setMenuSearch] = useState<string>('');
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  // Single Best-Match Resolution:
  // Guarantees AT MOST ONE active parent folder and AT MOST ONE active child menu item.
  const { activeFolderId, activeChildId } = useMemo(() => {
    const current = normalizePath(pathname);
    if (!current || menus.length === 0) {
      return { activeFolderId: null as string | null, activeChildId: null as string | null };
    }

    // 1. Exact child match wins immediately
    for (const menu of menus) {
      for (const child of menu.children) {
        if (normalizePath(child.path) === current) {
          return { activeFolderId: menu.id, activeChildId: child.id };
        }
      }
    }

    // 2. Longest prefix match across all children
    let bestChild: { folderId: string; childId: string; len: number } | null = null;
    for (const menu of menus) {
      for (const child of menu.children) {
        const cp = normalizePath(child.path);
        if (!cp || cp === '/') continue;
        if (current.startsWith(`${cp}/`)) {
          if (!bestChild || cp.length > bestChild.len) {
            bestChild = { folderId: menu.id, childId: child.id, len: cp.length };
          }
        }
      }
    }
    if (bestChild) {
      return { activeFolderId: bestChild.folderId, activeChildId: bestChild.childId };
    }

    // 3. Fallback to parent folder path only if no child matched
    let bestFolder: { folderId: string; len: number } | null = null;
    for (const menu of menus) {
      const mp = normalizePath(menu.path);
      if (!mp || mp === '/') continue;
      if (current === mp || current.startsWith(`${mp}/`)) {
        if (!bestFolder || mp.length > bestFolder.len) {
          bestFolder = { folderId: menu.id, len: mp.length };
        }
      }
    }
    if (bestFolder) {
      return { activeFolderId: bestFolder.folderId, activeChildId: null };
    }

    return { activeFolderId: null, activeChildId: null };
  }, [pathname, menus]);

  // Auto-open ONLY the active folder on route change (keeps sidebar tidy & uncluttered)
  useEffect(() => {
    if (!activeFolderId) return;
    setOpenFolders(new Set([activeFolderId]));
  }, [activeFolderId, pathname]);

  // Keyboard shortcuts: Ctrl+K to jump to menu search, Esc to clear search or close mobile drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isCollapsed) setIsCollapsed(false);
        setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (e.key === 'Escape') {
        if (menuSearch) {
          setMenuSearch('');
        } else if (isOpen) {
          setIsOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCollapsed, isOpen, menuSearch, setIsOpen]);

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

  // Smart Accordion toggle: opening one folder keeps the sidebar clean and focused
  const toggleFolder = (folderId: string) => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setOpenFolders(new Set([folderId]));
      return;
    }
    setOpenFolders((prev) => {
      if (prev.has(folderId)) {
        const next = new Set(prev);
        next.delete(folderId);
        return next;
      }
      return new Set([folderId]);
    });
  };

  const folderIdsWithChildren = useMemo(
    () => menus.filter((m) => m.children.length > 0).map((m) => m.id),
    [menus]
  );

  const allExpanded =
    folderIdsWithChildren.length > 0 &&
    folderIdsWithChildren.every((id) => openFolders.has(id));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setOpenFolders(activeFolderId ? new Set([activeFolderId]) : new Set());
    } else {
      setOpenFolders(new Set(folderIdsWithChildren));
    }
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
        return (
          <span className="inline-flex [&>svg]:w-4 [&>svg]:h-4">
            <Icons.Dashboard />
          </span>
        );
      case 'Users':
        return (
          <span className="inline-flex [&>svg]:w-4 [&>svg]:h-4">
            <Icons.Users />
          </span>
        );
      case 'Catalog':
        return (
          <span className="inline-flex [&>svg]:w-4 [&>svg]:h-4">
            <Icons.Catalog />
          </span>
        );
      case 'Manifest':
        return (
          <span className="inline-flex [&>svg]:w-4 [&>svg]:h-4">
            <Icons.Manifest />
          </span>
        );
      case 'Filter':
        return (
          <span className="inline-flex [&>svg]:w-4 [&>svg]:h-4">
            <Icons.Filter />
          </span>
        );
      case 'Plus':
        return (
          <span className="inline-flex [&>svg]:w-4 [&>svg]:h-4">
            <Icons.Plus />
          </span>
        );
      case 'Shield':
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
          className="fixed inset-0 bg-slate-950/75 z-[55] md:hidden backdrop-blur-xs transition-opacity"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-[60] md:z-40 bg-gradient-to-b from-slate-950 via-[#0d1527] to-slate-950 text-slate-300 flex flex-col h-[100dvh] border-r border-slate-800/80 shrink-0 shadow-2xl md:shadow-none transition-all duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } ${isCollapsed ? 'w-64 md:w-[70px]' : 'w-64'}`}
      >
        {/* ১. কমপ্যাক্ট ব্র্যান্ড হেডার */}
        <div
          className={`px-3 py-3 flex items-center border-b border-slate-800/80 shrink-0 ${
            isCollapsed ? 'md:justify-center justify-between' : 'justify-between'
          }`}
        >
          <Link
            href="/dashboard"
            onClick={() => setIsOpen(false)}
            className={`flex items-center gap-2.5 min-w-0 group ${
              isCollapsed ? 'md:justify-center' : ''
            }`}
            title={branding?.appName || ''}
          >
            {!hasBrandData ? (
              <>
                <div className="w-8 h-8 rounded-lg bg-slate-800 animate-pulse shrink-0" />
                <div className={`space-y-1 min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
                  <div className="h-3.5 w-24 rounded bg-slate-800 animate-pulse" />
                  <div className="h-2 w-16 rounded bg-slate-800/80 animate-pulse" />
                </div>
              </>
            ) : (
              <>
                {branding?.logoType === 'image' && branding.logoUrl ? (
                  <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center p-0.5 shrink-0 overflow-hidden">
                    <img
                      src={branding.logoUrl}
                      alt={branding.appName || 'Logo'}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 via-blue-500 to-cyan-400 flex items-center justify-center text-white font-black text-xs shadow-md shadow-indigo-500/25 shrink-0 group-hover:scale-105 transition-transform">
                    {branding?.logoText || '•'}
                  </div>
                )}
                <div className={`min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
                  <h2 className="text-sm font-black text-white tracking-wide truncate leading-tight">
                    {branding?.appName || ''}
                  </h2>
                  <span className="inline-block text-[9px] font-extrabold uppercase tracking-wider text-cyan-400 truncate max-w-[140px] leading-tight">
                    {user?.role_name || (isLoading ? 'Syncing...' : '')}
                  </span>
                </div>
              </>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="md:hidden p-1.5 rounded-lg bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
            title="Close Menu"
          >
            <Icons.Close />
          </button>

          {!isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              className="hidden md:flex p-1.5 rounded-lg bg-slate-800/70 hover:bg-indigo-600/30 text-slate-400 hover:text-white border border-slate-700/60 transition-colors shrink-0 cursor-pointer"
              title="Collapse Sidebar"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.3}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>
          )}
        </div>

        {isCollapsed && (
          <div className="hidden md:flex justify-center py-2 border-b border-slate-800/60 shrink-0">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-indigo-600 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Expand Sidebar"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.3}
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
          </div>
        )}

        {/* ২. কুইক সার্চ (Ctrl+K) */}
        <div className={`px-3 pt-2.5 pb-1.5 shrink-0 ${isCollapsed ? 'md:hidden' : ''}`}>
          <div className="relative">
            <svg
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
              ref={searchInputRef}
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Find menu..."
              className="w-full pl-7 pr-12 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-[11.5px] font-semibold text-slate-200 placeholder:text-slate-500 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40 transition-all"
            />
            {menuSearch ? (
              <button
                type="button"
                onClick={() => setMenuSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-[11px] font-bold cursor-pointer"
              >
                ✕
              </button>
            ) : (
              <span className="hidden sm:inline-block absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono font-bold text-slate-500 bg-slate-800/90 border border-slate-700/70 px-1 py-0.2 rounded pointer-events-none">
                Ctrl K
              </span>
            )}
          </div>
        </div>

        {/* ৩. সেকশন হেডার + Expand/Collapse All */}
        <div
          className={`px-3.5 pt-1.5 pb-1 flex items-center justify-between shrink-0 ${
            isCollapsed ? 'md:hidden' : ''
          }`}
        >
          <span className="text-[9.5px] font-extrabold text-slate-500 uppercase tracking-widest">
            Navigation
          </span>
          {folderIdsWithChildren.length > 1 && !isSearching && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="text-[9.5px] font-bold text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
              title={allExpanded ? 'Collapse other folders' : 'Expand all folders'}
            >
              {allExpanded ? 'Focus Active' : 'Expand All'}
            </button>
          )}
        </div>

        {/* ৪. কমপ্যাক্ট হাই-ডেনসিটি মেনু লিস্ট */}
        <nav
          className={`flex-1 px-2.5 py-1 space-y-1 sidebar-scrollbar ${
            isCollapsed ? 'overflow-visible md:overflow-visible overflow-y-auto' : 'overflow-y-auto'
          }`}
        >
          {isLoading ? (
            <div className="space-y-1.5 px-1 py-1">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-8 rounded-lg bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : filteredMenus.length === 0 ? (
            <div className="px-3 py-8 text-center text-[11px] text-slate-500">
              <span className="text-xl mb-1 block opacity-60">{isSearching ? '🔍' : '🔒'}</span>
              {isSearching ? 'No matching menu found.' : 'No menus assigned.'}
            </div>
          ) : (
            filteredMenus.map((menu) => {
              const isExpanded = isSearching || openFolders.has(menu.id);
              const isActiveFolder = activeFolderId === menu.id;
              const hasChildren = menu.children.length > 0;

              const parentCls = `w-full flex items-center rounded-lg transition-all duration-150 relative group cursor-pointer ${
                isCollapsed
                  ? 'md:justify-center md:px-2 px-2.5 py-2'
                  : 'justify-between px-2.5 py-1.5'
              } ${
                isActiveFolder
                  ? 'bg-gradient-to-r from-indigo-600/95 via-indigo-600/85 to-blue-600/80 text-white shadow-sm shadow-indigo-950/60 ring-1 ring-indigo-400/30'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`;

              return (
                <div
                  key={menu.id}
                  className="space-y-0.5 relative"
                  onMouseEnter={() => isCollapsed && setHoveredGroupId(menu.id)}
                  onMouseLeave={() => isCollapsed && setHoveredGroupId(null)}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => toggleFolder(menu.id)}
                      title={menu.title}
                      className={parentCls}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`shrink-0 transition-colors ${
                            isActiveFolder
                              ? 'text-cyan-200'
                              : 'text-slate-400 group-hover:text-cyan-300'
                          }`}
                        >
                          {renderIcon(menu.icon_name)}
                        </span>
                        <span
                          className={`text-[12px] font-bold tracking-tight truncate text-left leading-tight ${
                            isCollapsed ? 'md:hidden' : ''
                          }`}
                        >
                          {menu.title}
                        </span>
                      </div>

                      <div
                        className={`flex items-center gap-1 shrink-0 ${
                          isCollapsed ? 'md:hidden' : ''
                        }`}
                      >
                        <span
                          className={`text-[9.5px] font-extrabold px-1.5 py-0.2 rounded-full tabular-nums ${
                            isActiveFolder
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-800/90 text-slate-400 group-hover:text-slate-200'
                          }`}
                        >
                          {menu.children.length}
                        </span>
                        <svg
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180' : ''
                          } ${isActiveFolder ? 'text-white/90' : 'text-slate-500'}`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2.3}
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                      </div>
                    </button>
                  ) : (
                    <Link
                      href={menu.path || '/dashboard'}
                      onClick={() => setIsOpen(false)}
                      title={menu.title}
                      className={parentCls}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`shrink-0 ${
                            isActiveFolder
                              ? 'text-cyan-200'
                              : 'text-slate-400 group-hover:text-cyan-300'
                          }`}
                        >
                          {renderIcon(menu.icon_name)}
                        </span>
                        <span
                          className={`text-[12px] font-bold tracking-tight truncate text-left leading-tight ${
                            isCollapsed ? 'md:hidden' : ''
                          }`}
                        >
                          {menu.title}
                        </span>
                      </div>
                    </Link>
                  )}

                  {/* ডেক্সটপ কলাপ্সড অবস্থায় হোভার ফ্লোটিং সাব-মেনু */}
                  {isCollapsed && hoveredGroupId === menu.id && hasChildren && (
                    <div className="hidden md:block absolute left-full top-0 ml-2 w-56 rounded-xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-2xl p-2 z-[90]">
                      <div className="px-2 py-1 mb-1 border-b border-slate-800 flex items-center justify-between">
                        <span className="text-[11px] font-black text-white truncate">
                          {menu.title}
                        </span>
                        <span className="text-[9.5px] font-bold text-cyan-400">
                          {menu.children.length}
                        </span>
                      </div>
                      <div className="space-y-0.5 max-h-64 overflow-y-auto">
                        {menu.children.map((child) => {
                          const isChildActive = activeChildId === child.id;
                          return (
                            <Link
                              key={child.id}
                              href={child.path}
                              onClick={() => setHoveredGroupId(null)}
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold transition-all ${
                                isChildActive
                                  ? 'bg-indigo-500/25 text-cyan-300 font-bold border border-indigo-400/30'
                                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  isChildActive ? 'bg-cyan-400' : 'bg-slate-600'
                                }`}
                              />
                              <span className="truncate">{child.title}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* নরমাল এক্সপ্যান্ডেড সাব-মেনু লিস্ট */}
                  {isExpanded && hasChildren && (
                    <div
                      className={`pl-3 pr-0.5 py-0.5 space-y-0.5 ml-3 border-l border-slate-800/90 ${
                        isCollapsed ? 'md:hidden' : ''
                      }`}
                    >
                      {menu.children.map((child) => {
                        const isChildActive = activeChildId === child.id;
                        return (
                          <Link
                            key={child.id}
                            href={child.path}
                            onClick={() => setIsOpen(false)}
                            className={`flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-[11.5px] transition-all duration-150 ${
                              isChildActive
                                ? 'bg-indigo-500/20 text-cyan-300 font-bold border border-indigo-500/35 shadow-2xs'
                                : 'text-slate-400 font-semibold hover:bg-slate-800/75 hover:text-white hover:translate-x-0.5'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 transition-all ${
                                isChildActive
                                  ? 'bg-cyan-400 shadow-[0_0_7px_#22d3ee] scale-110'
                                  : 'bg-slate-600'
                              }`}
                            />
                            <span className="truncate leading-snug">{child.title}</span>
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

        {/* ৫. কমপ্যাক্ট পিনড প্রোফাইল ও লগআউট ফুটার */}
        <div className="p-2.5 border-t border-slate-800/90 bg-slate-950/95 shrink-0">
          {isCollapsed ? (
            <div className="hidden md:flex flex-col items-center gap-1.5">
              <Link
                href="/profile"
                className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-600 flex items-center justify-center text-white font-black text-xs shadow-md hover:scale-105 transition-transform"
                title={`My Profile (${user?.full_name || 'User'})`}
              >
                {userInitial}
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleSecureLogout}
                className="w-9 h-8 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 flex items-center justify-center transition-colors cursor-pointer"
                title="Secure Logout"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
            className={`rounded-xl bg-slate-900/95 border border-slate-800 p-2 space-y-2 ${
              isCollapsed ? 'md:hidden' : ''
            }`}
          >
            <Link
              href="/profile"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2 p-0.5 rounded-lg hover:bg-slate-800/80 transition-colors group"
              title="Open My Profile"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 flex items-center justify-center text-white font-black text-xs shadow-sm shrink-0">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-extrabold text-white truncate group-hover:text-cyan-300 transition-colors leading-tight">
                  {user?.full_name || 'Loading...'}
                </p>
                <p className="text-[9.5px] font-semibold text-slate-400 truncate leading-tight mt-0.5">
                  {user?.email || ''}
                </p>
              </div>
            </Link>

            <div className="grid grid-cols-2 gap-1.5">
              <Link
                href="/profile"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[10.5px] font-bold transition-colors"
              >
                <span>👤</span>
                <span>Profile</span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleSecureLogout}
                className="flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/25 text-[10.5px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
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