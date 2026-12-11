export type BadgeCategory =
  | 'Command & Admin'
  | 'Distribution Ops'
  | 'Warehouse & Stock'
  | 'Audit & Field';

export type BadgeTier = 'MYTHIC' | 'LEGENDARY' | 'EPIC' | 'RARE' | 'PRO';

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
  label: string;
  shortLabel: string;
  tagline: string;
  category: BadgeCategory;
  tier: BadgeTier;
  icon: BadgeIconKey;
  /** Animated outer gradient border */
  borderGradient: string;
  /** Inner pill background */
  innerBg: string;
  /** Text & icon highlight classes */
  textClass: string;
  iconClass: string;
  /** Glow & animation intensity */
  animated: 'fast' | 'smooth' | 'subtle';
  shimmer?: boolean;
  mythicGlow?: boolean;
}

export const BADGE_CATEGORIES: BadgeCategory[] = [
  'Command & Admin',
  'Distribution Ops',
  'Warehouse & Stock',
  'Audit & Field',
];

export const USER_BADGES: UserBadgeDefinition[] = [
  // ==================== 1. COMMAND & ADMIN (4) ====================
  {
    key: 'super_admin_sovereign',
    label: 'Supreme Admin',
    shortLabel: 'Supreme Admin',
    tagline: 'System Founder & Root Commander',
    category: 'Command & Admin',
    tier: 'MYTHIC',
    icon: 'Crown',
    borderGradient:
      'from-amber-400 via-fuchsia-500 via-50% to-cyan-400',
    innerBg: 'bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950',
    textClass: 'text-amber-200',
    iconClass: 'text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.85)]',
    animated: 'fast',
    shimmer: true,
    mythicGlow: true,
  },
  {
    key: 'system_admin',
    label: 'System Admin',
    shortLabel: 'Admin',
    tagline: 'Core Operations & Access Administrator',
    category: 'Command & Admin',
    tier: 'LEGENDARY',
    icon: 'ShieldCheck',
    borderGradient: 'from-indigo-500 via-cyan-400 to-violet-500',
    innerBg: 'bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950',
    textClass: 'text-cyan-200',
    iconClass: 'text-cyan-400',
    animated: 'fast',
    shimmer: true,
  },
  {
    key: 'platform_architect',
    label: 'Platform Architect',
    shortLabel: 'Architect',
    tagline: 'Automation & Workflow Builder',
    category: 'Command & Admin',
    tier: 'LEGENDARY',
    icon: 'Zap',
    borderGradient: 'from-violet-500 via-pink-500 to-amber-400',
    innerBg: 'bg-slate-950',
    textClass: 'text-fuchsia-200',
    iconClass: 'text-pink-400',
    animated: 'fast',
    shimmer: true,
  },
  {
    key: 'security_guardian',
    label: 'Security Guardian',
    shortLabel: 'Security',
    tagline: 'RBAC & Forensic Audit Shield',
    category: 'Command & Admin',
    tier: 'EPIC',
    icon: 'KeyRound',
    borderGradient: 'from-rose-500 via-orange-400 to-red-600',
    innerBg: 'bg-slate-950',
    textClass: 'text-rose-200',
    iconClass: 'text-rose-400',
    animated: 'smooth',
    shimmer: true,
  },

  // ==================== 2. DISTRIBUTION OPS (6) ====================
  {
    key: 'distribution_manager',
    label: 'Distribution Manager',
    shortLabel: 'Dist. Manager',
    tagline: 'Multi-Camp Distribution Leadership',
    category: 'Distribution Ops',
    tier: 'LEGENDARY',
    icon: 'Award',
    borderGradient: 'from-emerald-400 via-amber-400 to-teal-500',
    innerBg: 'bg-gradient-to-r from-slate-950 via-emerald-950 to-slate-950',
    textClass: 'text-emerald-200',
    iconClass: 'text-amber-300',
    animated: 'fast',
    shimmer: true,
  },
  {
    key: 'camp_ops_lead',
    label: 'Camp Ops Lead',
    shortLabel: 'Camp Lead',
    tagline: 'Camp Distribution Point Commander',
    category: 'Distribution Ops',
    tier: 'EPIC',
    icon: 'Compass',
    borderGradient: 'from-sky-400 via-indigo-500 to-cyan-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-sky-200',
    iconClass: 'text-sky-400',
    animated: 'smooth',
  },
  {
    key: 'distribution_officer',
    label: 'Distribution Officer',
    shortLabel: 'Dist. Officer',
    tagline: 'Daily Distribution & Beneficiary Ops',
    category: 'Distribution Ops',
    tier: 'PRO',
    icon: 'MapPin',
    borderGradient: 'from-blue-500 via-cyan-400 to-indigo-500',
    innerBg: 'bg-slate-900',
    textClass: 'text-blue-200',
    iconClass: 'text-cyan-400',
    animated: 'smooth',
  },
  {
    key: 'dp_focal',
    label: 'DP Focal Point',
    shortLabel: 'DP Focal',
    tagline: 'Point-Level Operations & Reporting',
    category: 'Distribution Ops',
    tier: 'PRO',
    icon: 'Target',
    borderGradient: 'from-teal-400 via-emerald-500 to-cyan-500',
    innerBg: 'bg-slate-900',
    textClass: 'text-teal-200',
    iconClass: 'text-emerald-400',
    animated: 'smooth',
  },
  {
    key: 'manifest_controller',
    label: 'Manifest Controller',
    shortLabel: 'Manifest Pro',
    tagline: 'GDT Target & Manifest Sequencing',
    category: 'Distribution Ops',
    tier: 'EPIC',
    icon: 'ClipboardCheck',
    borderGradient: 'from-purple-500 via-indigo-400 to-fuchsia-500',
    innerBg: 'bg-slate-950',
    textClass: 'text-violet-200',
    iconClass: 'text-violet-400',
    animated: 'smooth',
    shimmer: true,
  },
  {
    key: 'field_supervisor',
    label: 'Field Supervisor',
    shortLabel: 'Supervisor',
    tagline: 'On-Site Team & Queue Coordination',
    category: 'Distribution Ops',
    tier: 'RARE',
    icon: 'Star',
    borderGradient: 'from-amber-400 via-orange-500 to-yellow-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-amber-200',
    iconClass: 'text-amber-400',
    animated: 'smooth',
  },

  // ==================== 3. WAREHOUSE & STOCK (7) ====================
  {
    key: 'warehouse_master',
    label: 'Warehouse Master',
    shortLabel: 'WH Master',
    tagline: 'Central & Camp Warehouse Authority',
    category: 'Warehouse & Stock',
    tier: 'LEGENDARY',
    icon: 'Warehouse',
    borderGradient: 'from-cyan-400 via-blue-500 to-emerald-400',
    innerBg: 'bg-gradient-to-r from-slate-950 via-cyan-950 to-slate-950',
    textClass: 'text-cyan-200',
    iconClass: 'text-cyan-300',
    animated: 'fast',
    shimmer: true,
  },
  {
    key: 'lpg_specialist',
    label: 'LPG Operations Pro',
    shortLabel: 'LPG Pro',
    tagline: 'LPG Cylinder Refill & Backlog Lead',
    category: 'Warehouse & Stock',
    tier: 'EPIC',
    icon: 'Flame',
    borderGradient: 'from-orange-500 via-rose-500 to-amber-400',
    innerBg: 'bg-gradient-to-r from-slate-950 via-orange-950 to-slate-950',
    textClass: 'text-orange-200',
    iconClass: 'text-orange-400',
    animated: 'fast',
    shimmer: true,
  },
  {
    key: 'nfi_coordinator',
    label: 'NFI & CRI Lead',
    shortLabel: 'NFI / CRI',
    tagline: 'Non-Food & Core Relief Kit Control',
    category: 'Warehouse & Stock',
    tier: 'EPIC',
    icon: 'Boxes',
    borderGradient: 'from-emerald-400 via-lime-400 to-teal-500',
    innerBg: 'bg-slate-950',
    textClass: 'text-emerald-200',
    iconClass: 'text-lime-400',
    animated: 'smooth',
  },
  {
    key: 'stock_keeper',
    label: 'Stock Keeper',
    shortLabel: 'Stock Keeper',
    tagline: 'Warehouse Stock Entry & Balance',
    category: 'Warehouse & Stock',
    tier: 'PRO',
    icon: 'Package',
    borderGradient: 'from-indigo-400 via-blue-500 to-sky-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-indigo-200',
    iconClass: 'text-sky-400',
    animated: 'subtle',
  },
  {
    key: 'dispatch_commander',
    label: 'Dispatch & Transfer',
    shortLabel: 'Transfer Lead',
    tagline: 'Inter-Camp Stock Transfer Ops',
    category: 'Warehouse & Stock',
    tier: 'RARE',
    icon: 'Truck',
    borderGradient: 'from-cyan-500 via-sky-400 to-blue-600',
    innerBg: 'bg-slate-900',
    textClass: 'text-cyan-200',
    iconClass: 'text-cyan-400',
    animated: 'smooth',
  },
  {
    key: 'contingency_lead',
    label: 'Contingency Lead',
    shortLabel: 'Contingency',
    tagline: 'Emergency Buffer & Reserve Stock',
    category: 'Warehouse & Stock',
    tier: 'EPIC',
    icon: 'ShieldAlert',
    borderGradient: 'from-yellow-400 via-orange-500 to-rose-500',
    innerBg: 'bg-slate-950',
    textClass: 'text-amber-200',
    iconClass: 'text-yellow-400',
    animated: 'fast',
  },
  {
    key: 'inventory_guardian',
    label: 'Inventory Guardian',
    shortLabel: 'Inv. Guard',
    tagline: 'Zero-Gap Stock & Damage Control',
    category: 'Warehouse & Stock',
    tier: 'RARE',
    icon: 'Layers',
    borderGradient: 'from-teal-400 via-cyan-400 to-indigo-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-teal-200',
    iconClass: 'text-teal-300',
    animated: 'subtle',
  },

  // ==================== 4. AUDIT & FIELD (7) ====================
  {
    key: 'reconciliation_pro',
    label: 'Reconciliation Pro',
    shortLabel: 'Reconciler',
    tagline: 'Ledger vs Physical Stock Auditor',
    category: 'Audit & Field',
    tier: 'EPIC',
    icon: 'Scale',
    borderGradient: 'from-emerald-400 via-violet-500 to-cyan-400',
    innerBg: 'bg-slate-950',
    textClass: 'text-emerald-200',
    iconClass: 'text-cyan-300',
    animated: 'fast',
    shimmer: true,
  },
  {
    key: 'cuboid_auditor',
    label: 'CUBOID Sync Lead',
    shortLabel: 'CUBOID Sync',
    tagline: 'Donor Portal Cross-Check Specialist',
    category: 'Audit & Field',
    tier: 'EPIC',
    icon: 'Radar',
    borderGradient: 'from-cyan-400 via-teal-400 to-emerald-500',
    innerBg: 'bg-slate-950',
    textClass: 'text-cyan-200',
    iconClass: 'text-emerald-400',
    animated: 'smooth',
    shimmer: true,
  },
  {
    key: 'data_analyst',
    label: 'Reporting & BI Lead',
    shortLabel: 'BI Analyst',
    tagline: 'Analytics, Exports & KPI Insights',
    category: 'Audit & Field',
    tier: 'PRO',
    icon: 'BarChart3',
    borderGradient: 'from-indigo-500 via-sky-400 to-blue-600',
    innerBg: 'bg-slate-900',
    textClass: 'text-sky-200',
    iconClass: 'text-indigo-300',
    animated: 'smooth',
  },
  {
    key: 'quality_inspector',
    label: 'Quality Inspector',
    shortLabel: 'QA Inspector',
    tagline: 'Compliance & Stock Integrity Check',
    category: 'Audit & Field',
    tier: 'RARE',
    icon: 'CheckCircle2',
    borderGradient: 'from-emerald-500 via-green-400 to-teal-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-emerald-200',
    iconClass: 'text-emerald-400',
    animated: 'subtle',
  },
  {
    key: 'rapid_response',
    label: 'Rapid Response',
    shortLabel: 'Rapid Ops',
    tagline: 'Urgent Field Support & Dispatch',
    category: 'Audit & Field',
    tier: 'EPIC',
    icon: 'Activity',
    borderGradient: 'from-rose-500 via-pink-500 to-orange-400',
    innerBg: 'bg-slate-950',
    textClass: 'text-rose-200',
    iconClass: 'text-pink-400',
    animated: 'fast',
  },
  {
    key: 'verification_officer',
    label: 'Verification Officer',
    shortLabel: 'Verifier',
    tagline: 'Daily Report & Handover Verification',
    category: 'Audit & Field',
    tier: 'PRO',
    icon: 'UserCheck',
    borderGradient: 'from-sky-400 via-blue-500 to-cyan-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-sky-200',
    iconClass: 'text-sky-300',
    animated: 'subtle',
  },
  {
    key: 'operations_member',
    label: 'Operations Member',
    shortLabel: 'Ops Member',
    tagline: 'Verified Distribution Team Member',
    category: 'Audit & Field',
    tier: 'PRO',
    icon: 'Sparkles',
    borderGradient: 'from-slate-400 via-indigo-400 to-slate-400',
    innerBg: 'bg-slate-900',
    textClass: 'text-slate-200',
    iconClass: 'text-indigo-300',
    animated: 'subtle',
  },
];

