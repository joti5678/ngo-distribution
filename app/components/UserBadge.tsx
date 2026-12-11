'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Crown,
  Flame,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Package,
  Radar,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Truck,
  UserCheck,
  Warehouse,
  X,
  Zap,
} from 'lucide-react';
import {
  BADGE_CATEGORIES,
  BadgeCategory,
  BadgeIconKey,
  USER_BADGES,
  UserBadgeDefinition,
  getDefaultBadgeForRole,
  resolveUserBadge,
} from '@/lib/userBadges';

export function renderBadgeIcon(icon: BadgeIconKey, size = 13) {
  switch (icon) {
    case 'Crown':
      return <Crown size={size} />;
    case 'ShieldCheck':
      return <ShieldCheck size={size} />;
    case 'Zap':
      return <Zap size={size} />;
    case 'KeyRound':
      return <KeyRound size={size} />;
    case 'Award':
      return <Award size={size} />;
    case 'Compass':
      return <Compass size={size} />;
    case 'MapPin':
      return <MapPin size={size} />;
    case 'Target':
      return <Target size={size} />;
    case 'ClipboardCheck':
      return <ClipboardCheck size={size} />;
    case 'Star':
      return <Star size={size} />;
    case 'Warehouse':
      return <Warehouse size={size} />;
    case 'Flame':
      return <Flame size={size} />;
    case 'Boxes':
      return <Boxes size={size} />;
    case 'Package':
      return <Package size={size} />;
    case 'Truck':
      return <Truck size={size} />;
    case 'ShieldAlert':
      return <ShieldAlert size={size} />;
    case 'Layers':
      return <Layers size={size} />;
    case 'Scale':
      return <Scale size={size} />;
    case 'Radar':
      return <Radar size={size} />;
    case 'BarChart3':
      return <BarChart3 size={size} />;
    case 'CheckCircle2':
      return <CheckCircle2 size={size} />;
    case 'Activity':
      return <Activity size={size} />;
    case 'UserCheck':
      return <UserCheck size={size} />;
    default:
      return <Sparkles size={size} />;
  }
}

export interface UserBadgeProps {
  badgeKey?: string | null;
  roleName?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showTier?: boolean;
  compactLabel?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
}

/**
 * Reusable Sporty Animated User Badge
 * Ready for User Management, Profile Page, Header, and Sidebar.
 */
export function UserBadge({
  badgeKey,
  roleName,
  size = 'sm',
  showTier = false,
  compactLabel = false,
  onClick,
  title,
  className = '',
}: UserBadgeProps) {
  const badge = resolveUserBadge(badgeKey, roleName);

  const sizeStyles = {
    xs: {
      outer: 'p-[1.5px] rounded-full',
      inner: 'px-2 py-0.5 gap-1 text-[9.5px]',
      icon: 10,
      tier: 'text-[8px] px-1 py-0',
    },
    sm: {
      outer: 'p-[1.5px] rounded-full',
      inner: 'px-2.5 py-0.5 gap-1.5 text-[10.5px]',
      icon: 12,
      tier: 'text-[8px] px-1.5 py-0.2',
    },
    md: {
      outer: 'p-[2px] rounded-xl',
      inner: 'px-3 py-1 gap-1.5 text-xs',
      icon: 14,
      tier: 'text-[9px] px-1.5 py-0.5',
    },
    lg: {
      outer: 'p-[2px] rounded-2xl',
      inner: 'px-4 py-1.5 gap-2 text-sm',
      icon: 16,
      tier: 'text-[9.5px] px-2 py-0.5',
    },
  }[size];

  const animClass =
    badge.animated === 'fast'
      ? 'badge-flow-fast'
      : badge.animated === 'smooth'
      ? 'badge-flow-border'
      : '';

  const content = (
    <span
      className={`inline-flex bg-gradient-to-r ${badge.borderGradient} ${animClass} ${
        badge.mythicGlow ? 'badge-mythic-glow' : ''
      } ${sizeStyles.outer} shadow-sm select-none ${
        onClick ? 'hover:scale-[1.04] active:scale-[0.98] transition-transform cursor-pointer' : ''
      } ${className}`}
    >
      <span
        className={`relative overflow-hidden inline-flex items-center font-black tracking-wide rounded-[inherit] ${badge.innerBg} ${sizeStyles.inner}`}
      >
        {badge.shimmer && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent badge-shimmer-bar"
          />
        )}
        <span className={`shrink-0 ${badge.iconClass}`}>
          {renderBadgeIcon(badge.icon, sizeStyles.icon)}
        </span>
        <span className={`whitespace-nowrap ${badge.textClass}`}>
          {compactLabel ? badge.shortLabel : badge.label}
        </span>
        {showTier && (
          <span
            className={`rounded-full font-black uppercase tracking-wider bg-white/15 text-white/90 border border-white/15 ${sizeStyles.tier}`}
          >
            {badge.tier}
          </span>
        )}
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `${badge.label} — ${badge.tagline} (Click to customize badge)`}
        className="inline-flex bg-transparent border-0 p-0 focus:outline-none"
      >
        {content}
      </button>
    );
  }

  return (
    <span title={title || `${badge.label} — ${badge.tagline}`} className="inline-flex">
      {content}
    </span>
  );
}

