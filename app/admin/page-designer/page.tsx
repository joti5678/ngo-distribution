'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Layout,
  Loader2,
  Lock,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Type,
  Wand2,
  XCircle,
} from 'lucide-react';

export interface LoginDesignConfig {
  logoType: 'text' | 'image';
  logoText: string;
  logoBadgeText: string;
  logoSubtitle: string;
  logoUrl: string;
  showLogoInCard: boolean;
  showTopAccentBar: boolean;
  showBadge: boolean;
  badgeText: string;
  footerText: string;
  bgType: 'animated' | 'gradient' | 'solid' | 'image';
  bgColor: string;
  bgImageUrl: string;
  bgGradient: string;
  animationStyle: 'orbs' | 'mesh' | 'pulse' | 'none';
  cardStyle: 'solid' | 'glass' | 'dark-glass';
  cardBg: string;
  cardRadius: number;
  primaryColor: string;
  secondaryColor: string;
  buttonStyle: 'gradient' | 'solid' | 'glow';
  inputBg: string;
  inputTextColor: string;
  inputRadius: number;
  fontFamily: 'jakarta' | 'inter' | 'serif' | 'mono';
  showBrandShowcase: boolean;
  showFeatureCards: boolean;
  feature1Label: string;
  feature1Text: string;
  feature2Label: string;
  feature2Text: string;
  allowRegistration: boolean;
  loginTabLabel: string;
  registerTabLabel: string;
  loginHeading: string;
  loginSub: string;
  loginButtonText: string;
  regHeading: string;
  regSub: string;
  regButtonText: string;
  emailPlaceholder: string;
  passwordPlaceholder: string;
  loginSuccessTitle: string;
  loginSuccessSub: string;
  loginErrorTitle: string;
  loginErrorSub: string;
}

const DEFAULT_THEME: LoginDesignConfig = {
  logoType: 'text',
  logoText: 'Distribution System',
  logoBadgeText: '',
  logoSubtitle: 'Supply Chain & Field Operations',
  logoUrl: '',
  showLogoInCard: true,
  showTopAccentBar: true,
  showBadge: true,
  badgeText: 'LIVE OPS PORTAL',
  footerText: '',
  bgType: 'animated',
  bgColor: '#0f172a',
  bgImageUrl:
    'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?q=80&w=2070&auto=format&fit=crop',
  bgGradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0f766e 100%)',
  animationStyle: 'orbs',
  cardStyle: 'glass',
  cardBg: '#ffffff',
  cardRadius: 28,
  primaryColor: '#4f46e5',
  secondaryColor: '#06b6d4',
  buttonStyle: 'gradient',
  inputBg: '#f8fafc',
  inputTextColor: '#0f172a',
  inputRadius: 14,
  fontFamily: 'jakarta',
  showBrandShowcase: false,
  showFeatureCards: true,
  feature1Label: 'SECURITY',
  feature1Text: 'Role-Based Access Control',
  feature2Label: 'OPERATIONS',
  feature2Text: 'Real-Time Stock & Reporting',
  allowRegistration: true,
  loginTabLabel: 'Sign In',
  registerTabLabel: 'Register Account',
  loginHeading: 'Welcome Back!',
  loginSub: 'Sign in to manage your inventory and distributions.',
  loginButtonText: 'Sign In Securely',
  regHeading: 'Request Portal Access',
  regSub: 'Create your account. Admin approval is required before signing in.',
  regButtonText: 'Submit Registration Request',
  emailPlaceholder: 'name@organization.org',
  passwordPlaceholder: 'Enter your password',
  loginSuccessTitle: 'Login Successful!',
  loginSuccessSub: 'Welcome back! Launching your workspace...',
  loginErrorTitle: 'Authentication Failed',
  loginErrorSub: 'Invalid email or password. Please verify and try again.',
};