export const USER_BADGE_MAP: Record<string, UserBadgeDefinition> = Object.fromEntries(
  USER_BADGES.map((b) => [b.key, b])
);

export function getBadgeByKey(key?: string | null): UserBadgeDefinition | null {
  if (!key) return null;
  return USER_BADGE_MAP[String(key).trim()] || null;
}

/** Smart default badge based on the user's system role when no custom badge_key is saved */
export function getDefaultBadgeForRole(roleName?: string | null): UserBadgeDefinition {
  const up = String(roleName || '').trim().toUpperCase();
  if (up.includes('SUPER ADMIN')) return USER_BADGE_MAP.super_admin_sovereign;
  if (up === 'ADMIN' || up.includes('WEB ADMIN')) return USER_BADGE_MAP.system_admin;
  if (up.includes('WAREHOUSE') && (up.includes('MANAGER') || up.includes('LEAD'))) {
    return USER_BADGE_MAP.warehouse_master;
  }
  if (up.includes('WAREHOUSE') || up.includes('STOCK')) return USER_BADGE_MAP.stock_keeper;
  if (up.includes('MANAGER')) return USER_BADGE_MAP.distribution_manager;
  if (up.includes('LPG')) return USER_BADGE_MAP.lpg_specialist;
  if (up.includes('NFI') || up.includes('CRI')) return USER_BADGE_MAP.nfi_coordinator;
  if (up.includes('AUDIT') || up.includes('RECONCIL')) return USER_BADGE_MAP.reconciliation_pro;
  if (up.includes('REPORT') || up.includes('ANALYST') || up.includes('VIEWER')) {
    return USER_BADGE_MAP.data_analyst;
  }
  if (up.includes('SUPERVISOR')) return USER_BADGE_MAP.field_supervisor;
  if (up.includes('FOCAL')) return USER_BADGE_MAP.dp_focal;
  if (up.includes('OFFICER')) return USER_BADGE_MAP.distribution_officer;
  return USER_BADGE_MAP.operations_member;
}