// =========================================================================
// INTERACTIVE SPORTY BADGE STUDIO PICKER MODAL (24 PREDEFINED BADGES)
// =========================================================================
export function UserBadgePickerModal({
  open,
  userName,
  userEmail,
  roleName,
  currentBadgeKey,
  saving = false,
  onClose,
  onSave,
}: {
  open: boolean;
  userName: string;
  userEmail?: string;
  roleName?: string | null;
  currentBadgeKey?: string | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (badgeKey: string | null) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(currentBadgeKey || null);
  const [category, setCategory] = useState<'ALL' | BadgeCategory>('ALL');
  const [search, setSearch] = useState('');

  React.useEffect(() => {
    if (open) {
      setSelectedKey(currentBadgeKey || null);
      setCategory('ALL');
      setSearch('');
    }
  }, [open, currentBadgeKey]);

  const roleDefaultBadge = useMemo(() => getDefaultBadgeForRole(roleName), [roleName]);
  const previewBadge: UserBadgeDefinition = useMemo(
    () => resolveUserBadge(selectedKey, roleName),
    [selectedKey, roleName]
  );

  const filteredBadges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return USER_BADGES.filter((b) => {
      if (category !== 'ALL' && b.category !== category) return false;
      if (!q) return true;
      return (
        b.label.toLowerCase().includes(q) ||
        b.tagline.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.tier.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  if (!open) return null;

  const userInitial = (userName || userEmail || 'U').charAt(0).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Live Animated Preview Banner */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white space-y-3.5 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                <Sparkles size={18} />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-black truncate">
                  Sporty Badge Studio ({USER_BADGES.length} Badges)
                </h3>
                <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                  Choose a custom animated identity badge for Users Panel &amp; Profile Page
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Live Preview Card */}
          <div
            className={`p-[2px] rounded-2xl bg-gradient-to-r ${previewBadge.borderGradient} badge-flow-fast`}
          >
            <div className="rounded-[14px] bg-slate-950/95 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`p-[2px] rounded-xl bg-gradient-to-br ${previewBadge.borderGradient} badge-flow-border shrink-0`}
                >
                  <div className="w-10 h-10 rounded-[10px] bg-slate-900 text-white font-black text-sm flex items-center justify-center">
                    {userInitial}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-black text-white text-sm truncate">{userName}</p>
                    <UserBadge
                      badgeKey={previewBadge.key}
                      roleName={roleName}
                      size="sm"
                      showTier
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 font-semibold truncate mt-0.5">
                    {previewBadge.tagline} • Role: {roleName || 'User'}
                    {!selectedKey ? ' (Auto-matched from Role)' : ''}
                  </p>
                </div>
              </div>

              {selectedKey && (
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-bold cursor-pointer"
                  title={`Reset to Role Default (${roleDefaultBadge.label})`}
                >
                  <RotateCcw size={12} />
                  <span>Auto by Role</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Category Filter Tabs & Search */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...BADGE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition cursor-pointer ${
                  category === cat
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-800'
                }`}
              >
                {cat === 'ALL' ? `All (${USER_BADGES.length})` : cat}
              </button>
            ))}
          </div>

          <div className="relative sm:w-52">
            <Search
              size={13}
              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search badge..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Badge Gallery Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-100/70 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredBadges.map((b) => {
              const isSelected = previewBadge.key === b.key;
              const isRoleDefault = roleDefaultBadge.key === b.key;

              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setSelectedKey(b.key)}
                  className={`text-left p-3.5 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/90 border-indigo-600 shadow-md ring-2 ring-indigo-500/20'
                      : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <UserBadge badgeKey={b.key} size="sm" showTier />
                    {isSelected && (
                      <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-slate-600 leading-snug">
                      {b.tagline}
                    </p>
                    <div className="flex items-center justify-between text-[9.5px] font-extrabold">
                      <span className="text-slate-400 uppercase">{b.category}</span>
                      {isRoleDefault && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                          Role Default
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-500">
            Selected: <strong className="text-slate-900">{previewBadge.label}</strong> (
            {previewBadge.tier})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave(selectedKey)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{saving ? 'Saving Badge...' : 'Apply Badge'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}