export type ManifestPatternKey =
  | 'auto_cycle'
  | 'royal_prism'
  | 'ocean_wave'
  | 'emerald_mint'
  | 'sunset_flame'
  | 'aurora_violet'
  | 'cyber_indigo'
  | 'crimson_glow';

export interface ManifestThemeSettings {
  /** false হলে একদম Classic White (বর্তমান সাদা ডিজাইন) দেখাবে */
  colorfulEnabled: boolean;
  /** colorfulEnabled true থাকাকালীন false হলে Static Gradient (অ্যানিমেশন অফ) দেখাবে */
  animationEnabled: boolean;
  /** 'auto_cycle' হলে প্রতিটি ম্যানিফেস্টে ৭টি কালার প্যাটার্ন অটোমেটিক ঘুরে ঘুরে বসবে */
  patternMode: ManifestPatternKey;
}

export interface ManifestColorPattern {
  key: Exclude<ManifestPatternKey, 'auto_cycle'>;
  name: string;
  swatchGradient: string;
  borderGradient: string;
  cardBgGradient: string;
  headerBgGradient: string;
  headerBorderClass: string;
  animClass: string;
}

export const DEFAULT_MANIFEST_THEME_SETTINGS: ManifestThemeSettings = {
  colorfulEnabled: true,
  animationEnabled: true,
  patternMode: 'auto_cycle',
};

export const MANIFEST_COLOR_PATTERNS: ManifestColorPattern[] = [
  {
    key: 'royal_prism',
    name: '1. Royal Prism',
    swatchGradient: 'from-amber-400 via-fuchsia-500 to-cyan-400',
    borderGradient: 'from-amber-400 via-fuchsia-500 to-cyan-400',
    cardBgGradient: 'from-amber-50/85 via-white to-fuchsia-50/75',
    headerBgGradient: 'from-amber-100/75 via-fuchsia-50/60 to-cyan-100/70',
    headerBorderClass: 'border-fuchsia-200/80',
    animClass: 'mf-flow-fast',
  },
  {
    key: 'ocean_wave',
    name: '2. Ocean Wave',
    swatchGradient: 'from-sky-400 via-blue-500 to-cyan-400',
    borderGradient: 'from-sky-400 via-blue-500 to-cyan-400',
    cardBgGradient: 'from-sky-50/90 via-white to-cyan-50/80',
    headerBgGradient: 'from-sky-100/80 via-blue-50/65 to-cyan-100/75',
    headerBorderClass: 'border-sky-200/80',
    animClass: 'mf-flow-smooth',
  },
  {
    key: 'emerald_mint',
    name: '3. Emerald Mint',
    swatchGradient: 'from-emerald-400 via-teal-500 to-lime-400',
    borderGradient: 'from-emerald-400 via-teal-500 to-lime-400',
    cardBgGradient: 'from-emerald-50/90 via-white to-teal-50/80',
    headerBgGradient: 'from-emerald-100/80 via-teal-50/65 to-lime-100/70',
    headerBorderClass: 'border-emerald-200/80',
    animClass: 'mf-flow-smooth',
  },
  {
    key: 'sunset_flame',
    name: '4. Sunset Flame',
    swatchGradient: 'from-orange-400 via-amber-400 to-rose-500',
    borderGradient: 'from-orange-400 via-amber-400 to-rose-500',
    cardBgGradient: 'from-orange-50/90 via-amber-50/45 to-rose-50/80',
    headerBgGradient: 'from-orange-100/85 via-amber-100/65 to-rose-100/75',
    headerBorderClass: 'border-orange-200/80',
    animClass: 'mf-flow-fast',
  },
  {
    key: 'aurora_violet',
    name: '5. Aurora Violet',
    swatchGradient: 'from-violet-500 via-purple-500 to-pink-400',
    borderGradient: 'from-violet-500 via-purple-500 to-pink-400',
    cardBgGradient: 'from-violet-50/90 via-white to-pink-50/80',
    headerBgGradient: 'from-violet-100/80 via-purple-50/65 to-pink-100/75',
    headerBorderClass: 'border-violet-200/80',
    animClass: 'mf-flow-smooth',
  },
  {
    key: 'cyber_indigo',
    name: '6. Cyber Indigo',
    swatchGradient: 'from-indigo-500 via-cyan-400 to-violet-500',
    borderGradient: 'from-indigo-500 via-cyan-400 to-violet-500',
    cardBgGradient: 'from-indigo-50/90 via-white to-cyan-50/80',
    headerBgGradient: 'from-indigo-100/80 via-sky-50/65 to-cyan-100/75',
    headerBorderClass: 'border-indigo-200/80',
    animClass: 'mf-flow-fast',
  },
  {
    key: 'crimson_glow',
    name: '7. Crimson Glow',
    swatchGradient: 'from-rose-500 via-pink-500 to-orange-400',
    borderGradient: 'from-rose-500 via-pink-500 to-orange-400',
    cardBgGradient: 'from-rose-50/85 via-white to-orange-50/75',
    headerBgGradient: 'from-rose-100/80 via-pink-50/65 to-orange-100/75',
    headerBorderClass: 'border-rose-200/80',
    animClass: 'mf-flow-smooth',
  },
];

