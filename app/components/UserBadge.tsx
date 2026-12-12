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
  Edit3,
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
  ANIMATION_BADGE_CLASS,
  BADGE_CATEGORIES,
  BadgeCategory,
  BadgeIconKey,
  USER_BADGES,
  UserBadgeDefinition,
  getDefaultBadgeForRole,
  getUserCardAccent,
  resolveUserBadge,
} from '@/lib/userBadges';

export function renderBadgeIcon(icon: BadgeIconKey, size = 16) {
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

function getAvatarShapeRadius(shape: UserBadgeDefinition['shape']): {
  outer: string;
  inner: string;
} {
  switch (shape) {
    case 'circle':
      return { outer: 'rounded-full', inner: 'rounded-full' };
    case 'shield':
      return {
        outer: 'rounded-t-xl rounded-b-[18px]',
        inner: 'rounded-t-[10px] rounded-b-[16px]',
      };
    case 'crown':
      return { outer: 'rounded-2xl', inner: 'rounded-[14px]' };
    case 'hexagon':
      return { outer: 'rounded-xl', inner: 'rounded-[10px]' };
    default:
      return { outer: 'rounded-xl', inner: 'rounded-[10px]' };
  }
}

// =========================================================================
// 0. BLINKING ONLINE (GREEN) / OFFLINE (RED) STATUS LIGHT
// =========================================================================
export function OnlineStatusLight({
  online,
  size = 'sm',
  className = '',
}: {
  online: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const dims = {
    xs: 'w-2 h-2',
    sm: 'w-2.5 h-2.5',
    md: 'w-3 h-3',
  }[size];

  return (
    <span
      className={`relative inline-flex shrink-0 ${dims} ${className}`}
      title={online ? 'Online' : 'Offline'}
    >
      <span
        className={`absolute inline-flex h-full w-full rounded-full opacity-80 animate-ping ${
          online ? 'bg-emerald-400' : 'bg-rose-500'
        }`}
        style={{ animationDuration: online ? '1.25s' : '1.85s' }}
      />
      <span
        className={`relative inline-flex rounded-full h-full w-full ${
          online
            ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.95)]'
            : 'bg-rose-600 shadow-[0_0_8px_rgba(225,29,72,0.9)]'
        }`}
      />
    </span>
  );
}

// =========================================================================
// 1. ANIMATED BADGE AVATAR (With Blinking Green/Red Online Indicator)
// =========================================================================
export function UserBadgeAvatar({
  badgeKey,
  roleName,
  size = 'md',
  online,
  onClick,
  title,
  className = '',
}: {
  badgeKey?: string | null;
  roleName?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
}) {
  const badge = resolveUserBadge(badgeKey, roleName);
  const animCls = ANIMATION_BADGE_CLASS[badge.animationType];
  const radius = getAvatarShapeRadius(badge.shape);

  const dims = {
    sm: { box: 'w-9 h-9', pad: 'p-[2px]', icon: 16, lightSize: 'xs' as const },
    md: { box: 'w-11 h-11', pad: 'p-[2px]', icon: 20, lightSize: 'sm' as const },
    lg: { box: 'w-14 h-14', pad: 'p-[2.5px]', icon: 26, lightSize: 'sm' as const },
    xl: { box: 'w-20 h-20', pad: 'p-[3px]', icon: 36, lightSize: 'md' as const },
  }[size];

  const emblem = (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      <span
        className={`inline-flex bg-gradient-to-br ${badge.borderGradient} ${animCls} ${dims.pad} ${radius.outer} transition-transform ${
          onClick ? 'hover:scale-105 active:scale-95 cursor-pointer' : ''
        }`}
      >
        <span
          className={`relative overflow-hidden ${dims.box} ${radius.inner} ${badge.avatarBg} flex items-center justify-center`}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/15 to-transparent"
          />
          {badge.shimmer && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent ub-shimmer-sweep"
            />
          )}
          <span
            className={`relative z-10 ${badge.iconClass} ${
              badge.floatIcon ? 'ub-icon-float' : ''
            }`}
          >
            {renderBadgeIcon(badge.icon, dims.icon)}
          </span>
        </span>
      </span>

      {typeof online === 'boolean' && (
        <span
          className="absolute -bottom-0.5 -right-0.5 z-20 rounded-full bg-white p-[2px] shadow-sm flex items-center justify-center"
          title={online ? 'Online' : 'Offline'}
        >
          <OnlineStatusLight online={online} size={dims.lightSize} />
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `${badge.label} (${badge.animationLabel}) — Click to customize badge`}
        className="inline-flex bg-transparent border-0 p-0 focus:outline-none shrink-0"
      >
        {emblem}
      </button>
    );
  }

  return (
    <span
      title={title || `${badge.label} (${badge.animationLabel})`}
      className="inline-flex shrink-0"
    >
      {emblem}
    </span>
  );
}

// =========================================================================
// 2. THEMED DESIGNATION PILL OR ICON-ONLY BADGE
// =========================================================================
export function UserBadge({
  badgeKey,
  roleName,
  label,
  iconOnly = false,
  size = 'sm',
  onClick,
  title,
  className = '',
}: {
  badgeKey?: string | null;
  roleName?: string | null;
  label?: string | null;
  iconOnly?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  onClick?: () => void;
  title?: string;
  className?: string;
}) {
  const badge = resolveUserBadge(badgeKey, roleName);
  const animCls = ANIMATION_BADGE_CLASS[badge.animationType];
  const displayLabel = String(label || '').trim();
  const isIconOnly = iconOnly || !displayLabel;

  const sizeStyles = {
    xs: {
      outer: 'p-[1.5px] rounded-full',
      inner: isIconOnly ? 'p-1' : 'px-2 py-0.5 gap-1 text-[9.5px]',
      icon: 11,
    },
    sm: {
      outer: 'p-[1.5px] rounded-full',
      inner: isIconOnly ? 'p-1.5' : 'px-2.5 py-0.5 gap-1.5 text-[10.5px]',
      icon: 12,
    },
    md: {
      outer: 'p-[2px] rounded-xl',
      inner: isIconOnly ? 'p-2' : 'px-3 py-1 gap-1.5 text-xs',
      icon: 14,
    },
    lg: {
      outer: 'p-[2px] rounded-2xl',
      inner: isIconOnly ? 'p-2.5' : 'px-4 py-1.5 gap-2 text-sm',
      icon: 16,
    },
  }[size];

  const content = (
    <span
      className={`inline-flex bg-gradient-to-r ${badge.borderGradient} ${animCls} ${sizeStyles.outer} select-none ${
        onClick ? 'hover:scale-[1.04] active:scale-[0.98] transition-transform cursor-pointer' : ''
      } ${className}`}
    >
      <span
        className={`relative overflow-hidden inline-flex items-center font-black tracking-wide rounded-[inherit] ${badge.innerBg} ${sizeStyles.inner}`}
      >
        {badge.shimmer && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent ub-shimmer-sweep"
          />
        )}
        <span className={`shrink-0 ${badge.iconClass}`}>
          {renderBadgeIcon(badge.icon, sizeStyles.icon)}
        </span>
        {!isIconOnly && (
          <span className={`whitespace-nowrap ${badge.textClass}`}>{displayLabel}</span>
        )}
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `Theme: ${badge.label} (${badge.animationLabel}) — Click to edit`}
        className="inline-flex bg-transparent border-0 p-0 focus:outline-none"
      >
        {content}
      </button>
    );
  }

  return (
    <span title={title || `Theme: ${badge.label} (${badge.animationLabel})`} className="inline-flex">
      {content}
    </span>
  );
}

