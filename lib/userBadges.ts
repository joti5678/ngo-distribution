export type BadgeCategory =
  | 'Royal & Elite'
  | 'Operations & Field'
  | 'Logistics & Energy'
  | 'Neon & Cyber';

export type BadgeAnimationType =
  | 'prism'
  | 'flame'
  | 'cyber'
  | 'electric'
  | 'ocean'
  | 'aurora'
  | 'radar'
  | 'glint'
  | 'plasma'
  | 'emerald';

export type BadgeEmblemShape = 'crown' | 'shield' | 'hexagon' | 'circle' | 'squircle';

export type BadgeIconKey =
  | 'Crown'
  | 'ShieldCheck'
  | 'Zap'
  | 'KeyRound'
  | 'Award'
  | 'Compass'
  | 'MapPin'
  | 'Target'
  | 'ClipboardCheck'
  | 'Star'
  | 'Warehouse'
  | 'Flame'
  | 'Boxes'
  | 'Package'
  | 'Truck'
  | 'ShieldAlert'
  | 'Layers'
  | 'Scale'
  | 'Radar'
  | 'BarChart3'
  | 'CheckCircle2'
  | 'Activity'
  | 'UserCheck'
  | 'Sparkles';

export interface UserBadgeDefinition {
  key: string;
  /** Visual theme / emblem name (used only inside Badge Picker & logs — never forced as designation) */
  label: string;
  category: BadgeCategory;
  animationType: BadgeAnimationType;
  animationLabel: string;
  shape: BadgeEmblemShape;
  icon: BadgeIconKey;
  /** Animated outer gradient border */
  borderGradient: string;
  /** Avatar emblem background */
  avatarBg: string;
  /** Pill inner background */
  innerBg: string;
  /** Subtle user card surface tint */
  cardSurfaceClass: string;
  /** Text & icon color classes */
  textClass: string;
  iconClass: string;
  shimmer?: boolean;
  floatIcon?: boolean;
}

export const BADGE_CATEGORIES: BadgeCategory[] = [
  'Royal & Elite',
  'Operations & Field',
  'Logistics & Energy',
  'Neon & Cyber',
];

export const ANIMATION_BADGE_CLASS: Record<BadgeAnimationType, string> = {
  prism: 'ub-anim-prism',
  flame: 'ub-anim-flame',
  cyber: 'ub-anim-cyber',
  electric: 'ub-anim-electric',
  ocean: 'ub-anim-ocean',
  aurora: 'ub-anim-aurora',
  radar: 'ub-anim-radar',
  glint: 'ub-anim-glint',
  plasma: 'ub-anim-plasma',
  emerald: 'ub-anim-emerald',
};

export const ANIMATION_CARD_CLASS: Record<BadgeAnimationType, string> = {
  prism: 'ub-card-prism',
  flame: 'ub-card-flame',
  cyber: 'ub-card-cyber',
  electric: 'ub-card-electric',
  ocean: 'ub-card-ocean',
  aurora: 'ub-card-aurora',
  radar: 'ub-card-radar',
  glint: 'ub-card-glint',
  plasma: 'ub-card-plasma',
  emerald: 'ub-card-emerald',
};