const VALID_PATTERN_KEYS = new Set<string>([
  'auto_cycle',
  ...MANIFEST_COLOR_PATTERNS.map((p) => p.key),
]);

export function sanitizeManifestThemeSettings(raw: any): ManifestThemeSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MANIFEST_THEME_SETTINGS };
  }
  const colorfulEnabled =
    typeof raw.colorfulEnabled === 'boolean'
      ? raw.colorfulEnabled
      : DEFAULT_MANIFEST_THEME_SETTINGS.colorfulEnabled;
  const animationEnabled =
    typeof raw.animationEnabled === 'boolean'
      ? raw.animationEnabled
      : DEFAULT_MANIFEST_THEME_SETTINGS.animationEnabled;
  const patternMode = VALID_PATTERN_KEYS.has(String(raw.patternMode || ''))
    ? (String(raw.patternMode) as ManifestPatternKey)
    : DEFAULT_MANIFEST_THEME_SETTINGS.patternMode;

  return { colorfulEnabled, animationEnabled, patternMode };
}

export function resolveManifestCardStyle(
  settings: ManifestThemeSettings,
  index: number,
  options: {
    isLpg: boolean;
    isMissingRequiredHh: boolean;
    restoredFromDraft: boolean;
    isPortalSynced: boolean;
  }
): {
  outerClass: string;
  innerClass: string;
  headerClass: string;
  pattern: ManifestColorPattern | null;
} {
  // Missing HH error always stands out clearly
  if (options.isMissingRequiredHh) {
    return {
      outerClass: 'rounded-2xl p-[2px] bg-gradient-to-r from-rose-500 via-red-500 to-orange-500 shadow-sm',
      innerClass: 'rounded-[14px] overflow-hidden bg-white',
      headerClass: 'bg-rose-50/80 border-rose-200',
      pattern: null,
    };
  }

  // Classic White Mode (Colorful OFF)
  if (!settings.colorfulEnabled) {
    const borderStatus = options.restoredFromDraft
      ? 'border-sky-300'
      : options.isPortalSynced
      ? 'border-emerald-300'
      : 'border-slate-200';
    const headerStatus = options.restoredFromDraft
      ? 'bg-sky-50/40 border-sky-200'
      : options.isPortalSynced
      ? 'bg-emerald-50/40 border-emerald-200'
      : 'bg-slate-50 border-slate-200';

    return {
      outerClass: `bg-white rounded-2xl border overflow-hidden shadow-sm border-l-4 ${
        options.isLpg ? 'border-l-indigo-600' : 'border-l-emerald-600'
      } ${borderStatus}`,
      innerClass: 'bg-white',
      headerClass: headerStatus,
      pattern: null,
    };
  }

  // Colorful Gradient Mode (Animated OR Static)
  const chosenPattern =
    settings.patternMode === 'auto_cycle'
      ? MANIFEST_COLOR_PATTERNS[index % MANIFEST_COLOR_PATTERNS.length]
      : MANIFEST_COLOR_PATTERNS.find((p) => p.key === settings.patternMode) ||
        MANIFEST_COLOR_PATTERNS[0];

  const outerAnim = settings.animationEnabled ? chosenPattern.animClass : '';
  const innerAnim = settings.animationEnabled ? 'mf-bg-drift' : '';

  return {
    outerClass: `rounded-2xl p-[2px] bg-gradient-to-r ${chosenPattern.borderGradient} ${outerAnim} shadow-md`,
    innerClass: `rounded-[14px] overflow-hidden bg-gradient-to-br ${chosenPattern.cardBgGradient} ${innerAnim}`,
    headerClass: `bg-gradient-to-r ${chosenPattern.headerBgGradient} ${chosenPattern.headerBorderClass}`,
    pattern: chosenPattern,
  };
}

// =========================================================================
// SHARED WHATSAPP FORMATTERS (NO "(GMT+6)" TEXT — BOTH EOD & SUMMARY)
// =========================================================================
export interface WhatsAppManifestBlockInput {
  distribution_point_id: string;
  dp_name?: string;
  stream_type: 'LPG' | 'NFI';
  title: string;
  total_hh: string;
  products: {
    product_id: string;
    quantity: number;
    item_hh: number;
  }[];
}

