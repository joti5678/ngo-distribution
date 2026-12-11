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

const BRANDING_CACHE_KEY = 'dp_branding_cache';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicPage = pathname === '/login' || pathname === '/';

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [branding, setBranding] = useState<ShellBranding | null>(null);
  const [shellUser, setShellUser] = useState<ShellUser | null>(null);
  const [sidebarMenus, setSidebarMenus] = useState<NavMenuGroup[]>([]);
  const [navLoading, setNavLoading] = useState<boolean>(true);
  const [navLoadedOnce, setNavLoadedOnce] = useState<boolean>(false);

  // রুট পরিবর্তন হলে মোবাইল সাইডবার অটো-ক্লোজ
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [pathname]);

  // ব্র্যান্ডিং ক্যাশ থেকে তাৎক্ষণিক লোড + লাইভ আপডেট লিসেনার
  useEffect(() => {
    const hydrateBrandingFromCache = () => {
      try {
        const raw = localStorage.getItem(BRANDING_CACHE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.appName || parsed.logoUrl)) {
          const cachedBrand: ShellBranding = {
            appName: String(parsed.appName || ''),
            logoText: String(parsed.logoText || ''),
            logoType: parsed.logoType === 'image' ? 'image' : 'text',
            logoUrl: String(parsed.logoUrl || ''),
          };
          setBranding(cachedBrand);
          if (cachedBrand.appName) {
            document.title = cachedBrand.appName;
          }
        }
      } catch {
        // ignore cache parse errors
      }
    };

    hydrateBrandingFromCache();
    window.addEventListener('dp-branding-updated', hydrateBrandingFromCache);
    return () => {
      window.removeEventListener('dp-branding-updated', hydrateBrandingFromCache);
    };
  }, []);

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

  // সার্ভার API থেকে ব্র্যান্ডিং, ইউজার ইনফো ও রোল-ভিত্তিক মেনু লোড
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
        if (data.branding) {
          setBranding(data.branding);
          if (data.branding.appName) {
            document.title = data.branding.appName;
          }
          try {
            localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(data.branding));
          } catch {
            // ignore
          }
        }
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

  // রুট/অ্যাক্সেস আপডেট হলে সাইডবার তাৎক্ষণিক রিফ্রেশের ইভেন্ট লিসেনার
  useEffect(() => {
    const handleNavRefresh = () => {
      if (!isPublicPage) loadShellNavigation();
    };
    window.addEventListener('dp-nav-updated', handleNavRefresh);
    return () => window.removeEventListener('dp-nav-updated', handleNavRefresh);
  }, [isPublicPage, loadShellNavigation]);

  const hasBrandData = Boolean(branding && (branding.appName || branding.logoUrl));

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
        className="h-[100dvh] w-full flex bg-slate-50 text-slate-900 antialiased overflow-hidden"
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

        <main className="flex-1 flex flex-col h-[100dvh] overflow-hidden relative w-full min-w-0">
          {/* মোবাইল টপ হেডার — সবসময় দৃশ্যমান (sticky z-50 + shrink-0 মেনু বাটন) */}
          {!isPublicPage && (
            <div className="md:hidden sticky top-0 z-50 flex items-center justify-between gap-2 bg-slate-950/95 backdrop-blur-md text-white px-3 h-14 shrink-0 border-b border-slate-800 shadow-lg w-full">
              <button
                type="button"
                onClick={() => setIsSidebarOpen((prev) => !prev)}
                aria-label="Toggle Navigation Menu"
                aria-expanded={isSidebarOpen}
                className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600/80 to-blue-600/80 hover:from-indigo-500 hover:to-blue-500 text-white border border-indigo-400/30 flex items-center justify-center shadow-sm active:scale-95 transition-all cursor-pointer"
                title="Open Menu"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.3}
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                </svg>
              </button>

              <div className="flex items-center justify-center gap-2 min-w-0 flex-1 overflow-hidden">
                {!hasBrandData ? (
                  <>
                    <div className="w-7 h-7 rounded-lg bg-slate-800 animate-pulse shrink-0" />
                    <div className="h-3.5 w-24 rounded-md bg-slate-800 animate-pulse" />
                  </>
                ) : (
                  <>
                    {branding?.logoType === 'image' && branding.logoUrl ? (
                      <div className="w-7 h-7 rounded-lg bg-white/10 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={branding.logoUrl}
                          alt={branding.appName || 'Logo'}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-7 h-7 bg-gradient-to-br from-indigo-500 to-cyan-400 rounded-lg flex items-center justify-center font-black text-[11px] shadow-inner shrink-0">
                        {branding?.logoText || '•'}
                      </div>
                    )}
                    <span className="font-extrabold text-xs sm:text-sm tracking-wide truncate">
                      {branding?.appName || ''}
                    </span>
                  </>
                )}
              </div>

              <div className="shrink-0">
                <ProfileButton user={shellUser} />
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto overflow-x-hidden w-full relative custom-scrollbar">
            {children}
          </div>
        </main>
      </body>
    </html>
  );
}