const SPORTY_PRESETS: { name: string; swatch: string; patch: Partial<LoginDesignConfig> }[] = [
  {
    name: 'Cyber Indigo',
    swatch: 'from-indigo-600 via-blue-600 to-cyan-500',
    patch: {
      bgType: 'animated',
      animationStyle: 'orbs',
      cardStyle: 'glass',
      cardBg: '#ffffff',
      primaryColor: '#4f46e5',
      secondaryColor: '#06b6d4',
      buttonStyle: 'gradient',
      inputBg: '#f8fafc',
      inputTextColor: '#0f172a',
      bgGradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0e7490 100%)',
    },
  },
  {
    name: 'Emerald Ops',
    swatch: 'from-emerald-600 via-teal-600 to-cyan-500',
    patch: {
      bgType: 'animated',
      animationStyle: 'mesh',
      cardStyle: 'glass',
      cardBg: '#ffffff',
      primaryColor: '#059669',
      secondaryColor: '#0d9488',
      buttonStyle: 'gradient',
      inputBg: '#f0fdf4',
      inputTextColor: '#064e3b',
      bgGradient: 'linear-gradient(135deg, #022c22 0%, #065f46 50%, #0f766e 100%)',
    },
  },
  {
    name: 'Sunset Sport',
    swatch: 'from-rose-600 via-orange-500 to-amber-500',
    patch: {
      bgType: 'animated',
      animationStyle: 'orbs',
      cardStyle: 'solid',
      cardBg: '#ffffff',
      primaryColor: '#e11d48',
      secondaryColor: '#f59e0b',
      buttonStyle: 'glow',
      inputBg: '#fff7ed',
      inputTextColor: '#1e293b',
      bgGradient: 'linear-gradient(135deg, #1e1b4b 0%, #9f1239 50%, #ea580c 100%)',
    },
  },
  {
    name: 'Obsidian Carbon',
    swatch: 'from-slate-900 via-indigo-900 to-emerald-700',
    patch: {
      bgType: 'animated',
      animationStyle: 'pulse',
      cardStyle: 'dark-glass',
      cardBg: '#0f172a',
      primaryColor: '#10b981',
      secondaryColor: '#38bdf8',
      buttonStyle: 'glow',
      inputBg: '#1e293b',
      inputTextColor: '#f8fafc',
      bgGradient: 'linear-gradient(135deg, #020617 0%, #0f172a 55%, #134e4a 100%)',
    },
  },
  {
    name: 'Arctic Clean',
    swatch: 'from-sky-500 via-indigo-500 to-violet-500',
    patch: {
      bgType: 'gradient',
      animationStyle: 'none',
      cardStyle: 'solid',
      cardBg: '#ffffff',
      primaryColor: '#2563eb',
      secondaryColor: '#7c3aed',
      buttonStyle: 'gradient',
      inputBg: '#f1f5f9',
      inputTextColor: '#0f172a',
      bgGradient: 'linear-gradient(135deg, #e0f2fe 0%, #eef2ff 50%, #f3e8ff 100%)',
    },
  },
];

