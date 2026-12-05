'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import './globals.css';
import Sidebar, {
  NavMenuGroup,
  ShellBranding,
  ShellUser,
} from './components/Sidebar';
import ProfileButton from './components/ProfileButton';
import SessionGuard from './components/SessionGuard';

const DEFAULT_BRANDING: ShellBranding = {
  appName: 'DP Management',
  logoText: 'DP',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicPage = pathname === '/login' || pathname === '/';

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [branding, setBranding] = useState<ShellBranding>(DEFAULT_BRANDING);
  const [shellUser, setShellUser] = useState<ShellUser | null>(null);
  const [sidebarMenus, setSidebarMenus] = useState<NavMenuGroup[]>([]);
  const [navLoading, setNavLoading] = useState<boolean>(true);
  const [navLoadedOnce, setNavLoadedOnce] = useState<boolean>(false);

  // সব নাম্বার ইনপুটে মাউস হুইল ও Up/Down অ্যারো-কি লক
  useEffect(() => {
    const handleWheel = () => {
      const el = document.activeElement as HTMLInputElement | null;
      if (el && el.tagName === 'INPUT' && el.type === 'number') {
        el.blur();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLInputElement | null;
      if (
        el &&
        el.tagName === 'INPUT' &&
        el.type === 'number' &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('wheel', handleWheel, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('wheel', handleWheel);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // সার্ভার API থেকে একবারে ব্র্যান্ডিং, ইউজার ইনফো ও রোল-ভিত্তিক মেনু লোড
  const loadShellNavigation = useCallback(async () => {
    setNavLoading(true);
    try {
      const res = await fetch('/api/shell/navigation', { cache: 'no-store' });
      if (res.status === 401) {
        try {
          localStorage.removeItem('user_session');
        } catch {
          // ignore
        }
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (res.ok && data?.ok) {
        if (data.branding) setBranding(data.branding);
        if (data.user) setShellUser(data.user);
        setSidebarMenus(Array.isArray(data.menus) ? data.menus : []);
        setNavLoadedOnce(true);
      }
    } catch (err) {
      console.error('Error loading shell navigation:', err);
    } finally {
      setNavLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPublicPage) {
      setNavLoadedOnce(false);
      setSidebarMenus([]);
      setShellUser(null);
      return;
    }
    if (!navLoadedOnce) {
      loadShellNavigation();
    }
  }, [isPublicPage, navLoadedOnce, loadShellNavigation]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        className="h-screen w-full flex bg-slate-50 text-slate-900 antialiased overflow-hidden"
        suppressHydrationWarning
      >
        {!isPublicPage && (
          <>
            <SessionGuard />
            <Sidebar
              isOpen={isSidebarOpen}
              setIsOpen={setIsSidebarOpen}
              branding={branding}
              user={shellUser}
              menus={sidebarMenus}
              isLoading={navLoading}
            />
          </>
        )}

        <main className="flex-1 flex flex-col h-screen overflow-hidden relative w-full min-w-0">
          {/* মোবাইল টপ হেডার (একটিমাত্র ইউনিফায়েড বার — প্রোফাইল বাটন ডানপাশে ডক করা, কোনো ওভারল্যাপ নেই) */}
          {!isPublicPage && (
            <div className="md:hidden flex items-center justify-between bg-slate-950 text-white px-4 h-16 shrink-0 border-b border-slate-800 shadow-md z-30">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                className="p-2 rounded-xl bg-slate-800/80 text-slate-200 hover:text-white hover:bg-slate-700 transition-colors"
                title="Open Menu"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.2}
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                </svg>
              </button>

              <div className="flex items-center gap-2.5 min-w-0 px-2">
                <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-cyan-400 rounded-lg flex items-center justify-center font-black text-xs shadow-inner shrink-0">
                  {branding.logoText}
                </div>
                <span className="font-extrabold text-sm tracking-wide truncate">
                  {branding.appName}
                </span>
              </div>

              <div className="shrink-0">
                <ProfileButton user={shellUser} />
              </div>
            </div>
          )}

          {/* মূল পেজ কন্টেন্ট (ডানদিকে আর কোনো ফ্লোটিং প্রোফাইল বাটন নেই) */}
          <div className="flex-1 overflow-auto w-full relative custom-scrollbar">
            {children}
          </div>
        </main>
      </body>
    </html>
  );
}