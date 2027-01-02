/**
 * 滿團福袋（極簡 10～20 格透明團）共用型別、模板與期望值計算
 */

export type LuckBagStatus = 'draft' | 'published' | '已開獎' | '已流團退款';

export interface LuckBagTemplatePreset {
  id: 'mini-10' | 'main-15' | 'god-20';
  label: string;
  badge: string;
  totalParticipants: number;
  price: number;
  maxPerUserRatio: number; // 例如 0.4 代表單人最多認購 40% 格數
  closerBonusP: number; // 最後一格關門推手額外贈送 P+ 紅利
  durationHours: number; // 預設開團倒數小時數
  tierPlan: Array<{
    tier: 'first' | 'second' | 'third' | 'other';
    label: string;
    count: number;
    suggestedValue: number;
  }>;
}

export const LUCK_BAG_TEMPLATES: LuckBagTemplatePreset[] = [
  {
    id: 'mini-10',
    label: '小資快閃團（10 格）',
    badge: '299 鑽／格 · 當日必滿',
    totalParticipants: 10,
    price: 299,
    maxPerUserRatio: 0.4,
    closerBonusP: 50,
    durationHours: 24,
    tierPlan: [
      { tier: 'first', label: 'A 賞（頭獎）', count: 1, suggestedValue: 1000 },
      { tier: 'second', label: 'B 賞（二獎）', count: 2, suggestedValue: 350 },
      { tier: 'other', label: 'C 賞（保底）', count: 7, suggestedValue: 110 },
    ],
  },
  {
    id: 'main-15',
    label: '主流主力團（15 格）',
    badge: '599 鑽／格 · 常駐主力',
    totalParticipants: 15,
    price: 599,
    maxPerUserRatio: 0.4,
    closerBonusP: 80,
    durationHours: 48,
    tierPlan: [
      { tier: 'first', label: 'A 賞（頭獎）', count: 1, suggestedValue: 3200 },
      { tier: 'second', label: 'B 賞（二獎）', count: 3, suggestedValue: 750 },
      { tier: 'other', label: 'C 賞（保底）', count: 11, suggestedValue: 180 },
    ],
  },
  {
    id: 'god-20',
    label: '神卡盲盒團（20 格）',
    badge: '1,299 鑽／格 · 萬元神卡',
    totalParticipants: 20,
    price: 1299,
    maxPerUserRatio: 0.35,
    closerBonusP: 150,
    durationHours: 48,
    tierPlan: [
      { tier: 'first', label: 'A 賞（頭獎）', count: 1, suggestedValue: 10000 },
      { tier: 'second', label: 'B 賞（二獎）', count: 3, suggestedValue: 2000 },
      { tier: 'third', label: 'C 賞（三獎）', count: 4, suggestedValue: 750 },
      { tier: 'other', label: 'D 賞（保底）', count: 12, suggestedValue: 220 },
    ],
  },
];

export interface LuckBagDrawResultEntry {
  prizeKey: string;
  tierLabel: string;
  prizeTitle: string;
  prizeType: 'card' | 'points';
  imageUrl?: string;
  cardId?: string;
  points?: number;
  spotNumber: number;
  userId: string;
  username: string;
}

export interface LuckBagEconomics {
  totalRevenue: number;
  totalPrizeValue: number;
  evPerSlot: number;
  rtpPct: number;
  grossMargin: number;
  grossMarginPct: number;
}

export function calculateLuckBagEconomics(
  totalParticipants: number,
  pricePerSlot: number,
  prizeValues: number[]
): LuckBagEconomics {
  const slots = Math.max(1, Math.round(totalParticipants || 1));
  const price = Math.max(0, Math.round(pricePerSlot || 0));
  const totalRevenue = slots * price;
  const totalPrizeValue = prizeValues.reduce((sum, v) => sum + Math.max(0, Number(v || 0)), 0);
  const evPerSlot = Math.round((totalPrizeValue / slots) * 10) / 10;
  const rtpPct = totalRevenue > 0 ? Math.round((totalPrizeValue / totalRevenue) * 1000) / 10 : 0;
  const grossMargin = totalRevenue - totalPrizeValue;
  const grossMarginPct =
    totalRevenue > 0 ? Math.round((grossMargin / totalRevenue) * 1000) / 10 : 0;

  return {
    totalRevenue,
    totalPrizeValue,
    evPerSlot,
    rtpPct,
    grossMargin,
    grossMarginPct,
  };
}