export default function PageDesigner() {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [activeSection, setActiveSection] = useState<
    'presets' | 'layout' | 'brand' | 'background' | 'form' | 'text' | 'toast'
  >('presets');
  const [previewToast, setPreviewToast] = useState<'none' | 'success' | 'error'>('none');

  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [theme, setTheme] = useState<LoginDesignConfig>(DEFAULT_THEME);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const fetchDesignSettings = useCallback(async () => {
    setIsLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/master-setup?section=page_designer', {
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load saved page design.');
      if (data.settings) {
        setTheme({ ...DEFAULT_THEME, ...data.settings });
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load saved design settings.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDesignSettings();
  }, [fetchDesignSettings]);

  const handleSaveDesign = async () => {
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/master-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_page_design',
          payload: { settings: theme },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish design.');

      try {
        localStorage.setItem('dp_login_design_cache', JSON.stringify(theme));
        const cleanName = (theme.logoText || '').trim();
        const badgeShort = (theme.logoBadgeText || '').trim();
        localStorage.setItem(
          'dp_branding_cache',
          JSON.stringify({
            appName: cleanName,
            logoText: badgeShort || (cleanName ? cleanName.substring(0, 2).toUpperCase() : ''),
            logoType: theme.logoType,
            logoUrl: theme.logoUrl || '',
          })
        );
        if (cleanName) document.title = cleanName;
        window.dispatchEvent(new Event('dp-branding-updated'));
      } catch {
        // ignore storage errors
      }

      showNotice('ok', data.message || 'Design published live across Login & Sidebar!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to publish page design.');
    } finally {
      setIsSaving(false);
    }
  };

  const updateTheme = <K extends keyof LoginDesignConfig>(
    key: K,
    value: LoginDesignConfig[K]
  ) => {
    setTheme((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (patch: Partial<LoginDesignConfig>) => {
    setTheme((prev) => ({ ...prev, ...patch }));
  };

  const fontClasses: Record<string, string> = {
    jakarta: 'font-sans',
    inter: 'font-sans',
    serif: 'font-serif',
    mono: 'font-mono',
  };

  const isDarkCard = theme.cardStyle === 'dark-glass';

  const getPreviewBgStyle = (): React.CSSProperties => {
    if (theme.bgType === 'solid') return { backgroundColor: theme.bgColor };
    if (theme.bgType === 'image' && theme.bgImageUrl) {
      return {
        backgroundImage: `linear-gradient(rgba(2,6,23,0.58), rgba(2,6,23,0.72)), url(${theme.bgImageUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
    if (theme.bgType === 'gradient') return { backgroundImage: theme.bgGradient };
    return {
      background: `linear-gradient(-45deg, #020617, ${theme.primaryColor}, #0f172a, ${theme.secondaryColor})`,
      backgroundSize: '300% 300%',
    };
  };

  const getButtonStyle = (): React.CSSProperties => {
    if (theme.buttonStyle === 'solid') {
      return {
        backgroundColor: theme.primaryColor,
        borderRadius: `${theme.inputRadius}px`,
      };
    }
    if (theme.buttonStyle === 'glow') {
      return {
        backgroundImage: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
        boxShadow: `0 10px 28px -6px ${theme.primaryColor}99`,
        borderRadius: `${theme.inputRadius}px`,
      };
    }
    return {
      backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
      borderRadius: `${theme.inputRadius}px`,
    };
  };

  const getCardStyle = (): React.CSSProperties => {
    if (theme.cardStyle === 'dark-glass') {
      return {
        backgroundColor: 'rgba(15, 23, 42, 0.80)',
        backdropFilter: 'blur(18px)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: `${theme.cardRadius}px`,
      };
    }
    if (theme.cardStyle === 'glass') {
      return {
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        backdropFilter: 'blur(18px)',
        border: '1px solid rgba(255, 255, 255, 0.55)',
        borderRadius: `${theme.cardRadius}px`,
      };
    }
    return {
      backgroundColor: theme.cardBg,
      borderRadius: `${theme.cardRadius}px`,
    };
  };

  const showSplitPreview = viewportMode === 'desktop' && theme.showBrandShowcase;

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-6">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes sportyMeshShift {
              0% { background-position: 0% 50%; }
              50% { background-position: 100% 50%; }
              100% { background-position: 0% 50%; }
            }
            .animate-sporty-bg {
              animation: sportyMeshShift 12s ease infinite;
            }
          `,
        }}
      />

      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-purple-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Palette size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Dynamic UI &amp; Brand Page Builder
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Every visible element on Login, Registration &amp; Global Branding is 100% dynamic
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(DEFAULT_THEME)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <RotateCcw size={13} />
              <span className="hidden sm:inline">Reset Default</span>
            </button>
            <button
              type="button"
              onClick={handleSaveDesign}
              disabled={isSaving || isLoading || accessDenied}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white text-xs sm:text-sm font-black shadow-md transition disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              <span>{isSaving ? 'Publishing...' : 'Publish Live Design'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1640px] mx-auto p-3.5 sm:p-5 space-y-4">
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
              Only Super Admin / Admin accounts can customize public branding and login screens.
            </p>
          </div>
        ) : isLoading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center space-y-3 shadow-sm">
            <Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" />
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">
              Loading saved Page Builder configuration...
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT (4 cols): Full Dynamic Controls */}
            <div className="xl:col-span-4 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col xl:max-h-[84vh]">
              {/* Screen Switcher */}
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className={`flex-1 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                    activeTab === 'login'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Login Screen
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className={`flex-1 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                    activeTab === 'register'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Register Screen
                </button>
              </div>

              {/* Section Tabs */}
              <div className="flex border-b border-slate-200 bg-white overflow-x-auto custom-scrollbar shrink-0">
                {[
                  { id: 'presets', label: 'Presets', icon: Wand2 },
                  { id: 'layout', label: 'Layout', icon: Layout },
                  { id: 'brand', label: 'Brand', icon: Sparkles },
                  { id: 'background', label: 'Canvas', icon: Palette },
                  { id: 'form', label: 'Card UI', icon: Sliders },
                  { id: 'text', label: 'Texts', icon: Type },
                  { id: 'toast', label: 'Alerts', icon: Bell },
                ].map((sec) => {
                  const IconComp = sec.icon;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setActiveSection(sec.id as any)}
                      className={`shrink-0 flex items-center justify-center gap-1 px-3 py-3 text-[10.5px] font-black uppercase tracking-wider border-b-2 transition cursor-pointer ${
                        activeSection === sec.id
                          ? 'border-indigo-600 text-indigo-700 bg-indigo-50/60'
                          : 'border-transparent text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <IconComp size={12} />
                      <span>{sec.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Controls Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar text-xs">
                {/* 1. SPORTY PRESETS */}
                {activeSection === 'presets' && (
                  <div className="space-y-3.5">
                    <p className="text-[11px] font-bold text-slate-500">
                      Pick a sporty preset to apply color &amp; motion styles instantly, then adjust
                      any text or panel in the tabs above.
                    </p>
                    <div className="grid grid-cols-1 gap-2.5">
                      {SPORTY_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => applyPreset(preset.patch)}
                          className="p-3 rounded-2xl border-2 border-slate-200 hover:border-indigo-400 bg-slate-50/70 hover:bg-white flex items-center justify-between gap-3 transition cursor-pointer group"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-10 h-10 rounded-xl bg-gradient-to-br ${preset.swatch} shadow-sm shrink-0`}
                            />
                            <div className="text-left">
                              <p className="font-black text-slate-900 text-sm">{preset.name}</p>
                              <p className="text-[10.5px] font-semibold text-slate-500">
                                {preset.patch.cardStyle} • {preset.patch.animationStyle}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] font-black text-indigo-600 group-hover:translate-x-0.5 transition-transform">
                            Apply →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. LAYOUT & LEFT PANEL (ALL DYNAMIC) */}
                {activeSection === 'layout' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1.5">
                        Desktop Page Layout
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => updateTheme('showBrandShowcase', false)}
                          className={`p-3 rounded-xl border-2 text-left transition cursor-pointer ${
                            !theme.showBrandShowcase
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          <p className="font-black text-xs">Centered Card</p>
                          <p className="text-[10px] font-semibold opacity-75 mt-0.5">
                            Clean single card (no left panel)
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateTheme('showBrandShowcase', true)}
                          className={`p-3 rounded-xl border-2 text-left transition cursor-pointer ${
                            theme.showBrandShowcase
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          <p className="font-black text-xs">Split Showcase</p>
                          <p className="text-[10px] font-semibold opacity-75 mt-0.5">
                            Left brand panel + auth card
                          </p>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <p className="text-[10.5px] font-black uppercase text-slate-600">
                        Visibility Toggles
                      </p>

                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-slate-700">
                          Show Registration Tab on Login Page
                        </span>
                        <input
                          type="checkbox"
                          checked={theme.allowRegistration}
                          onChange={(e) => updateTheme('allowRegistration', e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-slate-700">
                          Show Brand Logo Inside Auth Card
                        </span>
                        <input
                          type="checkbox"
                          checked={theme.showLogoInCard}
                          onChange={(e) => updateTheme('showLogoInCard', e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-slate-700">Show Card Top Color Bar</span>
                        <input
                          type="checkbox"
                          checked={theme.showTopAccentBar}
                          onChange={(e) => updateTheme('showTopAccentBar', e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-slate-700">Show Status Pill Badge</span>
                        <input
                          type="checkbox"
                          checked={theme.showBadge}
                          onChange={(e) => updateTheme('showBadge', e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded"
                        />
                      </label>
                    </div>

                    {theme.showBrandShowcase && (
                      <div className="space-y-3 p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200">
                        <div className="flex items-center justify-between">
                          <p className="text-[10.5px] font-black uppercase text-indigo-900">
                            Left Showcase Feature Cards
                          </p>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={theme.showFeatureCards}
                              onChange={(e) => updateTheme('showFeatureCards', e.target.checked)}
                              className="w-4 h-4 accent-indigo-600 rounded"
                            />
                            <span className="text-[10.5px] font-black text-indigo-800">
                              {theme.showFeatureCards ? 'Visible' : 'Hidden'}
                            </span>
                          </label>
                        </div>

                        {theme.showFeatureCards && (
                          <div className="space-y-2.5">
                            <div className="p-2.5 rounded-xl bg-white border border-indigo-100 space-y-1.5">
                              <p className="text-[9.5px] font-black uppercase text-slate-400">
                                Feature Card 1
                              </p>
                              <input
                                type="text"
                                value={theme.feature1Label}
                                onChange={(e) => updateTheme('feature1Label', e.target.value)}
                                placeholder="Card 1 Label (leave blank to hide)"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-extrabold text-xs outline-none focus:border-indigo-500"
                              />
                              <input
                                type="text"
                                value={theme.feature1Text}
                                onChange={(e) => updateTheme('feature1Text', e.target.value)}
                                placeholder="Card 1 Description"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-semibold text-xs outline-none focus:border-indigo-500"
                              />
                            </div>

                            <div className="p-2.5 rounded-xl bg-white border border-indigo-100 space-y-1.5">
                              <p className="text-[9.5px] font-black uppercase text-slate-400">
                                Feature Card 2
                              </p>
                              <input
                                type="text"
                                value={theme.feature2Label}
                                onChange={(e) => updateTheme('feature2Label', e.target.value)}
                                placeholder="Card 2 Label (leave blank to hide)"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-extrabold text-xs outline-none focus:border-indigo-500"
                              />
                              <input
                                type="text"
                                value={theme.feature2Text}
                                onChange={(e) => updateTheme('feature2Text', e.target.value)}
                                placeholder="Card 2 Description"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-semibold text-xs outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. BRANDING */}
                {activeSection === 'brand' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Website &amp; Sidebar Title (Global) *
                      </label>
                      <input
                        type="text"
                        value={theme.logoText}
                        onChange={(e) => updateTheme('logoText', e.target.value)}
                        placeholder="e.g. DP1 or Distribution Hub"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 font-black text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Optional Short Prefix / Monogram (Leave Blank for None)
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        value={theme.logoBadgeText}
                        onChange={(e) => updateTheme('logoBadgeText', e.target.value)}
                        placeholder="Leave empty to show only Title"
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs text-slate-800 outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Brand Subtitle (Shown in Split Left Panel)
                      </label>
                      <input
                        type="text"
                        value={theme.logoSubtitle}
                        onChange={(e) => updateTheme('logoSubtitle', e.target.value)}
                        placeholder="Leave empty to hide subtitle"
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs text-slate-800 outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    {theme.showBadge && (
                      <div>
                        <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                          Top Status Pill Text
                        </label>
                        <input
                          type="text"
                          value={theme.badgeText}
                          onChange={(e) => updateTheme('badgeText', e.target.value)}
                          placeholder="e.g. LIVE OPS PORTAL"
                          className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 font-extrabold uppercase text-xs text-slate-800 outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1.5">
                        Logo Display Mode
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['text', 'image'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => updateTheme('logoType', mode)}
                            className={`py-2 rounded-xl text-xs font-black border cursor-pointer ${
                              theme.logoType === mode
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {mode === 'text' ? 'Text Pill' : 'Image URL'}
                          </button>
                        ))}
                      </div>
                      {theme.logoType === 'image' && (
                        <input
                          type="text"
                          value={theme.logoUrl}
                          onChange={(e) => updateTheme('logoUrl', e.target.value)}
                          placeholder="https://example.com/logo.png"
                          className="w-full mt-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-mono text-xs outline-none focus:border-indigo-500"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Primary Color
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={theme.primaryColor}
                            onChange={(e) => updateTheme('primaryColor', e.target.value)}
                            className="w-9 h-9 rounded-lg cursor-pointer border-0 p-0"
                          />
                          <input
                            type="text"
                            value={theme.primaryColor}
                            onChange={(e) => updateTheme('primaryColor', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-mono font-bold text-xs uppercase"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Accent Color
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={theme.secondaryColor}
                            onChange={(e) => updateTheme('secondaryColor', e.target.value)}
                            className="w-9 h-9 rounded-lg cursor-pointer border-0 p-0"
                          />
                          <input
                            type="text"
                            value={theme.secondaryColor}
                            onChange={(e) => updateTheme('secondaryColor', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-mono font-bold text-xs uppercase"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. BACKGROUND & ANIMATION */}
                {activeSection === 'background' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1.5">
                        Background Style
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['animated', 'gradient', 'solid', 'image'] as const).map((bt) => (
                          <button
                            key={bt}
                            type="button"
                            onClick={() => updateTheme('bgType', bt)}
                            className={`py-2 rounded-xl text-xs font-black border capitalize cursor-pointer ${
                              theme.bgType === bt
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {bt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1.5">
                        Ambient Motion Effect
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'orbs', label: 'Glowing Orbs' },
                            { id: 'mesh', label: 'Sporty Mesh' },
                            { id: 'pulse', label: 'Energy Pulse' },
                            { id: 'none', label: 'Static' },
                          ] as const
                        ).map((anim) => (
                          <button
                            key={anim.id}
                            type="button"
                            onClick={() => updateTheme('animationStyle', anim.id)}
                            className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                              theme.animationStyle === anim.id
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {anim.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {theme.bgType === 'solid' && (
                      <div>
                        <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                          Solid Background Color
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={theme.bgColor}
                            onChange={(e) => updateTheme('bgColor', e.target.value)}
                            className="w-10 h-10 rounded-lg cursor-pointer"
                          />
                          <input
                            type="text"
                            value={theme.bgColor}
                            onChange={(e) => updateTheme('bgColor', e.target.value)}
                            className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-mono font-bold uppercase"
                          />
                        </div>
                      </div>
                    )}

                    {theme.bgType === 'gradient' && (
                      <div>
                        <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                          CSS Gradient
                        </label>
                        <textarea
                          rows={3}
                          value={theme.bgGradient}
                          onChange={(e) => updateTheme('bgGradient', e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-mono text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}

                    {theme.bgType === 'image' && (
                      <div>
                        <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                          Background Image URL
                        </label>
                        <input
                          type="text"
                          value={theme.bgImageUrl}
                          onChange={(e) => updateTheme('bgImageUrl', e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-mono text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* 5. FORM & CARD UI */}
                {activeSection === 'form' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1.5">
                        Card Surface Style
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'glass', label: 'Frosted' },
                            { id: 'solid', label: 'Solid' },
                            { id: 'dark-glass', label: 'Dark Glass' },
                          ] as const
                        ).map((cs) => (
                          <button
                            key={cs.id}
                            type="button"
                            onClick={() => {
                              updateTheme('cardStyle', cs.id);
                              if (cs.id === 'dark-glass') {
                                updateTheme('inputBg', '#1e293b');
                                updateTheme('inputTextColor', '#f8fafc');
                              } else {
                                updateTheme('inputBg', '#f8fafc');
                                updateTheme('inputTextColor', '#0f172a');
                              }
                            }}
                            className={`py-2 rounded-xl text-[11px] font-black border cursor-pointer ${
                              theme.cardStyle === cs.id
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {cs.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {theme.cardStyle === 'solid' && (
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Card Background Color
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={theme.cardBg}
                            onChange={(e) => updateTheme('cardBg', e.target.value)}
                            className="w-9 h-9 rounded-lg cursor-pointer"
                          />
                          <input
                            type="text"
                            value={theme.cardBg}
                            onChange={(e) => updateTheme('cardBg', e.target.value)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-mono font-bold text-xs uppercase"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Input Fill
                        </label>
                        <input
                          type="color"
                          value={theme.inputBg}
                          onChange={(e) => updateTheme('inputBg', e.target.value)}
                          className="w-full h-9 rounded-lg cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Text Color
                        </label>
                        <input
                          type="color"
                          value={theme.inputTextColor}
                          onChange={(e) => updateTheme('inputTextColor', e.target.value)}
                          className="w-full h-9 rounded-lg cursor-pointer"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1.5">
                        Button Style
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['gradient', 'glow', 'solid'] as const).map((bs) => (
                          <button
                            key={bs}
                            type="button"
                            onClick={() => updateTheme('buttonStyle', bs)}
                            className={`py-2 rounded-xl text-[11px] font-black border capitalize cursor-pointer ${
                              theme.buttonStyle === bs
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {bs}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <div>
                        <label className="flex justify-between text-[10.5px] font-extrabold text-slate-600 mb-1">
                          <span>Card Corner Radius</span>
                          <span className="font-mono">{theme.cardRadius}px</span>
                        </label>
                        <input
                          type="range"
                          min={8}
                          max={36}
                          value={theme.cardRadius}
                          onChange={(e) => updateTheme('cardRadius', Number(e.target.value))}
                          className="w-full accent-indigo-600"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between text-[10.5px] font-extrabold text-slate-600 mb-1">
                          <span>Input &amp; Button Radius</span>
                          <span className="font-mono">{theme.inputRadius}px</span>
                        </label>
                        <input
                          type="range"
                          min={6}
                          max={24}
                          value={theme.inputRadius}
                          onChange={(e) => updateTheme('inputRadius', Number(e.target.value))}
                          className="w-full accent-indigo-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Typography
                      </label>
                      <select
                        value={theme.fontFamily}
                        onChange={(e) => updateTheme('fontFamily', e.target.value as any)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500"
                      >
                        <option value="jakarta">Plus Jakarta Sans (Sporty Modern)</option>
                        <option value="inter">Clean Sans</option>
                        <option value="serif">Classic Serif</option>
                        <option value="mono">Technical Mono</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* 6. TEXTS & BUTTON LABELS */}
                {activeSection === 'text' && (
                  <div className="space-y-3.5">
                    {activeTab === 'login' ? (
                      <>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                            Login Main Heading
                          </label>
                          <input
                            type="text"
                            value={theme.loginHeading}
                            onChange={(e) => updateTheme('loginHeading', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500 focus:bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                            Login Subheading
                          </label>
                          <textarea
                            rows={2}
                            value={theme.loginSub}
                            onChange={(e) => updateTheme('loginSub', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-medium text-xs outline-none focus:border-indigo-500 focus:bg-white resize-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                            Sign-In Button Text
                          </label>
                          <input
                            type="text"
                            value={theme.loginButtonText}
                            onChange={(e) => updateTheme('loginButtonText', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500 focus:bg-white"
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                            Registration Heading
                          </label>
                          <input
                            type="text"
                            value={theme.regHeading}
                            onChange={(e) => updateTheme('regHeading', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500 focus:bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                            Registration Subheading
                          </label>
                          <textarea
                            rows={2}
                            value={theme.regSub}
                            onChange={(e) => updateTheme('regSub', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-medium text-xs outline-none focus:border-indigo-500 focus:bg-white resize-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                            Register Button Text
                          </label>
                          <input
                            type="text"
                            value={theme.regButtonText}
                            onChange={(e) => updateTheme('regButtonText', e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500 focus:bg-white"
                          />
                        </div>
                      </>
                    )}

                    <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-slate-100">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Sign In Tab Label
                        </label>
                        <input
                          type="text"
                          value={theme.loginTabLabel}
                          onChange={(e) => updateTheme('loginTabLabel', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Register Tab Label
                        </label>
                        <input
                          type="text"
                          value={theme.registerTabLabel}
                          onChange={(e) => updateTheme('registerTabLabel', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-bold text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Email Placeholder
                        </label>
                        <input
                          type="text"
                          value={theme.emailPlaceholder}
                          onChange={(e) => updateTheme('emailPlaceholder', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-semibold text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                          Password Placeholder
                        </label>
                        <input
                          type="text"
                          value={theme.passwordPlaceholder}
                          onChange={(e) => updateTheme('passwordPlaceholder', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-semibold text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Footer Notice (Leave Empty to Hide)
                      </label>
                      <input
                        type="text"
                        value={theme.footerText}
                        onChange={(e) => updateTheme('footerText', e.target.value)}
                        placeholder="Optional footer line"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-xs outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>
                  </div>
                )}

                {/* 7. LOGIN NOTIFICATION MESSAGES (NO HARDCODED SESSION TIME) */}
                {activeSection === 'toast' && (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-[10.5px] font-black uppercase text-emerald-900">
                          Success Notification
                        </p>
                        <button
                          type="button"
                          onClick={() => setPreviewToast('success')}
                          className="text-[10px] font-black px-2 py-0.5 rounded bg-emerald-600 text-white cursor-pointer"
                        >
                          Preview
                        </button>
                      </div>
                      <input
                        type="text"
                        value={theme.loginSuccessTitle}
                        onChange={(e) => updateTheme('loginSuccessTitle', e.target.value)}
                        placeholder="Success Title"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 font-bold text-xs outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        value={theme.loginSuccessSub}
                        onChange={(e) => updateTheme('loginSuccessSub', e.target.value)}
                        placeholder="Success Message"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 font-semibold text-xs outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-[10.5px] font-black uppercase text-rose-900">
                          Error Notification (Wrong Password)
                        </p>
                        <button
                          type="button"
                          onClick={() => setPreviewToast('error')}
                          className="text-[10px] font-black px-2 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                        >
                          Preview
                        </button>
                      </div>
                      <input
                        type="text"
                        value={theme.loginErrorTitle}
                        onChange={(e) => updateTheme('loginErrorTitle', e.target.value)}
                        placeholder="Error Title"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-rose-200 font-bold text-xs outline-none focus:border-rose-500"
                      />
                      <input
                        type="text"
                        value={theme.loginErrorSub}
                        onChange={(e) => updateTheme('loginErrorSub', e.target.value)}
                        placeholder="Default Error Message"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-rose-200 font-semibold text-xs outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT (8 cols): Interactive Desktop / Mobile Live Preview */}
            <div className="xl:col-span-8 bg-slate-900 rounded-3xl border border-slate-800 shadow-xl overflow-hidden flex flex-col">
              {/* Preview Toolbar */}
              <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-black text-[11px] uppercase tracking-wider text-slate-200">
                    Live Preview ({activeTab === 'login' ? 'Sign In' : 'Register'})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewToast((cur) => (cur === 'success' ? 'none' : 'success'))
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 border border-emerald-500/30 text-[10.5px] font-extrabold cursor-pointer"
                  >
                    Test Success
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewToast((cur) => (cur === 'error' ? 'none' : 'error'))}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 border border-rose-500/30 text-[10.5px] font-extrabold cursor-pointer"
                  >
                    Test Error
                  </button>

                  <div className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setViewportMode('desktop')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-extrabold cursor-pointer ${
                        viewportMode === 'desktop'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Monitor size={12} /> Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewportMode('mobile')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-extrabold cursor-pointer ${
                        viewportMode === 'mobile'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Smartphone size={12} /> Mobile
                    </button>
                  </div>
                </div>
              </div>

              {/* Preview Stage */}
              <div className="p-4 sm:p-6 flex items-center justify-center bg-slate-900 min-h-[600px]">
                <div
                  className={`relative overflow-hidden transition-all duration-500 shadow-2xl flex items-center justify-center p-5 sm:p-8 ${
                    fontClasses[theme.fontFamily]
                  } ${theme.bgType === 'animated' ? 'animate-sporty-bg' : ''} ${
                    viewportMode === 'mobile'
                      ? 'w-[375px] max-w-full min-h-[620px] rounded-[36px] border-8 border-slate-800'
                      : 'w-full min-h-[580px] rounded-2xl border border-white/10'
                  }`}
                  style={getPreviewBgStyle()}
                >
                  {(theme.animationStyle === 'orbs' || theme.animationStyle === 'pulse') && (
                    <>
                      <div
                        className="absolute -top-20 -left-20 w-64 h-64 rounded-full blur-3xl opacity-40 animate-pulse pointer-events-none"
                        style={{ backgroundColor: theme.primaryColor }}
                      />
                      <div
                        className="absolute -bottom-20 -right-20 w-64 h-64 rounded-full blur-3xl opacity-40 animate-pulse pointer-events-none"
                        style={{ backgroundColor: theme.secondaryColor }}
                      />
                    </>
                  )}

                  {theme.animationStyle === 'mesh' && (
                    <div
                      className="absolute inset-0 opacity-20 pointer-events-none"
                      style={{
                        backgroundImage:
                          'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
                        backgroundSize: '26px 26px',
                      }}
                    />
                  )}

                  {/* Dynamic Gradient Toast Preview */}
                  {previewToast !== 'none' && (
                    <div
                      className={`absolute top-4 left-1/2 -translate-x-1/2 z-30 w-[90%] max-w-sm px-4 py-3 rounded-2xl text-white shadow-2xl flex items-center gap-3 animate-in slide-in-from-top-3 ${
                        previewToast === 'success'
                          ? 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
                          : 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                        {previewToast === 'success' ? (
                          <CheckCircle2 size={18} />
                        ) : (
                          <XCircle size={18} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black leading-tight">
                          {previewToast === 'success'
                            ? theme.loginSuccessTitle
                            : theme.loginErrorTitle}
                        </p>
                        {(previewToast === 'success'
                          ? theme.loginSuccessSub
                          : theme.loginErrorSub) && (
                          <p className="text-[10.5px] text-white/90 font-semibold truncate">
                            {previewToast === 'success'
                              ? theme.loginSuccessSub
                              : theme.loginErrorSub}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Dynamic Centered or Split Layout */}
                  <div
                    className={`relative z-10 w-full grid items-center gap-6 ${
                      showSplitPreview ? 'grid-cols-12 max-w-4xl' : 'grid-cols-1 max-w-md'
                    }`}
                  >
                    {showSplitPreview && (
                      <div className="col-span-6 text-white space-y-4 pr-2">
                        {theme.showBadge && theme.badgeText.trim() && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[10px] font-black uppercase tracking-widest text-cyan-200">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                            {theme.badgeText}
                          </span>
                        )}
                        {theme.logoText.trim() && (
                          <h2 className="text-3xl font-black tracking-tight leading-tight drop-shadow">
                            {theme.logoText}
                          </h2>
                        )}
                        {theme.logoSubtitle.trim() && (
                          <p className="text-xs font-semibold text-white/80 leading-relaxed">
                            {theme.logoSubtitle}
                          </p>
                        )}
                        {theme.showFeatureCards &&
                          (theme.feature1Label.trim() ||
                            theme.feature1Text.trim() ||
                            theme.feature2Label.trim() ||
                            theme.feature2Text.trim()) && (
                            <div className="grid grid-cols-2 gap-2.5 pt-2">
                              {(theme.feature1Label.trim() || theme.feature1Text.trim()) && (
                                <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 space-y-1">
                                  <ShieldCheck size={15} className="text-cyan-300" />
                                  {theme.feature1Label.trim() && (
                                    <p className="text-[9.5px] font-black uppercase text-cyan-200">
                                      {theme.feature1Label}
                                    </p>
                                  )}
                                  {theme.feature1Text.trim() && (
                                    <p className="text-xs font-extrabold text-white leading-snug">
                                      {theme.feature1Text}
                                    </p>
                                  )}
                                </div>
                              )}
                              {(theme.feature2Label.trim() || theme.feature2Text.trim()) && (
                                <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 space-y-1">
                                  <Sparkles size={15} className="text-emerald-300" />
                                  {theme.feature2Label.trim() && (
                                    <p className="text-[9.5px] font-black uppercase text-emerald-200">
                                      {theme.feature2Label}
                                    </p>
                                  )}
                                  {theme.feature2Text.trim() && (
                                    <p className="text-xs font-extrabold text-white leading-snug">
                                      {theme.feature2Text}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                      </div>
                    )}

                    {/* Auth Card */}
                    <div
                      className={`overflow-hidden shadow-2xl ${
                        showSplitPreview ? 'col-span-6' : 'col-span-1'
                      }`}
                      style={getCardStyle()}
                    >
                      {theme.showTopAccentBar && (
                        <div
                          className="h-1.5 w-full"
                          style={{
                            backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                          }}
                        />
                      )}

                      <div className="p-6 sm:p-7 space-y-4">
                        <div className="text-center space-y-2">
                          {!showSplitPreview && theme.showBadge && theme.badgeText.trim() && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/25 text-[9.5px] font-black uppercase tracking-widest text-indigo-500">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              {theme.badgeText}
                            </span>
                          )}

                          {theme.showLogoInCard &&
                            (theme.logoType === 'image' && theme.logoUrl ? (
                              <img
                                src={theme.logoUrl}
                                alt={theme.logoText || 'Logo'}
                                className="h-11 mx-auto object-contain"
                              />
                            ) : theme.logoText.trim() ? (
                              <div
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white font-black text-sm shadow-md"
                                style={{
                                  backgroundImage: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                                }}
                              >
                                {theme.logoBadgeText.trim() && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[11px]">
                                    {theme.logoBadgeText.trim()}
                                  </span>
                                )}
                                <span className="truncate max-w-[200px]">{theme.logoText}</span>
                              </div>
                            ) : null)}

                          <h3
                            className="text-xl font-black tracking-tight"
                            style={{ color: isDarkCard ? '#ffffff' : theme.inputTextColor }}
                          >
                            {activeTab === 'login' ? theme.loginHeading : theme.regHeading}
                          </h3>
                          {(activeTab === 'login' ? theme.loginSub : theme.regSub) && (
                            <p
                              className="text-[11px] font-semibold opacity-75"
                              style={{ color: isDarkCard ? '#cbd5e1' : theme.inputTextColor }}
                            >
                              {activeTab === 'login' ? theme.loginSub : theme.regSub}
                            </p>
                          )}
                        </div>

                        {theme.allowRegistration && (
                          <div
                            className={`grid grid-cols-2 p-1 rounded-xl border text-[11px] font-black ${
                              isDarkCard
                                ? 'bg-slate-900/80 border-white/10 text-slate-300'
                                : 'bg-slate-100 border-slate-200 text-slate-600'
                            }`}
                          >
                            <div
                              className={`py-1.5 rounded-lg text-center ${
                                activeTab === 'login' ? 'text-white shadow-xs' : ''
                              }`}
                              style={
                                activeTab === 'login'
                                  ? {
                                      backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                                    }
                                  : undefined
                              }
                            >
                              {theme.loginTabLabel || 'Sign In'}
                            </div>
                            <div
                              className={`py-1.5 rounded-lg text-center ${
                                activeTab === 'register' ? 'text-white shadow-xs' : ''
                              }`}
                              style={
                                activeTab === 'register'
                                  ? {
                                      backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                                    }
                                  : undefined
                              }
                            >
                              {theme.registerTabLabel || 'Register'}
                            </div>
                          </div>
                        )}

                        <div className="space-y-2.5 pointer-events-none">
                          {activeTab === 'register' && (
                            <div
                              className="h-10 px-3 flex items-center text-[11px] font-bold opacity-60 border border-slate-300/40"
                              style={{
                                backgroundColor: theme.inputBg,
                                color: theme.inputTextColor,
                                borderRadius: `${theme.inputRadius}px`,
                              }}
                            >
                              Full Name
                            </div>
                          )}
                          <div
                            className="h-10 px-3 flex items-center text-[11px] font-bold opacity-60 border border-slate-300/40"
                            style={{
                              backgroundColor: theme.inputBg,
                              color: theme.inputTextColor,
                              borderRadius: `${theme.inputRadius}px`,
                            }}
                          >
                            {theme.emailPlaceholder || 'Email address'}
                          </div>
                          <div
                            className="h-10 px-3 flex items-center text-[11px] font-bold opacity-60 border border-slate-300/40"
                            style={{
                              backgroundColor: theme.inputBg,
                              color: theme.inputTextColor,
                              borderRadius: `${theme.inputRadius}px`,
                            }}
                          >
                            {theme.passwordPlaceholder || 'Password'}
                          </div>

                          <button
                            type="button"
                            className="w-full h-11 text-white font-black text-xs tracking-wide shadow-lg"
                            style={getButtonStyle()}
                          >
                            {activeTab === 'login'
                              ? theme.loginButtonText || 'Sign In'
                              : theme.regButtonText || 'Register'}
                          </button>
                        </div>

                        {theme.footerText.trim() && (
                          <p
                            className="text-center text-[10px] font-semibold opacity-60 pt-1"
                            style={{ color: isDarkCard ? '#94a3b8' : theme.inputTextColor }}
                          >
                            {theme.footerText}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}