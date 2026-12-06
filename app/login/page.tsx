'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
  XCircle,
} from 'lucide-react';

interface LoginDesignConfig {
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

interface PublicRole {
  id: string;
  role_name: string;
}

interface ToastState {
  type: 'success' | 'error' | 'warning';
  title: string;
  message: string;
}

const DESIGN_CACHE_KEY = 'dp_login_design_cache';
const BRANDING_CACHE_KEY = 'dp_branding_cache';

const BASE_THEME: LoginDesignConfig = {
  logoType: 'text',
  logoText: '',
  logoBadgeText: '',
  logoSubtitle: '',
  logoUrl: '',
  showLogoInCard: true,
  showTopAccentBar: true,
  showBadge: false,
  badgeText: '',
  footerText: '',
  bgType: 'animated',
  bgColor: '#0f172a',
  bgImageUrl: '',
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
  showFeatureCards: false,
  feature1Label: '',
  feature1Text: '',
  feature2Label: '',
  feature2Text: '',
  allowRegistration: true,
  loginTabLabel: 'Sign In',
  registerTabLabel: 'Register Account',
  loginHeading: 'Welcome Back!',
  loginSub: 'Sign in to access your operations workspace.',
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

export default function SportyLoginPage() {
  const [designReady, setDesignReady] = useState(false);
  const [theme, setTheme] = useState<LoginDesignConfig>(BASE_THEME);
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login Form States
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginSuccessRedirecting, setLoginSuccessRedirecting] = useState(false);

  // Registration Form States
  const [roles, setRoles] = useState<PublicRole[]>([]);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regDesignation, setRegDesignation] = useState('');
  const [regRoleId, setRegRoleId] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  // Interactive Notification & Shake Feedback
  const [toast, setToast] = useState<ToastState | null>(null);
  const [cardShake, setCardShake] = useState(false);

  const showToast = (next: ToastState, autoDismissMs = 5500) => {
    setToast(next);
    if (next.type === 'error') {
      setCardShake(true);
      setTimeout(() => setCardShake(false), 550);
    }
    if (autoDismissMs > 0) {
      setTimeout(() => {
        setToast((cur) => (cur?.message === next.message ? null : cur));
      }, autoDismissMs);
    }
  };