export const USER_BADGES: UserBadgeDefinition[] = [
  // ==================== 1. ROYAL & ELITE (6) ====================
  {
    key: 'royal_crown',
    label: 'Royal Crown',
    category: 'Royal & Elite',
    animationType: 'prism',
    animationLabel: 'Prism Glow',
    shape: 'crown',
    icon: 'Crown',
    borderGradient: 'from-amber-400 via-fuchsia-500 to-cyan-400',
    avatarBg: 'bg-gradient-to-br from-slate-950 via-indigo-950 to-amber-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-amber-50/40 via-white to-fuchsia-50/30',
    textClass: 'text-amber-200',
    iconClass: 'text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]',
    shimmer: true,
    floatIcon: true,
  },
  {
    key: 'gold_medal',
    label: 'Golden Crest',
    category: 'Royal & Elite',
    animationType: 'glint',
    animationLabel: 'Metallic Glint',
    shape: 'shield',
    icon: 'Award',
    borderGradient: 'from-yellow-300 via-amber-500 to-orange-400',
    avatarBg: 'bg-gradient-to-br from-amber-950 via-slate-950 to-yellow-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-amber-950/90 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-amber-50/35 via-white to-yellow-50/30',
    textClass: 'text-amber-200',
    iconClass: 'text-yellow-300 drop-shadow-[0_0_5px_rgba(253,224,71,0.8)]',
    shimmer: true,
  },
  {
    key: 'starlight_emblem',
    label: 'Starlight Crest',
    category: 'Royal & Elite',
    animationType: 'aurora',
    animationLabel: 'Aurora Drift',
    shape: 'circle',
    icon: 'Star',
    borderGradient: 'from-violet-500 via-fuchsia-400 to-amber-300',
    avatarBg: 'bg-gradient-to-br from-violet-950 via-slate-950 to-fuchsia-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-violet-950 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-violet-50/35 via-white to-fuchsia-50/25',
    textClass: 'text-fuchsia-200',
    iconClass: 'text-amber-300',
    shimmer: true,
    floatIcon: true,
  },
  {
    key: 'sovereign_shield',
    label: 'Aegis Shield',
    category: 'Royal & Elite',
    animationType: 'electric',
    animationLabel: 'Electric Pulse',
    shape: 'shield',
    icon: 'ShieldCheck',
    borderGradient: 'from-indigo-500 via-cyan-400 to-blue-600',
    avatarBg: 'bg-gradient-to-br from-indigo-950 via-slate-950 to-cyan-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-indigo-50/35 via-white to-cyan-50/30',
    textClass: 'text-cyan-200',
    iconClass: 'text-cyan-300',
    shimmer: true,
  },
  {
    key: 'crimson_key',
    label: 'Crimson Vault',
    category: 'Royal & Elite',
    animationType: 'plasma',
    animationLabel: 'Plasma Beat',
    shape: 'hexagon',
    icon: 'KeyRound',
    borderGradient: 'from-rose-500 via-red-500 to-amber-400',
    avatarBg: 'bg-gradient-to-br from-rose-950 via-slate-950 to-red-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-rose-950 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-rose-50/30 via-white to-orange-50/25',
    textClass: 'text-rose-200',
    iconClass: 'text-rose-400',
    shimmer: true,
  },
  {
    key: 'aurora_spark',
    label: 'Aurora Spark',
    category: 'Royal & Elite',
    animationType: 'aurora',
    animationLabel: 'Aurora Drift',
    shape: 'squircle',
    icon: 'Sparkles',
    borderGradient: 'from-pink-500 via-purple-500 to-cyan-400',
    avatarBg: 'bg-gradient-to-br from-fuchsia-950 via-slate-950 to-indigo-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-pink-50/25 via-white to-indigo-50/25',
    textClass: 'text-pink-200',
    iconClass: 'text-pink-400',
    floatIcon: true,
  },

  // ==================== 2. OPERATIONS & FIELD (6) ====================
  {
    key: 'ocean_compass',
    label: 'Ocean Compass',
    category: 'Operations & Field',
    animationType: 'ocean',
    animationLabel: 'Ocean Wave',
    shape: 'circle',
    icon: 'Compass',
    borderGradient: 'from-sky-400 via-blue-500 to-cyan-300',
    avatarBg: 'bg-gradient-to-br from-sky-950 via-slate-950 to-blue-950',
    innerBg: 'bg-slate-900',
    cardSurfaceClass: 'bg-gradient-to-r from-sky-50/35 via-white to-cyan-50/30',
    textClass: 'text-sky-200',
    iconClass: 'text-sky-400',
    floatIcon: true,
  },
  {
    key: 'cobalt_pin',
    label: 'Field Beacon',
    category: 'Operations & Field',
    animationType: 'radar',
    animationLabel: 'Radar Ripple',
    shape: 'squircle',
    icon: 'MapPin',
    borderGradient: 'from-blue-500 via-cyan-400 to-indigo-500',
    avatarBg: 'bg-gradient-to-br from-blue-950 via-slate-950 to-indigo-950',
    innerBg: 'bg-slate-900',
    cardSurfaceClass: 'bg-gradient-to-r from-blue-50/30 via-white to-indigo-50/25',
    textClass: 'text-blue-200',
    iconClass: 'text-cyan-300',
  },
  {
    key: 'emerald_target',
    label: 'Precision Target',
    category: 'Operations & Field',
    animationType: 'radar',
    animationLabel: 'Radar Ripple',
    shape: 'circle',
    icon: 'Target',
    borderGradient: 'from-emerald-400 via-teal-400 to-cyan-400',
    avatarBg: 'bg-gradient-to-br from-emerald-950 via-slate-950 to-teal-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-emerald-50/35 via-white to-teal-50/25',
    textClass: 'text-emerald-200',
    iconClass: 'text-emerald-400',
  },
  {
    key: 'violet_clipboard',
    label: 'Manifest Crest',
    category: 'Operations & Field',
    animationType: 'cyber',
    animationLabel: 'Cyber Scan',
    shape: 'squircle',
    icon: 'ClipboardCheck',
    borderGradient: 'from-purple-500 via-indigo-400 to-fuchsia-500',
    avatarBg: 'bg-gradient-to-br from-purple-950 via-slate-950 to-indigo-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-purple-50/30 via-white to-indigo-50/25',
    textClass: 'text-violet-200',
    iconClass: 'text-violet-300',
    shimmer: true,
  },
  {
    key: 'mint_verified',
    label: 'Verified Seal',
    category: 'Operations & Field',
    animationType: 'emerald',
    animationLabel: 'Emerald Breath',
    shape: 'shield',
    icon: 'CheckCircle2',
    borderGradient: 'from-emerald-500 via-lime-400 to-teal-400',
    avatarBg: 'bg-gradient-to-br from-emerald-950 via-slate-950 to-green-950',
    innerBg: 'bg-slate-900',
    cardSurfaceClass: 'bg-gradient-to-r from-emerald-50/30 via-white to-lime-50/25',
    textClass: 'text-emerald-200',
    iconClass: 'text-lime-400',
  },
  {
    key: 'azure_check',
    label: 'Field Badge',
    category: 'Operations & Field',
    animationType: 'ocean',
    animationLabel: 'Ocean Wave',
    shape: 'squircle',
    icon: 'UserCheck',
    borderGradient: 'from-cyan-400 via-sky-500 to-indigo-400',
    avatarBg: 'bg-gradient-to-br from-cyan-950 via-slate-950 to-sky-950',
    innerBg: 'bg-slate-900',
    cardSurfaceClass: 'bg-gradient-to-r from-cyan-50/30 via-white to-sky-50/25',
    textClass: 'text-cyan-200',
    iconClass: 'text-sky-300',
  },

  // ==================== 3. LOGISTICS & ENERGY (6) ====================
  {
    key: 'inferno_flame',
    label: 'Inferno Flame',
    category: 'Logistics & Energy',
    animationType: 'flame',
    animationLabel: 'Flame Flicker',
    shape: 'hexagon',
    icon: 'Flame',
    borderGradient: 'from-orange-500 via-rose-500 to-amber-300',
    avatarBg: 'bg-gradient-to-br from-orange-950 via-slate-950 to-rose-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-orange-950 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-orange-50/35 via-white to-rose-50/30',
    textClass: 'text-orange-200',
    iconClass: 'text-orange-400 drop-shadow-[0_0_6px_rgba(251,146,60,0.85)]',
    shimmer: true,
    floatIcon: true,
  },
  {
    key: 'titanium_warehouse',
    label: 'Titanium Depot',
    category: 'Logistics & Energy',
    animationType: 'glint',
    animationLabel: 'Metallic Glint',
    shape: 'hexagon',
    icon: 'Warehouse',
    borderGradient: 'from-cyan-400 via-blue-500 to-emerald-400',
    avatarBg: 'bg-gradient-to-br from-cyan-950 via-slate-950 to-emerald-950',
    innerBg: 'bg-gradient-to-r from-slate-950 via-cyan-950 to-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-cyan-50/35 via-white to-emerald-50/25',
    textClass: 'text-cyan-200',
    iconClass: 'text-cyan-300',
    shimmer: true,
  },
  {
    key: 'jade_crates',
    label: 'Jade Relief Box',
    category: 'Logistics & Energy',
    animationType: 'emerald',
    animationLabel: 'Emerald Breath',
    shape: 'squircle',
    icon: 'Boxes',
    borderGradient: 'from-emerald-400 via-green-400 to-teal-500',
    avatarBg: 'bg-gradient-to-br from-emerald-950 via-slate-950 to-teal-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-emerald-50/30 via-white to-teal-50/25',
    textClass: 'text-emerald-200',
    iconClass: 'text-emerald-400',
  },
  {
    key: 'cobalt_cube',
    label: 'Cobalt Parcel',
    category: 'Logistics & Energy',
    animationType: 'ocean',
    animationLabel: 'Ocean Wave',
    shape: 'squircle',
    icon: 'Package',
    borderGradient: 'from-indigo-400 via-blue-500 to-sky-400',
    avatarBg: 'bg-gradient-to-br from-indigo-950 via-slate-950 to-blue-950',
    innerBg: 'bg-slate-900',
    cardSurfaceClass: 'bg-gradient-to-r from-indigo-50/30 via-white to-sky-50/25',
    textClass: 'text-indigo-200',
    iconClass: 'text-sky-400',
  },
  {
    key: 'turbo_fleet',
    label: 'Turbo Dispatch',
    category: 'Logistics & Energy',
    animationType: 'cyber',
    animationLabel: 'Cyber Scan',
    shape: 'hexagon',
    icon: 'Truck',
    borderGradient: 'from-cyan-500 via-sky-400 to-blue-600',
    avatarBg: 'bg-gradient-to-br from-sky-950 via-slate-950 to-blue-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-sky-50/30 via-white to-blue-50/25',
    textClass: 'text-sky-200',
    iconClass: 'text-cyan-400',
    shimmer: true,
  },
  {
    key: 'solar_buffer',
    label: 'Solar Buffer',
    category: 'Logistics & Energy',
    animationType: 'flame',
    animationLabel: 'Flame Flicker',
    shape: 'shield',
    icon: 'ShieldAlert',
    borderGradient: 'from-yellow-400 via-orange-500 to-rose-500',
    avatarBg: 'bg-gradient-to-br from-amber-950 via-slate-950 to-orange-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-amber-50/35 via-white to-orange-50/25',
    textClass: 'text-amber-200',
    iconClass: 'text-yellow-400',
  },

  // ==================== 4. NEON & CYBER (6) ====================
  {
    key: 'neon_bolt',
    label: 'Electric Bolt',
    category: 'Neon & Cyber',
    animationType: 'electric',
    animationLabel: 'Electric Flash',
    shape: 'hexagon',
    icon: 'Zap',
    borderGradient: 'from-violet-500 via-cyan-400 to-pink-500',
    avatarBg: 'bg-gradient-to-br from-violet-950 via-slate-950 to-cyan-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-violet-50/30 via-white to-cyan-50/30',
    textClass: 'text-cyan-200',
    iconClass: 'text-yellow-300 drop-shadow-[0_0_6px_rgba(253,224,71,0.85)]',
    shimmer: true,
    floatIcon: true,
  },
  {
    key: 'cyber_radar',
    label: 'Cyber Radar',
    category: 'Neon & Cyber',
    animationType: 'radar',
    animationLabel: 'Radar Ripple',
    shape: 'circle',
    icon: 'Radar',
    borderGradient: 'from-cyan-400 via-emerald-400 to-teal-500',
    avatarBg: 'bg-gradient-to-br from-teal-950 via-slate-950 to-emerald-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-teal-50/35 via-white to-emerald-50/25',
    textClass: 'text-teal-200',
    iconClass: 'text-emerald-400',
    shimmer: true,
  },
  {
    key: 'prism_scale',
    label: 'Prism Balance',
    category: 'Neon & Cyber',
    animationType: 'prism',
    animationLabel: 'Prism Glow',
    shape: 'shield',
    icon: 'Scale',
    borderGradient: 'from-emerald-400 via-violet-500 to-cyan-400',
    avatarBg: 'bg-gradient-to-br from-indigo-950 via-slate-950 to-emerald-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-emerald-50/30 via-white to-violet-50/25',
    textClass: 'text-emerald-200',
    iconClass: 'text-cyan-300',
    shimmer: true,
  },
  {
    key: 'bi_matrix',
    label: 'Neon Analytics',
    category: 'Neon & Cyber',
    animationType: 'cyber',
    animationLabel: 'Cyber Scan',
    shape: 'squircle',
    icon: 'BarChart3',
    borderGradient: 'from-indigo-500 via-sky-400 to-blue-600',
    avatarBg: 'bg-gradient-to-br from-indigo-950 via-slate-950 to-sky-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-indigo-50/30 via-white to-sky-50/25',
    textClass: 'text-sky-200',
    iconClass: 'text-sky-400',
    shimmer: true,
  },
  {
    key: 'plasma_pulse',
    label: 'Plasma Pulse',
    category: 'Neon & Cyber',
    animationType: 'plasma',
    animationLabel: 'Plasma Beat',
    shape: 'circle',
    icon: 'Activity',
    borderGradient: 'from-rose-500 via-pink-500 to-orange-400',
    avatarBg: 'bg-gradient-to-br from-rose-950 via-slate-950 to-pink-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-rose-50/35 via-white to-pink-50/25',
    textClass: 'text-rose-200',
    iconClass: 'text-pink-400',
    floatIcon: true,
  },
  {
    key: 'quantum_layers',
    label: 'Quantum Stack',
    category: 'Neon & Cyber',
    animationType: 'glint',
    animationLabel: 'Metallic Glint',
    shape: 'hexagon',
    icon: 'Layers',
    borderGradient: 'from-teal-400 via-cyan-400 to-indigo-500',
    avatarBg: 'bg-gradient-to-br from-slate-950 via-teal-950 to-indigo-950',
    innerBg: 'bg-slate-950',
    cardSurfaceClass: 'bg-gradient-to-r from-teal-50/30 via-white to-indigo-50/25',
    textClass: 'text-teal-200',
    iconClass: 'text-cyan-300',
    shimmer: true,
  },
];

