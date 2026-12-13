export type WhatsAppGroupMode = 'stream' | 'manifest' | 'flat';

export type WhatsAppSectionCube =
  | 'title'
  | 'dp'
  | 'date'
  | 'body'
  | 'grand_total'
  | 'remarks'
  | 'custom_footer';

export type WhatsAppProductCube =
  | 'serial'
  | 'stream_tag'
  | 'product_name'
  | 'product_code'
  | 'qty'
  | 'unit'
  | 'item_hh';

export type WhatsAppButtonColor =
  | 'emerald'
  | 'indigo'
  | 'sky'
  | 'amber'
  | 'violet'
  | 'slate';

export type ItemHhCondition = 'always' | 'when_diff' | 'never';

export interface WhatsAppTemplateConfig {
  id: string;
  buttonLabel: string;
  buttonColor: WhatsAppButtonColor;
  enabled: boolean;
  headerTitle: string;
  includeStreamInTitle: boolean;
  sectionOrder: WhatsAppSectionCube[];
  groupBy: WhatsAppGroupMode;
  showStreamTag: boolean;
  showManifestTitle: boolean;
  showManifestHh: boolean;
  manifestHhLabel: string;
  productPrefix: string;
  productCubes: WhatsAppProductCube[];
  itemHhCondition: ItemHhCondition;
  itemHhPrefix: string;
  showStreamSubtotal: boolean;
  customFooter: string;
}

export interface WhatsAppBuilderBlockInput {
  distribution_point_id: string;
  stream_type: 'LPG' | 'NFI';
  title: string;
  total_hh: string;
  products: {
    product_id: string;
    quantity: number;
    item_hh: number;
  }[];
}

export interface WhatsAppProductMeta {
  name: string;
  code?: string | null;
  unit_type?: string | null;
}

export const SECTION_CUBE_META: Record<
  WhatsAppSectionCube,
  { label: string; hint: string; colorClass: string }