// =========================================================================
// 3. INTERACTIVE BADGE AVATAR, THEME & EDITABLE DESIGNATION STUDIO MODAL
// =========================================================================
export function UserBadgePickerModal({
  open,
  userName,
  userEmail,
  designation,
  roleName,
  currentBadgeKey,
  online = false,
  saving = false,
  onClose,
  onSave,
}: {
  open: boolean;
  userName: string;
  userEmail?: string;
  designation?: string | null;
  roleName?: string | null;
  currentBadgeKey?: string | null;
  online?: boolean;
  saving?: boolean;
  onClose: () => void;
  onSave: (result: { badgeKey: string | null; designation: string }) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(currentBadgeKey || null);
  const [editedDesignation, setEditedDesignation] = useState<string>(String(designation || ''));
  const [category, setCategory] = useState<'ALL' | BadgeCategory>('ALL');
  const [search, setSearch] = useState('');

  React.useEffect(() => {
    if (open) {
      setSelectedKey(currentBadgeKey || null);
      setEditedDesignation(String(designation || ''));
      setCategory('ALL');
      setSearch('');
    }
  }, [open, currentBadgeKey, designation]);

  const roleDefaultBadge = useMemo(() => getDefaultBadgeForRole(roleName), [roleName]);
  const previewBadge: UserBadgeDefinition = useMemo(
    () => resolveUserBadge(selectedKey, roleName),
    [selectedKey, roleName]
  );
  const previewAccent = useMemo(() => getUserCardAccent(previewBadge), [previewBadge]);

  const filteredBadges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return USER_BADGES.filter((b) => {
      if (category !== 'ALL' && b.category !== category) return false;
      if (!q) return true;
      return (
        b.label.toLowerCase().includes(q) ||
        b.animationLabel.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  if (!open) return null;

  const trimmedDesignation = editedDesignation.trim();
  const originalDesignation = String(designation || '').trim();

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Live Preview + Editable Designation Input */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                <Sparkles size={18} />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-black truncate">
                  Badge Avatar &amp; Designation Studio ({USER_BADGES.length} Themes)
                </h3>
                <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                  Customize the animated emblem avatar, card theme &amp; designation label together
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

          {/* Live Preview Banner + Inline Editable Designation */}
          <div className={previewAccent.frameClass}>
            <div className="rounded-[14px] bg-slate-950/95 px-4 py-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserBadgeAvatar
                    badgeKey={previewBadge.key}
                    roleName={roleName}
                    size="md"
                    online={online}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-white text-sm truncate">{userName}</p>
                      {trimmedDesignation ? (
                        <UserBadge
                          badgeKey={previewBadge.key}
                          roleName={roleName}
                          label={trimmedDesignation}
                          size="sm"
                        />
                      ) : (
                        <UserBadge
                          badgeKey={previewBadge.key}
                          roleName={roleName}
                          iconOnly
                          size="sm"
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-semibold truncate mt-0.5">
                      Theme: <strong className="text-cyan-300">{previewBadge.label}</strong> •
                      Animation:{' '}
                      <strong className="text-amber-300">{previewBadge.animationLabel}</strong>
                      {userEmail ? ` • ${userEmail}` : ''}
                    </p>
                  </div>
                </div>

                {selectedKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedKey(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-bold cursor-pointer"
                    title={`Reset theme to Role Default (${roleDefaultBadge.label})`}
                  >
                    <RotateCcw size={12} />
                    <span>Default Theme</span>
                  </button>
                )}
              </div>

              {/* Editable Designation Field (Default = User's Designation) */}
              <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-[10.5px] font-black uppercase tracking-wider text-cyan-300 inline-flex items-center gap-1.5 shrink-0">
                  <Edit3 size={12} />
                  <span>Designation Label:</span>
                </label>
                <div className="flex-1 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={editedDesignation}
                    onChange={(e) => setEditedDesignation(e.target.value)}
                    placeholder="Type designation (e.g. DP Manager, Camp Focal, WH Officer)..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 text-xs font-bold text-white placeholder:text-slate-500 outline-none"
                  />
                  {roleName && trimmedDesignation !== roleName && (
                    <button
                      type="button"
                      onClick={() => setEditedDesignation(roleName)}
                      className="px-2.5 py-1.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/40 text-indigo-200 text-[10.5px] font-extrabold cursor-pointer whitespace-nowrap"
                      title={`Fill with user's role name "${roleName}"`}
                    >
                      Use Role ({roleName})
                    </button>
                  )}
                  {trimmedDesignation !== originalDesignation && (
                    <button
                      type="button"
                      onClick={() => setEditedDesignation(originalDesignation)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 text-[10.5px] font-bold cursor-pointer"
                    >
                      Revert
                    </button>
                  )}
                </div>
              </div>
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
              placeholder="Search theme or animation..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* 24 Animated Emblem Gallery */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-100/70 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredBadges.map((b) => {
              const isSelected = previewBadge.key === b.key;
              const isDefault = roleDefaultBadge.key === b.key;

              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setSelectedKey(b.key)}
                  className={`text-left p-3 rounded-2xl border-2 transition-all flex items-center gap-3 cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/90 border-indigo-600 shadow-md ring-2 ring-indigo-500/20'
                      : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                  }`}
                >
                  <UserBadgeAvatar badgeKey={b.key} size="md" />

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="font-black text-slate-900 text-xs truncate">{b.label}</p>
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                          <Check size={11} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[9.5px] font-black px-2 py-0.2 rounded-full bg-slate-900 text-cyan-300">
                        ✦ {b.animationLabel}
                      </span>
                      {isDefault && (
                        <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-[9.5px] font-bold text-slate-400 uppercase truncate">
                      {b.category}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-500">
            Theme: <strong className="text-slate-900">{previewBadge.label}</strong>
            {trimmedDesignation ? (
              <>
                {' '}
                • Designation: <strong className="text-indigo-700">{trimmedDesignation}</strong>
              </>
            ) : null}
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
              onClick={() =>
                onSave({ badgeKey: selectedKey, designation: trimmedDesignation })
              }
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{saving ? 'Saving...' : 'Save Badge & Designation'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}