export function resolveUserBadge(
  badgeKey?: string | null,
  roleName?: string | null
): UserBadgeDefinition {
  return getBadgeByKey(badgeKey) || getDefaultBadgeForRole(roleName);
}

/** Returns sporty card accent styles for prestigious badges (usable on Users & Profile pages) */
export function getUserCardAccent(badge: UserBadgeDefinition): {
  isPrestige: boolean;
  frameClass: string;
  avatarRingClass: string;
} {
  if (badge.tier === 'MYTHIC') {
    return {
      isPrestige: true,
      frameClass:
        'bg-gradient-to-r from-amber-400 via-fuchsia-500 to-cyan-400 badge-flow-fast p-[2px] rounded-2xl shadow-md',
      avatarRingClass:
        'bg-gradient-to-br from-amber-400 via-fuchsia-500 to-cyan-400 badge-flow-fast p-[2px] rounded-xl shadow-md',
    };
  }
  if (badge.tier === 'LEGENDARY') {
    return {
      isPrestige: true,
      frameClass:
        'bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 badge-flow-border p-[1.5px] rounded-2xl shadow-sm',
      avatarRingClass:
        'bg-gradient-to-br from-indigo-500 via-cyan-400 to-emerald-400 badge-flow-border p-[2px] rounded-xl shadow-sm',
    };
  }
  return {
    isPrestige: false,
    frameClass: '',
    avatarRingClass: `bg-gradient-to-br ${badge.borderGradient} p-[1.5px] rounded-xl`,
  };
}