> = {
  title: {
    label: 'Report Title',
    hint: 'Bold top heading',
    colorClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
  dp: {
    label: 'DP Name',
    hint: 'DP: Camp ...',
    colorClass: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  date: {
    label: 'Report Date',
    hint: 'Date: DD/MM/YYYY',
    colorClass: 'bg-cyan-100 text-cyan-900 border-cyan-300',
  },
  body: {
    label: 'Distribution Items',
    hint: 'Main LPG / NFI block',
    colorClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  grand_total: {
    label: 'Grand Totals',
    hint: 'Total Qty & Total HH',
    colorClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  remarks: {
    label: 'Remarks',
    hint: 'Field notes if typed',
    colorClass: 'bg-violet-100 text-violet-900 border-violet-300',
  },
  custom_footer: {
    label: 'Custom Footer',
    hint: 'Fixed footer line',
    colorClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export const PRODUCT_CUBE_META: Record<
  WhatsAppProductCube,
  { label: string; example: string; colorClass: string }
> = {
  serial: {
    label: 'Serial #',
    example: '1.',
    colorClass: 'bg-slate-200 text-slate-900 border-slate-400',
  },
  stream_tag: {
    label: 'Stream Tag',
    example: '[LPG]',
    colorClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
  product_name: {
    label: 'Product Name',
    example: 'LPG Refill',
    colorClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  product_code: {
    label: 'Product Code',
    example: '[LPG1]',
    colorClass: 'bg-cyan-100 text-cyan-900 border-cyan-300',
  },
  qty: {
    label: 'Item Qty',
    example: ': 55',
    colorClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  unit: {
    label: 'Unit',
    example: 'pcs',
    colorClass: 'bg-orange-100 text-orange-900 border-orange-300',
  },
  item_hh: {
    label: 'Single Product HH',
    example: '| HH: 55',
    colorClass: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300',
  },
};

export const ALL_SECTION_CUBES: WhatsAppSectionCube[] = [
  'title',
  'dp',
  'date',
  'body',
  'grand_total',
  'remarks',
  'custom_footer',
];

export const ALL_PRODUCT_CUBES: WhatsAppProductCube[] = [
  'serial',
  'stream_tag',
  'product_name',
  'product_code',
  'qty',
  'unit',
  'item_hh',
];

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplateConfig[] = [
  {
    id: 'wa_summary',
    buttonLabel: 'WhatsApp Summary',
    buttonColor: 'emerald',
    enabled: true,
    headerTitle: '*Daily Distribution Report*',
    includeStreamInTitle: true,
    sectionOrder: ['title', 'dp', 'date', 'body', 'remarks'],
    groupBy: 'stream',
    showStreamTag: true,
    showManifestTitle: false,
    showManifestHh: true,
    manifestHhLabel: 'Manifest HH:',
    productPrefix: '   - ',
    productCubes: ['serial', 'product_name', 'qty', 'item_hh'],
    itemHhCondition: 'always',
    itemHhPrefix: ' | HH: ',
    showStreamSubtotal: false,
    customFooter: '',
  },
  {
    id: 'wa_eod',
    buttonLabel: 'WhatsApp EOD',
    buttonColor: 'indigo',
    enabled: true,
    headerTitle: '*Daily Distribution Report*',
    includeStreamInTitle: true,
    sectionOrder: ['title', 'dp', 'date', 'body', 'remarks'],
    groupBy: 'manifest',
    showStreamTag: true,
    showManifestTitle: true,
    showManifestHh: true,
    manifestHhLabel: 'Manifest HH:',
    productPrefix: '   - ',
    productCubes: ['product_name', 'qty', 'item_hh'],
    itemHhCondition: 'when_diff',
    itemHhPrefix: ' | HH: ',
    showStreamSubtotal: false,
    customFooter: '',
  },
];

const VALID_SECTIONS = new Set<string>(ALL_SECTION_CUBES);
const VALID_PROD_CUBES = new Set<string>(ALL_PRODUCT_CUBES);
const VALID_COLORS = new Set<string>(['emerald', 'indigo', 'sky', 'amber', 'violet', 'slate']);
const VALID_GROUPS = new Set<string>(['stream', 'manifest', 'flat']);
const VALID_HH_COND = new Set<string>(['always', 'when_diff', 'never']);

export function sanitizeWhatsAppTemplates(raw: any): WhatsAppTemplateConfig[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.templates)
    ? raw.templates
    : null;

  if (!list || list.length === 0) {
    return DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({
      ...t,
      sectionOrder: [...t.sectionOrder],
      productCubes: [...t.productCubes],
    }));
  }

  const cleaned: WhatsAppTemplateConfig[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < Math.min(list.length, 6); i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;

    let id = String(item.id || `wa_tpl_${i + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!id || seenIds.has(id)) id = `wa_tpl_${i + 1}_${Date.now()}`;
    seenIds.add(id);

    const sectionOrder = Array.isArray(item.sectionOrder)
      ? (Array.from(
          new Set(item.sectionOrder.map(String).filter((k: string) => VALID_SECTIONS.has(k)))
        ) as WhatsAppSectionCube[])
      : (['title', 'dp', 'date', 'body', 'remarks'] as WhatsAppSectionCube[]);

    const productCubes = Array.isArray(item.productCubes)
      ? (Array.from(
          new Set(item.productCubes.map(String).filter((k: string) => VALID_PROD_CUBES.has(k)))
        ) as WhatsAppProductCube[])
      : (['product_name', 'qty', 'item_hh'] as WhatsAppProductCube[]);

    cleaned.push({
      id,
      buttonLabel: String(item.buttonLabel || `WhatsApp ${i + 1}`).trim().slice(0, 32),
      buttonColor: VALID_COLORS.has(String(item.buttonColor))
        ? (String(item.buttonColor) as WhatsAppButtonColor)
        : 'emerald',
      enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
      headerTitle: String(item.headerTitle || '*Daily Distribution Report*').slice(0, 120),
      includeStreamInTitle:
        typeof item.includeStreamInTitle === 'boolean' ? item.includeStreamInTitle : true,
      sectionOrder: sectionOrder.length > 0 ? sectionOrder : ['title', 'dp', 'date', 'body'],
      groupBy: VALID_GROUPS.has(String(item.groupBy))
        ? (String(item.groupBy) as WhatsAppGroupMode)
        : 'stream',
      showStreamTag: typeof item.showStreamTag === 'boolean' ? item.showStreamTag : true,
      showManifestTitle:
        typeof item.showManifestTitle === 'boolean' ? item.showManifestTitle : true,
      showManifestHh: typeof item.showManifestHh === 'boolean' ? item.showManifestHh : true,
      manifestHhLabel: String(item.manifestHhLabel || 'Manifest HH:').slice(0, 40),
      productPrefix:
        typeof item.productPrefix === 'string' ? item.productPrefix.slice(0, 12) : '   - ',
      productCubes: productCubes.length > 0 ? productCubes : ['product_name', 'qty'],
      itemHhCondition: VALID_HH_COND.has(String(item.itemHhCondition))
        ? (String(item.itemHhCondition) as ItemHhCondition)
        : 'always',
      itemHhPrefix:
        typeof item.itemHhPrefix === 'string' ? item.itemHhPrefix.slice(0, 20) : ' | HH: ',
      showStreamSubtotal: Boolean(item.showStreamSubtotal),
      customFooter: String(item.customFooter || '').slice(0, 200),
    });
  }

  return cleaned.length > 0 ? cleaned : DEFAULT_WHATSAPP_TEMPLATES;
}

export function getWhatsAppButtonClasses(color: WhatsAppButtonColor): string {
  switch (color) {
    case 'emerald':
      return 'border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50 hover:from-emerald-100 hover:to-teal-100 text-emerald-950';
    case 'indigo':
      return 'border-indigo-300 bg-gradient-to-r from-indigo-50 to-blue-50 hover:from-indigo-100 hover:to-blue-100 text-indigo-950';
    case 'sky':
      return 'border-sky-300 bg-gradient-to-r from-sky-50 to-cyan-50 hover:from-sky-100 hover:to-cyan-100 text-sky-950';
    case 'amber':
      return 'border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100 text-amber-950';
    case 'violet':
      return 'border-violet-300 bg-gradient-to-r from-violet-50 to-fuchsia-50 hover:from-violet-100 hover:to-fuchsia-100 text-violet-950';
    default:
      return 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800';
  }
}

function formatSingleProductLine(
  tpl: WhatsAppTemplateConfig,
  item: {
    serial: number;
    stream: 'LPG' | 'NFI';
    name: string;
    code?: string | null;
    unit?: string | null;
    qty: number;
    hh: number;
  }
): string {
  let line = tpl.productPrefix;
  let hasNameOrCodeBeforeQty = false;

  for (const cube of tpl.productCubes) {
    if (cube === 'serial') {
      line += `${item.serial}. `;
    } else if (cube === 'stream_tag') {
      line += `[${item.stream}] `;
    } else if (cube === 'product_name') {
      line += `${item.name}`;
      hasNameOrCodeBeforeQty = true;
    } else if (cube === 'product_code') {
      if (item.code) {
        line += hasNameOrCodeBeforeQty ? ` [${item.code}]` : `[${item.code}]`;
        hasNameOrCodeBeforeQty = true;
      }
    } else if (cube === 'qty') {
      line += hasNameOrCodeBeforeQty ? `: ${item.qty}` : `${item.qty}`;
    } else if (cube === 'unit') {
      const unitStr = (item.unit || 'pcs').trim();
      if (unitStr) line += ` ${unitStr}`;
    } else if (cube === 'item_hh') {
      const shouldShow =
        tpl.itemHhCondition === 'always' ||
        (tpl.itemHhCondition === 'when_diff' && item.hh !== item.qty);
      if (shouldShow && item.hh > 0) {
        line += `${tpl.itemHhPrefix}${item.hh}`;
      }
    }
  }

  return line.replace(/\s+$/g, '');
}

/**
 * Dynamic WhatsApp Message Formatter driven 100% by the Cube Builder config
 */
export function buildWhatsAppMessageFromTemplate(
  tpl: WhatsAppTemplateConfig,
  params: {
    streamFilter: 'ALL' | 'LPG' | 'NFI';
    dpHeaderLabel: string;
    formattedDate: string;
    isAllDpsMode?: boolean;
    dpGroups: { dpName: string; blocks: WhatsAppBuilderBlockInput[] }[];
    getProductMeta: (productId: string) => WhatsAppProductMeta;
    remarks?: string;
  }
): string {
  const {
    streamFilter,
    dpHeaderLabel,
    formattedDate,
    isAllDpsMode,
    dpGroups,
    getProductMeta,
    remarks,
  } = params;

  const streamText = streamFilter === 'ALL' ? 'LPG & NFI' : streamFilter;

  // Pre-compute overall totals for Grand Total cube
  let grandTotalQty = 0;
  let grandTotalItemHh = 0;
  let grandTotalManifestHh = 0;

  for (const grp of dpGroups) {
    for (const b of grp.blocks) {
      const nonZero = b.products.filter((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0));
      if (nonZero.length === 0) continue;
      const mHh = parseInt(b.total_hh.trim(), 10);
      if (Number.isFinite(mHh) && mHh > 0) grandTotalManifestHh += mHh;
      for (const p of nonZero) {
        grandTotalQty += p.quantity || 0;
        grandTotalItemHh += p.item_hh || 0;
      }
    }
  }

  const outLines: string[] = [];

  for (const section of tpl.sectionOrder) {
    if (section === 'title') {
      const baseTitle = tpl.headerTitle.trim();
      if (baseTitle) {
        if (tpl.includeStreamInTitle) {
          if (baseTitle.startsWith('*') && baseTitle.endsWith('*') && baseTitle.length > 2) {
            outLines.push(`*${baseTitle.slice(1, -1)} (${streamText})*`);
          } else {
            outLines.push(`${baseTitle} (${streamText})`);
          }
        } else {
          outLines.push(baseTitle);
        }
      }
    } else if (section === 'dp') {
      outLines.push(`DP: ${dpHeaderLabel}`);
    } else if (section === 'date') {
      outLines.push(`Date: ${formattedDate}`);
    } else if (section === 'body') {
      if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
        outLines.push('');
      }

      for (const grp of dpGroups) {
        const activeBlocks = grp.blocks.filter((b) =>
          b.products.some((p) => p.product_id && (p.quantity > 0 || p.item_hh > 0))
        );
        if (activeBlocks.length === 0) continue;

        if (isAllDpsMode) {
          outLines.push(`*--- ${grp.dpName} ---*`);
        }

        if (tpl.groupBy === 'manifest') {
          for (const b of activeBlocks) {
            const nonZero = b.products.filter(
              (p) => p.product_id && (p.quantity > 0 || p.item_hh > 0)
            );
            const headerParts: string[] = [];
            if (tpl.showStreamTag) headerParts.push(`[${b.stream_type}]`);
            if (tpl.showManifestTitle) headerParts.push(`*${b.title}*`);
            const mHhStr = b.total_hh.trim();
            if (tpl.showManifestHh && mHhStr) {
              headerParts.push(`| ${tpl.manifestHhLabel.trim()} ${mHhStr}`);
            }
            if (headerParts.length > 0) {
              outLines.push(`• ${headerParts.join(' ')}`);
            }

            nonZero.forEach((p, idx) => {
              const meta = getProductMeta(p.product_id);
              outLines.push(
                formatSingleProductLine(tpl, {
                  serial: idx + 1,
                  stream: b.stream_type,
                  name: meta.name,
                  code: meta.code,
                  unit: meta.unit_type,
                  qty: p.quantity || 0,
                  hh: p.item_hh || 0,
                })
              );
            });
          }
          if (isAllDpsMode) outLines.push('');
        } else if (tpl.groupBy === 'stream') {
          for (const stream of ['LPG', 'NFI'] as const) {
            const streamBlocks = activeBlocks.filter((b) => b.stream_type === stream);
            if (streamBlocks.length === 0) continue;

            let streamManifestHh = 0;
            let streamQtySum = 0;
            let streamItemHhSum = 0;
            const prodAgg = new Map<
              string,
              { meta: WhatsAppProductMeta; qty: number; hh: number }
            >();

            for (const b of streamBlocks) {
              const mHh = parseInt(b.total_hh.trim(), 10);
              if (Number.isFinite(mHh) && mHh > 0) streamManifestHh += mHh;

              for (const p of b.products) {
                if (!p.product_id || (p.quantity <= 0 && p.item_hh <= 0)) continue;
                streamQtySum += p.quantity || 0;
                streamItemHhSum += p.item_hh || 0;
                const existing = prodAgg.get(p.product_id);
                if (existing) {
                  existing.qty += p.quantity || 0;
                  existing.hh += p.item_hh || 0;
                } else {
                  prodAgg.set(p.product_id, {
                    meta: getProductMeta(p.product_id),
                    qty: p.quantity || 0,
                    hh: p.item_hh || 0,
                  });
                }
              }
            }

            if (tpl.showStreamTag) {
              outLines.push(`• *${stream}:*`);
            }
            if (tpl.showManifestHh && streamManifestHh > 0) {
              outLines.push(`${tpl.manifestHhLabel.trim()} ${streamManifestHh}`);
            }

            let idx = 1;
            for (const entry of prodAgg.values()) {
              outLines.push(
                formatSingleProductLine(tpl, {
                  serial: idx,
                  stream,
                  name: entry.meta.name,
                  code: entry.meta.code,
                  unit: entry.meta.unit_type,
                  qty: entry.qty,
                  hh: entry.hh,
                })
              );
              idx += 1;
            }

            if (tpl.showStreamSubtotal) {
              outLines.push(`   Total ${stream} Qty: ${streamQtySum} | Item HH: ${streamItemHhSum}`);
            }
            outLines.push('');
          }
        } else {
          // Flat Product List
          const prodAgg = new Map<
            string,
            { stream: 'LPG' | 'NFI'; meta: WhatsAppProductMeta; qty: number; hh: number }
          >();

          for (const b of activeBlocks) {
            for (const p of b.products) {
              if (!p.product_id || (p.quantity <= 0 && p.item_hh <= 0)) continue;
              const existing = prodAgg.get(p.product_id);
              if (existing) {
                existing.qty += p.quantity || 0;
                existing.hh += p.item_hh || 0;
              } else {
                prodAgg.set(p.product_id, {
                  stream: b.stream_type,
                  meta: getProductMeta(p.product_id),
                  qty: p.quantity || 0,
                  hh: p.item_hh || 0,
                });
              }
            }
          }

          let idx = 1;
          for (const entry of prodAgg.values()) {
            outLines.push(
              formatSingleProductLine(tpl, {
                serial: idx,
                stream: entry.stream,
                name: entry.meta.name,
                code: entry.meta.code,
                unit: entry.meta.unit_type,
                qty: entry.qty,
                hh: entry.hh,
              })
            );
            idx += 1;
          }
          outLines.push('');
        }
      }
    } else if (section === 'grand_total') {
      if (grandTotalQty > 0 || grandTotalItemHh > 0) {
        const parts = [`*Total Distributed Qty:* ${grandTotalQty}`];
        if (grandTotalManifestHh > 0) {
          parts.push(`*Total Manifest HH:* ${grandTotalManifestHh}`);
        } else if (grandTotalItemHh > 0) {
          parts.push(`*Total Item HH:* ${grandTotalItemHh}`);
        }
        outLines.push(parts.join(' | '));
      }
    } else if (section === 'remarks') {
      if (remarks && remarks.trim()) {
        if (outLines.length > 0 && outLines[outLines.length - 1] !== '') outLines.push('');
        outLines.push(`Remarks: ${remarks.trim()}`);
      }
    } else if (section === 'custom_footer') {
      if (tpl.customFooter && tpl.customFooter.trim()) {
        outLines.push(tpl.customFooter.trim());
      }
    }
  }

  return outLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}