// Backward-compatible map for any previously saved DB keys
const LEGACY_KEY_ALIAS: Record<string, string> = {
  super_admin_sovereign: 'royal_crown',
  system_admin: 'sovereign_shield',
  platform_architect: 'neon_bolt',
  security_guardian: 'crimson_key',
  distribution_manager: 'gold_medal',
  camp_ops_lead: 'ocean_compass',
  distribution_officer: 'cobalt_pin',
  dp_focal: 'emerald_target',
  manifest_controller: 'violet_clipboard',
  field_supervisor: 'starlight_emblem',
  warehouse_master: 'titanium_warehouse',
  lpg_specialist: 'inferno_flame',
  nfi_coordinator: 'jade_crates',
  stock_keeper: 'cobalt_cube',
  dispatch_commander: 'turbo_fleet',
  contingency_lead: 'solar_buffer',
  inventory_guardian: 'quantum_layers',
  reconciliation_pro: 'prism_scale',
  cuboid_auditor: 'cyber_radar',
  data_analyst: 'bi_matrix',
  quality_inspector: 'mint_verified',
  rapid_response: 'plasma_pulse',
  verification_officer: 'azure_check',
  operations_member: 'aurora_spark',
};

export const USER_BADGE_MAP: Record<string, UserBadgeDefinition> = Object.fromEntries(
  USER_BADGES.map((b) => [b.key, b])
);