  useEffect(() => {
    let active = true;

    try {
      const cached = localStorage.getItem(DESIGN_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          const merged = { ...BASE_THEME, ...parsed };
          setTheme(merged);
          if (merged.logoText) document.title = merged.logoText;
          setDesignReady(true);
        }
      }
    } catch {
      // ignore storage error
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const reason = params.get('reason');
      if (reason === 'idle_timeout' || reason === 'absolute_timeout' || reason === 'session_expired' || reason === 'force_logout') {
        showToast(
          {
            type: 'warning',
            title: 'Session Ended',
            message: 'Please sign in again to continue.',
          },
          6000
        );
      }
    } catch {
      // ignore
    }

    Promise.all([
      fetch('/api/public/login-design', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null),
      fetch('/api/auth/register', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null),
    ]).then(([designRes, rolesRes]) => {
      if (!active) return;

      if (designRes?.settings && typeof designRes.settings === 'object') {
        const merged: LoginDesignConfig = { ...BASE_THEME, ...designRes.settings };
        setTheme(merged);
        if (merged.logoText) {
          document.title = merged.logoText;
        }
        try {
          localStorage.setItem(DESIGN_CACHE_KEY, JSON.stringify(merged));
          if (merged.logoText || merged.logoUrl) {
            const badgeShort = (merged.logoBadgeText || '').trim();
            localStorage.setItem(
              BRANDING_CACHE_KEY,
              JSON.stringify({
                appName: merged.logoText,
                logoText:
                  badgeShort ||
                  (merged.logoText ? merged.logoText.substring(0, 2).toUpperCase() : ''),
                logoType: merged.logoType,
                logoUrl: merged.logoUrl || '',
              })
            );
          }
        } catch {
          // ignore
        }
      }

      if (Array.isArray(rolesRes?.roles)) {
        setRoles(rolesRes.roles);
        if (rolesRes.roles.length > 0) {
          setRegRoleId((prev) => prev || rolesRes.roles[0].id);
        }
      }

      setDesignReady(true);
    });

    return () => {
      active = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      showToast({
        type: 'error',
        title: theme.loginErrorTitle || 'Authentication Failed',
        message: 'Please enter both your email address and password.',
      });
      return;
    }

    setIsLoggingIn(true);
    setToast(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          email: loginEmail.trim().toLowerCase(),
          password: loginPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        showToast({
          type: 'error',
          title: theme.loginErrorTitle || 'Authentication Failed',
          message:
            data.error ||
            theme.loginErrorSub ||
            'Invalid email or password. Please verify and try again.',
        });
        setIsLoggingIn(false);
        return;
      }

      if (data.user) {
        try {
          localStorage.setItem('user_session', JSON.stringify(data.user));
        } catch {
          // ignore
        }
      }

      setLoginSuccessRedirecting(true);
      showToast(
        {
          type: 'success',
          title: theme.loginSuccessTitle || 'Login Successful!',
          message:
            theme.loginSuccessSub ||
            `Welcome back${data.user?.full_name ? `, ${data.user.full_name}` : ''}!`,
        },
        0
      );

      setTimeout(() => {
        window.location.replace('/dashboard');
      }, 900);
    } catch {
      showToast({
        type: 'error',
        title: 'Connection Error',
        message: 'Unable to reach authentication server. Please check your internet and retry.',
      });
      setIsLoggingIn(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regEmail.trim() || !regRoleId) {
      showToast({
        type: 'error',
        title: 'Incomplete Form',
        message: 'Full Name, Email Address, and Role are required.',
      });
      return;
    }
    if (regPassword.length < 8) {
      showToast({
        type: 'error',
        title: 'Weak Password',
        message: 'Password must be at least 8 characters long.',
      });
      return;
    }
    if (regPassword !== regConfirmPassword) {
      showToast({
        type: 'error',
        title: 'Password Mismatch',
        message: 'Password and Confirm Password do not match.',
      });
      return;
    }

    setIsRegistering(true);
    setToast(null);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          full_name: regName.trim(),
          email: regEmail.trim().toLowerCase(),
          phone: regPhone.trim(),
          designation: regDesignation.trim(),
          role_id: regRoleId,
          password: regPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Registration Failed',
          message: data.error || 'Could not submit registration request.',
        });
        return;
      }

      showToast(
        {
          type: 'success',
          title: 'Request Submitted!',
          message:
            data.message ||
            'Your account is now Pending Admin approval. You can sign in once approved.',
        },
        7500
      );

      setLoginEmail(regEmail.trim().toLowerCase());
      setRegName('');
      setRegEmail('');
      setRegPhone('');
      setRegDesignation('');
      setRegPassword('');
      setRegConfirmPassword('');
      setMode('login');
    } catch {
      showToast({
        type: 'error',
        title: 'Network Error',
        message: 'Unable to submit registration right now. Please retry.',
      });
    } finally {
      setIsRegistering(false);
    }
  };

  if (!designReady) {
    return (
      <div className="min-h-screen w-full bg-slate-950 flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-indigo-600/25 blur-3xl animate-pulse" />
        <div className="absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-cyan-500/25 blur-3xl animate-pulse" />
        <div className="relative z-10 flex flex-col items-center space-y-5">
          <div className="relative w-20 h-20 flex items-center justify-center">
            <span className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-indigo-500 via-blue-500 to-cyan-400 animate-spin opacity-30 blur-xs" />
            <div className="relative w-16 h-16 rounded-2xl bg-slate-900 border border-white/15 flex items-center justify-center shadow-2xl">
              <Loader2 size={30} className="text-cyan-400 animate-spin" />
            </div>
          </div>
          <div className="space-y-1.5 text-center">
            <div className="h-2.5 w-36 rounded-full bg-slate-800 overflow-hidden mx-auto">
              <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 animate-pulse" />
            </div>
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-400">
              Loading Portal
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isDarkCard = theme.cardStyle === 'dark-glass';
  const effectiveMode = theme.allowRegistration ? mode : 'login';

  const fontClasses: Record<string, string> = {
    jakarta: 'font-sans',
    inter: 'font-sans',
    serif: 'font-serif',
    mono: 'font-mono',
  };

  const getBgStyle = (): React.CSSProperties => {
    if (theme.bgType === 'solid') return { backgroundColor: theme.bgColor };
    if (theme.bgType === 'image' && theme.bgImageUrl) {
      return {
        backgroundImage: `linear-gradient(rgba(2,6,23,0.62), rgba(2,6,23,0.78)), url(${theme.bgImageUrl})`,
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

  const getCardStyle = (): React.CSSProperties => {
    if (theme.cardStyle === 'dark-glass') {
      return {
        backgroundColor: 'rgba(15, 23, 42, 0.80)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: `${theme.cardRadius}px`,
      };
    }
    if (theme.cardStyle === 'glass') {
      return {
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.6)',
        borderRadius: `${theme.cardRadius}px`,
      };
    }
    return {
      backgroundColor: theme.cardBg,
      borderRadius: `${theme.cardRadius}px`,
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
        boxShadow: `0 12px 30px -6px ${theme.primaryColor}aa`,
        borderRadius: `${theme.inputRadius}px`,
      };
    }
    return {
      backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
      borderRadius: `${theme.inputRadius}px`,
    };
  };

  const inputStyle: React.CSSProperties = {
    backgroundColor: theme.inputBg,
    color: theme.inputTextColor,
    borderRadius: `${theme.inputRadius}px`,
  };

  const hasFeature1 = Boolean(theme.feature1Label.trim() || theme.feature1Text.trim());
  const hasFeature2 = Boolean(theme.feature2Label.trim() || theme.feature2Text.trim());

  return (
    <div
      className={`min-h-screen w-full relative overflow-x-hidden flex items-center justify-center p-4 sm:p-6 md:p-8 ${
        fontClasses[theme.fontFamily] || 'font-sans'
      } ${theme.bgType === 'animated' ? 'animate-sporty-canvas' : ''}`}
      style={getBgStyle()}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes sportyCanvasShift {
              0% { background-position: 0% 50%; }
              50% { background-position: 100% 50%; }
              100% { background-position: 0% 50%; }
            }
            @keyframes cardErrorShake {
              0%, 100% { transform: translateX(0); }
              20%, 60% { transform: translateX(-7px); }
              40%, 80% { transform: translateX(7px); }
            }
            @keyframes successBarFill {
              from { width: 0%; }
              to { width: 100%; }
            }
            .animate-sporty-canvas {
              animation: sportyCanvasShift 14s ease infinite;
            }
            .animate-card-shake {
              animation: cardErrorShake 0.45s ease-in-out;
            }
            .animate-success-bar {
              animation: successBarFill 0.9s ease-out forwards;
            }
          `,
        }}
      />

      {/* Ambient Sporty Orbs / Pulse Effects */}
      {(theme.animationStyle === 'orbs' || theme.animationStyle === 'pulse') && (
        <>
          <div
            className="fixed -top-28 -left-28 w-80 sm:w-[440px] h-80 sm:h-[440px] rounded-full blur-3xl opacity-35 animate-pulse pointer-events-none"
            style={{ backgroundColor: theme.primaryColor }}
          />
          <div
            className="fixed -bottom-28 -right-28 w-80 sm:w-[440px] h-80 sm:h-[440px] rounded-full blur-3xl opacity-35 animate-pulse pointer-events-none"
            style={{ backgroundColor: theme.secondaryColor }}
          />
        </>
      )}

      {theme.animationStyle === 'mesh' && (
        <div
          className="fixed inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
      )}

      {/* INTERACTIVE GRADIENT NOTIFICATION TOAST */}
      {toast && (
        <div className="fixed top-4 sm:top-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md animate-in slide-in-from-top-4 duration-300">
          <div
            className={`relative overflow-hidden rounded-2xl px-4 py-3.5 text-white shadow-2xl border border-white/20 backdrop-blur-md flex items-start gap-3 ${
              toast.type === 'success'
                ? 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
                : toast.type === 'warning'
                ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500'
                : 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
            }`}
          >
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0 mt-0.5 shadow-inner">
              {toast.type === 'success' ? (
                <CheckCircle2 size={20} />
              ) : toast.type === 'warning' ? (
                <AlertTriangle size={20} />
              ) : (
                <XCircle size={20} />
              )}
            </div>
            <div className="min-w-0 flex-1 pr-2">
              <p className="text-xs sm:text-sm font-black tracking-tight leading-tight">
                {toast.title}
              </p>
              {toast.message && (
                <p className="text-[11px] sm:text-xs font-semibold text-white/95 mt-0.5 leading-snug">
                  {toast.message}
                </p>
              )}
            </div>
            {!loginSuccessRedirecting && (
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-white/80 hover:text-white text-xs font-black p-1 cursor-pointer"
              >
                ✕
              </button>
            )}
            {loginSuccessRedirecting && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/20">
                <div className="h-full bg-white animate-success-bar" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* MAIN RESPONSIVE CONTAINER */}
      <div
        className={`relative z-10 w-full grid items-center gap-8 lg:gap-10 ${
          theme.showBrandShowcase
            ? 'max-w-5xl grid-cols-1 lg:grid-cols-12'
            : 'max-w-md grid-cols-1'
        }`}
      >
        {/* OPTIONAL DYNAMIC DESKTOP LEFT PANEL */}
        {theme.showBrandShowcase && (
          <div className="hidden lg:flex lg:col-span-6 flex-col justify-center text-white space-y-5 pr-4 animate-in fade-in slide-in-from-left-4 duration-500">
            {theme.showBadge && theme.badgeText.trim() && (
              <div className="inline-flex items-center gap-2 w-fit px-3.5 py-1.5 rounded-full bg-white/12 backdrop-blur-md border border-white/20 text-[10.5px] font-black uppercase tracking-[0.2em] text-cyan-200 shadow-lg">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>{theme.badgeText}</span>
              </div>
            )}

            <div className="space-y-3">
              {theme.logoType === 'image' && theme.logoUrl ? (
                <img
                  src={theme.logoUrl}
                  alt={theme.logoText || 'Brand Logo'}
                  className="h-16 object-contain drop-shadow-lg"
                />
              ) : null}

              {theme.logoText.trim() && (
                <h1 className="text-4xl xl:text-5xl font-black tracking-tight leading-[1.1] drop-shadow-md">
                  {theme.logoText}
                </h1>
              )}

              {theme.logoSubtitle.trim() && (
                <p className="text-sm xl:text-base font-semibold text-white/80 leading-relaxed max-w-md">
                  {theme.logoSubtitle}
                </p>
              )}
            </div>

            {theme.showFeatureCards && (hasFeature1 || hasFeature2) && (
              <div className="grid grid-cols-2 gap-3 pt-2 max-w-md">
                {hasFeature1 && (
                  <div className="p-4 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 space-y-1">
                    <div className="w-8 h-8 rounded-lg bg-cyan-400/20 text-cyan-300 flex items-center justify-center">
                      <ShieldCheck size={17} />
                    </div>
                    {theme.feature1Label.trim() && (
                      <p className="text-[10px] font-black uppercase tracking-wider text-cyan-200 pt-1">
                        {theme.feature1Label}
                      </p>
                    )}
                    {theme.feature1Text.trim() && (
                      <p className="text-xs font-extrabold text-white">{theme.feature1Text}</p>
                    )}
                  </div>
                )}

                {hasFeature2 && (
                  <div className="p-4 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 space-y-1">
                    <div className="w-8 h-8 rounded-lg bg-emerald-400/20 text-emerald-300 flex items-center justify-center">
                      <Sparkles size={17} />
                    </div>
                    {theme.feature2Label.trim() && (
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-200 pt-1">
                        {theme.feature2Label}
                      </p>
                    )}
                    {theme.feature2Text.trim() && (
                      <p className="text-xs font-extrabold text-white">{theme.feature2Text}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* AUTH CARD (LOGIN & REGISTRATION) */}
        <div
          className={`w-full max-w-md mx-auto shadow-2xl overflow-hidden transition-all animate-in zoom-in-95 duration-500 ${
            theme.showBrandShowcase ? 'lg:col-span-6' : 'col-span-1'
          } ${cardShake ? 'animate-card-shake' : ''}`}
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

          <div className="p-6 sm:p-8 space-y-5">
            {/* Brand Header inside Card */}
            <div className="text-center space-y-2.5">
              {theme.showBadge && theme.badgeText.trim() && (
                <div
                  className={`${
                    theme.showBrandShowcase ? 'lg:hidden' : ''
                  } inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/25 text-[9.5px] font-black uppercase tracking-widest text-indigo-500`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {theme.badgeText}
                </div>
              )}

              {theme.showLogoInCard &&
                (theme.logoType === 'image' && theme.logoUrl ? (
                  <img
                    src={theme.logoUrl}
                    alt={theme.logoText || 'Logo'}
                    className="h-12 mx-auto object-contain drop-shadow-xs"
                  />
                ) : theme.logoText.trim() ? (
                  <div
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-white font-black text-sm shadow-lg"
                    style={{
                      backgroundImage: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                    }}
                  >
                    {theme.logoBadgeText.trim() && (
                      <span className="px-1.5 py-0.5 rounded-lg bg-white/20 text-xs">
                        {theme.logoBadgeText.trim()}
                      </span>
                    )}
                    <span className="tracking-tight">{theme.logoText}</span>
                  </div>
                ) : null)}

              <div className="space-y-1">
                <h2
                  className="text-2xl font-black tracking-tight"
                  style={{ color: isDarkCard ? '#ffffff' : theme.inputTextColor }}
                >
                  {effectiveMode === 'login' ? theme.loginHeading : theme.regHeading}
                </h2>
                {(effectiveMode === 'login' ? theme.loginSub : theme.regSub) && (
                  <p
                    className="text-xs font-semibold leading-relaxed opacity-75"
                    style={{ color: isDarkCard ? '#cbd5e1' : theme.inputTextColor }}
                  >
                    {effectiveMode === 'login' ? theme.loginSub : theme.regSub}
                  </p>
                )}
              </div>
            </div>

            {/* Mode Switcher Pill (Only if Registration is enabled in Page Builder) */}
            {theme.allowRegistration && (
              <div
                className={`grid grid-cols-2 p-1 rounded-2xl border ${
                  isDarkCard
                    ? 'bg-slate-900/80 border-white/10'
                    : 'bg-slate-100/90 border-slate-200/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setToast(null);
                  }}
                  className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    effectiveMode === 'login'
                      ? 'text-white shadow-md'
                      : isDarkCard
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    effectiveMode === 'login'
                      ? {
                          backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                        }
                      : undefined
                  }
                >
                  {theme.loginTabLabel || 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setToast(null);
                  }}
                  className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    effectiveMode === 'register'
                      ? 'text-white shadow-md'
                      : isDarkCard
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  style={
                    effectiveMode === 'register'
                      ? {
                          backgroundImage: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                        }
                      : undefined
                  }
                >
                  {theme.registerTabLabel || 'Register Account'}
                </button>
              </div>
            )}

            {/* LOGIN FORM */}
            {effectiveMode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    className="block text-[10.5px] font-black uppercase tracking-wider mb-1.5 opacity-75"
                    style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45 pointer-events-none"
                      style={{ color: theme.inputTextColor }}
                    />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      disabled={isLoggingIn || loginSuccessRedirecting}
                      placeholder={theme.emailPlaceholder || 'name@organization.org'}
                      style={inputStyle}
                      className="w-full pl-10 pr-4 py-3 text-sm font-bold border border-slate-300/60 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-[10.5px] font-black uppercase tracking-wider mb-1.5 opacity-75"
                    style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45 pointer-events-none"
                      style={{ color: theme.inputTextColor }}
                    />
                    <input
                      type={showLoginPwd ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      disabled={isLoggingIn || loginSuccessRedirecting}
                      placeholder={theme.passwordPlaceholder || 'Enter your password'}
                      style={inputStyle}
                      className="w-full pl-10 pr-11 py-3 text-sm font-bold border border-slate-300/60 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 opacity-55 hover:opacity-100 cursor-pointer"
                      style={{ color: theme.inputTextColor }}
                      title={showLoginPwd ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoggingIn || loginSuccessRedirecting}
                  style={getButtonStyle()}
                  className="w-full py-3.5 px-5 text-white font-black text-sm tracking-wide shadow-lg hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-65 cursor-pointer"
                >
                  {loginSuccessRedirecting ? (
                    <>
                      <CheckCircle2 size={18} />
                      <span>Opening Dashboard...</span>
                    </>
                  ) : isLoggingIn ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Authenticating...</span>
                    </>
                  ) : (
                    <>
                      <span>{theme.loginButtonText || 'Sign In Securely'}</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>
            ) : (
              /* REGISTRATION FORM */
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                <div>
                  <label
                    className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                    style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                  >
                    Full Name *
                  </label>
                  <div className="relative">
                    <User
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45 pointer-events-none"
                      style={{ color: theme.inputTextColor }}
                    />
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Your full name"
                      style={inputStyle}
                      className="w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-bold border border-slate-300/60 focus:border-indigo-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                    style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                  >
                    Email Address *
                  </label>
                  <div className="relative">
                    <Mail
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45 pointer-events-none"
                      style={{ color: theme.inputTextColor }}
                    />
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder={theme.emailPlaceholder || 'name@organization.org'}
                      style={inputStyle}
                      className="w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-bold border border-slate-300/60 focus:border-indigo-500 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                      style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                    >
                      Phone
                    </label>
                    <div className="relative">
                      <Phone
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 opacity-45 pointer-events-none"
                        style={{ color: theme.inputTextColor }}
                      />
                      <input
                        type="text"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="017xxxxxxxx"
                        style={inputStyle}
                        className="w-full pl-9 pr-3 py-2.5 text-xs font-bold border border-slate-300/60 focus:border-indigo-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                      style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                    >
                      Designation
                    </label>
                    <div className="relative">
                      <Briefcase
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 opacity-45 pointer-events-none"
                        style={{ color: theme.inputTextColor }}
                      />
                      <input
                        type="text"
                        value={regDesignation}
                        onChange={(e) => setRegDesignation(e.target.value)}
                        placeholder="DP Focal / Officer"
                        style={inputStyle}
                        className="w-full pl-9 pr-3 py-2.5 text-xs font-bold border border-slate-300/60 focus:border-indigo-500 outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                    style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                  >
                    Requested Role *
                  </label>
                  <select
                    required
                    value={regRoleId}
                    onChange={(e) => setRegRoleId(e.target.value)}
                    style={inputStyle}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-bold border border-slate-300/60 focus:border-indigo-500 outline-none cursor-pointer"
                  >
                    {roles.length === 0 && <option value="">Loading roles...</option>}
                    {roles.map((r) => (
                      <option key={r.id} value={r.id} className="text-slate-900 bg-white">
                        {r.role_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                      style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                    >
                      Password (8+ chars) *
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Min 8 chars"
                        style={inputStyle}
                        className="w-full pl-3.5 pr-9 py-2.5 text-xs font-bold border border-slate-300/60 focus:border-indigo-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPwd((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-55 hover:opacity-100 cursor-pointer"
                        style={{ color: theme.inputTextColor }}
                      >
                        {showRegPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      className="block text-[10px] font-black uppercase tracking-wider mb-1 opacity-75"
                      style={{ color: isDarkCard ? '#e2e8f0' : theme.inputTextColor }}
                    >
                      Confirm Password *
                    </label>
                    <input
                      type={showRegPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      style={inputStyle}
                      className="w-full px-3.5 py-2.5 text-xs font-bold border border-slate-300/60 focus:border-indigo-500 outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isRegistering || roles.length === 0}
                  style={getButtonStyle()}
                  className="w-full py-3 px-5 text-white font-black text-sm tracking-wide shadow-lg hover:brightness-110 transition-all flex items-center justify-center gap-2 disabled:opacity-55 cursor-pointer mt-1"
                >
                  {isRegistering ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      <span>Submitting Request...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus size={16} />
                      <span>{theme.regButtonText || 'Submit Registration Request'}</span>
                    </>
                  )}
                </button>
              </form>
            )}

            {theme.footerText.trim() && (
              <p
                className="text-center text-[10.5px] font-semibold opacity-60 pt-2 border-t border-slate-400/20"
                style={{ color: isDarkCard ? '#94a3b8' : theme.inputTextColor }}
              >
                {theme.footerText}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}