export function buildWhatsAppEodText(params: {
  streamFilter: 'ALL' | 'LPG' | 'NFI';
  dpHeaderLabel: string;
  formattedDate: string;
  isAllDpsMode?: boolean;
  dpGroups: { dpName: string; blocks: WhatsAppManifestBlockInput[] }[];
  getProductName: (productId: string) => string;
  remarks?: string;
}): string {
  const {
    streamFilter,
    dpHeaderLabel,
    formattedDate,
    isAllDpsMode,
    dpGroups,
    getProductName,
    remarks,
  } = params;

  const lines: string[] = [
    `*Daily Distribution Report (${streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter})*`,
    `DP: ${dpHeaderLabel}`,
    `Date: ${formattedDate}`,
    '',
  ];

  for (const grp of dpGroups) {
    const activeBlocks = grp.blocks.filter((b) =>
      b.products.some((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0))
    );
    if (activeBlocks.length === 0) continue;

    if (isAllDpsMode) {
      lines.push(`*--- ${grp.dpName} ---*`);
    }

    for (const b of activeBlocks) {
      const nonZero = b.products.filter((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0));
      const optHh = b.total_hh.trim() ? ` | Manifest HH: ${b.total_hh.trim()}` : '';
      lines.push(`• [${b.stream_type}] *${b.title}*${optHh}`);
      for (const p of nonZero) {
        const hhLabel = p.item_hh !== p.quantity ? ` (${p.item_hh} HH)` : '';
        lines.push(`   - ${getProductName(p.product_id)}: ${p.quantity}${hhLabel}`);
      }
    }
    if (isAllDpsMode) lines.push('');
  }

  if (remarks && remarks.trim()) {
    lines.push('');
    lines.push(`Remarks: ${remarks.trim()}`);
  }

  return lines.join('\n').trim();
}

export function buildWhatsAppSummaryText(params: {
  streamFilter: 'ALL' | 'LPG' | 'NFI';
  dpHeaderLabel: string;
  formattedDate: string;
  isAllDpsMode?: boolean;
  dpGroups: { dpName: string; blocks: WhatsAppManifestBlockInput[] }[];
  getProductName: (productId: string) => string;
  remarks?: string;
}): string {
  const {
    streamFilter,
    dpHeaderLabel,
    formattedDate,
    isAllDpsMode,
    dpGroups,
    getProductName,
    remarks,
  } = params;

  const lines: string[] = [
    `*Daily Distribution Summary (${streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter})*`,
    `DP: ${dpHeaderLabel}`,
    `Date: ${formattedDate}`,
    '',
  ];

  for (const grp of dpGroups) {
    const activeBlocks = grp.blocks.filter((b) =>
      b.products.some((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0))
    );
    if (activeBlocks.length === 0) continue;

    if (isAllDpsMode) {
      lines.push(`*--- ${grp.dpName} ---*`);
    }

    for (const stream of ['LPG', 'NFI'] as const) {
      const streamBlocks = activeBlocks.filter((b) => b.stream_type === stream);
      if (streamBlocks.length === 0) continue;

      let totalManifestHh = 0;
      const prodAgg = new Map<string, { name: string; qty: number; hh: number }>();

      for (const b of streamBlocks) {
        const mHh = parseInt(b.total_hh.trim(), 10);
        if (Number.isFinite(mHh) && mHh > 0) totalManifestHh += mHh;

        for (const p of b.products) {
          if (!p.product_id || (p.quantity <= 0 && p.item_hh <= 0)) continue;
          const existing = prodAgg.get(p.product_id);
          if (existing) {
            existing.qty += p.quantity || 0;
            existing.hh += p.item_hh || 0;
          } else {
            prodAgg.set(p.product_id, {
              name: getProductName(p.product_id),
              qty: p.quantity || 0,
              hh: p.item_hh || 0,
            });
          }
        }
      }

      lines.push(`• *${stream}:*`);
      if (totalManifestHh > 0) {
        lines.push(`Manifest HH: ${totalManifestHh}`);
      }
      let idx = 1;
      for (const item of prodAgg.values()) {
        lines.push(`   - ${idx}. ${item.name}: ${item.qty} | HH: ${item.hh}`);
        idx += 1;
      }
      lines.push('');
    }
  }

  if (remarks && remarks.trim()) {
    lines.push(`Remarks: ${remarks.trim()}`);
  }

  return lines.join('\n').trim();
}