export function getBadgeByKey(key?: string | null): UserBadgeDefinition | null {
  if (!key) return null;
  const clean = String(key).trim();
  if (USER_BADGE_MAP[clean]) return USER_BADGE_MAP[clean];
  const mapped = LEGACY_KEY_ALIAS[clean];
  return mapped ? USER_BADGE_MAP[mapped] || null : null;
}

/** Smart visual theme default when a user has no custom badge_key chosen yet */
export function getDefaultBadgeForRole(roleName?: string | null): UserBadgeDefinition {
  const up = String(roleName || '').trim().toUpperCase();
  if (up.includes('SUPER ADMIN')) return USER_BADGE_MAP.royal_crown;
  if (up === 'ADMIN' || up.includes('WEB ADMIN')) return USER_BADGE_MAP.sovereign_shield;
  if (up.includes('WAREHOUSE') && (up.includes('MANAGER') || up.includes('LEAD'))) {
    return USER_BADGE_MAP.titanium_warehouse;
  }
  if (up.includes('WAREHOUSE') || up.includes('STOCK')) return USER_BADGE_MAP.cobalt_cube;
  if (up.includes('MANAGER')) return USER_BADGE_MAP.gold_medal;
  if (up.includes('LPG')) return USER_BADGE_MAP.inferno_flame;
  if (up.includes('NFI') || up.includes('CRI')) return USER_BADGE_MAP.jade_crates;
  if (up.includes('AUDIT') || up.includes('RECONCIL')) return USER_BADGE_MAP.prism_scale;
  if (up.includes('REPORT') || up.includes('ANALYST') || up.includes('VIEWER')) {
    return USER_BADGE_MAP.bi_matrix;
  }
  if (up.includes('SUPERVISOR')) return USER_BADGE_MAP.starlight_emblem;
  if (up.includes('FOCAL')) return USER_BADGE_MAP.emerald_target;
  if (up.includes('OFFICER')) return USER_BADGE_MAP.cobalt_pin;
  return USER_BADGE_MAP.aurora_spark;
}

export function resolveUserBadge(
  badgeKey?: string | null,
  roleName?: string | null
): UserBadgeDefinition {
  return getBadgeByKey(badgeKey) || getDefaultBadgeForRole(roleName);
}

/** EVERY badge gets its own unique animated outer card border & surface tint */
export function getUserCardAccent(badge: UserBadgeDefinition): {
  frameClass: string;
  surfaceClass: string;
  badgeAnimClass: string;
} {
  const cardAnim = ANIMATION_CARD_CLASS[badge.animationType];
  const badgeAnim = ANIMATION_BADGE_CLASS[badge.animationType];
  const borderPad = badge.key === 'royal_crown' ? 'p-[2px]' : 'p-[1.5px]';

  return {
    frameClass: `bg-gradient-to-r ${badge.borderGradient} ${cardAnim} ${borderPad} rounded-2xl shadow-sm`,
    surfaceClass: badge.cardSurfaceClass,
    badgeAnimClass: badgeAnim,
  };
}