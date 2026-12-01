export type AchievementRarity = 'common' | 'rare' | 'epic' | 'legendary';

export type AchievementIconKey =
  | 'package'
  | 'library'
  | 'archive'
  | 'crown'
  | 'sparkles'
  | 'trophy'
  | 'zap'
  | 'dices'
  | 'ticket'
  | 'users'
  | 'refresh'
  | 'gem'
  | 'pplus'
  | 'flame'
  | 'award'
  | 'share';

export type AchievementMetricKey =
  | 'cardCount'
  | 'legends'
  | 'foils'
  | 'draws'
  | 'bets'
  | 'luckyBags'
  | 'groupBreaks'
  | 'quickSells'
  | 'diamonds'
  | 'totalSpent'
  | 'bonusHeld'
  | 'referralCount';

export interface AchievementDefinition {
  id: string;
  title: string;
  category: string;
  iconKey: AchievementIconKey;
  condition: string;
  metricKey: AchievementMetricKey;
  target: number;
  unit: string;
  points: number; // AP (成就積分)
  rewardPPoints: number; // 實際可領取的 P+ 紅利獎勵
  rarity: AchievementRarity;
  flavorText: string;
  actionLink: string;
  actionText: string;
}

export interface AchievementMetrics {
  cardCount: number;
  legends: number;
  foils: number;
  draws: number;
  bets: number;
  luckyBags: number;
  groupBreaks: number;
  quickSells: number;
  diamonds: number;
  totalSpent: number;
  bonusHeld: number;
  referralCount: number;
}

export interface EvaluatedAchievement extends AchievementDefinition {
  current: number;
  unlocked: boolean;
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  // === 收藏 ===
  {
    id: 'first-card',
    title: '初次啼聲',
    category: '收藏',
    iconKey: 'package',
    condition: '獲得第一張卡片',
    metricKey: 'cardCount',
    target: 1,
    unit: '張',
    points: 10,
    rewardPPoints: 50,
    rarity: 'common',
    flavorText: '第一張收入口袋的卡牌，正是偉大收藏家生涯的基石。',
    actionLink: '/draw',
    actionText: '前往抽卡',
  },
  {
    id: 'collection-15',
    title: '初具規模',
    category: '收藏',
    iconKey: 'library',
    condition: '收藏達到 15 張卡片',
    metricKey: 'cardCount',
    target: 15,
    unit: '張',
    points: 20,
    rewardPPoints: 100,
    rarity: 'common',
    flavorText: '卡冊的第一章逐漸豐盈，屬於你的收藏版圖正在成形。',
    actionLink: '/collection',
    actionText: '查看收藏庫',
  },
  {
    id: 'collection-50',
    title: '資深館長',
    category: '收藏',
    iconKey: 'library',
    condition: '收藏達到 50 張卡片',
    metricKey: 'cardCount',
    target: 50,
    unit: '張',
    points: 40,
    rewardPPoints: 200,
    rarity: 'rare',
    flavorText: '卡冊已漸漸充實，每一頁都記錄著滿滿的熱情與回憶。',
    actionLink: '/collection',
    actionText: '查看收藏庫',
  },
  {
    id: 'collector-max',
    title: '收藏之巔',
    category: '收藏',
    iconKey: 'archive',
    condition: '收藏達到 200 張卡片',
    metricKey: 'cardCount',
    target: 200,
    unit: '張',
    points: 100,
    rewardPPoints: 600,
    rarity: 'legendary',
    flavorText: '藏品汗牛充棟，這是一座專屬於你的微型卡牌博物館。',
    actionLink: '/collection',
    actionText: '瞻仰卡冊',
  },

  // === 抽卡 ===
  {
    id: 'draw-10',
    title: '初探卡池',
    category: '抽卡',
    iconKey: 'flame',
    condition: '累計抽卡 10 次',
    metricKey: 'draws',
    target: 10,
    unit: '次',
    points: 15,
    rewardPPoints: 80,
    rarity: 'common',
    flavorText: '撕開卡包的清脆聲響，正式點燃追求神卡的熱血。',
    actionLink: '/draw',
    actionText: '前往抽卡',
  },
  {
    id: 'draw-100',
    title: '百抽老將',
    category: '抽卡',
    iconKey: 'zap',
    condition: '累計抽卡 100 次',
    metricKey: 'draws',
    target: 100,
    unit: '次',
    points: 50,
    rewardPPoints: 300,
    rarity: 'epic',
    flavorText: '百次開包歷練，你已深諳每一座卡池的機率節奏。',
    actionLink: '/draw',
    actionText: '繼續挑戰',
  },
  {
    id: 'super-draw',
    title: '千抽傳說',
    category: '抽卡',
    iconKey: 'zap',
    condition: '累計抽卡 1,000 次',
    metricKey: 'draws',
    target: 1000,
    unit: '次',
    points: 120,
    rewardPPoints: 1000,
    rarity: 'legendary',
    flavorText: '千次抽卡淬煉出的鋼鐵意志，是全站最堅定的信仰者。',
    actionLink: '/draw',
    actionText: '前往抽卡',
  },

  // === 稀有度 ===
  {
    id: 'foil-lover',
    title: '萬中選一',
    category: '稀有度',
    iconKey: 'sparkles',
    condition: '獲得 1 張亮面閃卡',
    metricKey: 'foils',
    target: 1,
    unit: '張',
    points: 20,
    rewardPPoints: 100,
    rarity: 'rare',
    flavorText: '閃耀動人的折射虹光，是卡迷心中永不褪色的浪漫。',
    actionLink: '/draw',
    actionText: '尋覓閃卡',
  },
  {
    id: 'legend-collector',
    title: '傳奇見證者',
    category: '稀有度',
    iconKey: 'crown',
    condition: '獲得 1 張傳奇卡',
    metricKey: 'legends',
    target: 1,
    unit: '張',
    points: 25,
    rewardPPoints: 150,
    rarity: 'rare',
    flavorText: '金光驟閃之時，命定傳奇已烙印在卡盒之中。',
    actionLink: '/draw',
    actionText: '挑戰傳奇',
  },
  {
    id: 'lucky-star',
    title: '強運體質',
    category: '稀有度',
    iconKey: 'sparkles',
    condition: '獲得 5 張傳奇卡',
    metricKey: 'legends',
    target: 5,
    unit: '張',
    points: 60,
    rewardPPoints: 350,
    rarity: 'epic',
    flavorText: '被幸運女神長期眷顧，五度打破機率天花板。',
    actionLink: '/draw',
    actionText: '延續歐氣',
  },
  {
    id: 'legend-20',
    title: '傳說級收藏家',
    category: '稀有度',
    iconKey: 'trophy',
    condition: '獲得 20 張傳奇卡',
    metricKey: 'legends',
    target: 20,
    unit: '張',
    points: 120,
    rewardPPoints: 1000,
    rarity: 'legendary',
    flavorText: '傳說已然成為常態，任何頂級藏品皆難逃你的法眼。',
    actionLink: '/draw',
    actionText: '傳奇之路',
  },

  // === 拼卡 ===
  {
    id: 'bet-first',
    title: '初登牌桌',
    category: '拼卡',
    iconKey: 'dices',
    condition: '參與拼卡 5 次',
    metricKey: 'bets',
    target: 5,
    unit: '次',
    points: 15,
    rewardPPoints: 80,
    rarity: 'common',
    flavorText: '轉動命運轉盤的那一刻，心跳與金光同時加速。',
    actionLink: '/bet',
    actionText: '前往拼卡',
  },
  {
    id: 'bet-master',
    title: '拼卡大師',
    category: '拼卡',
    iconKey: 'dices',
    condition: '參與拼卡 50 次',
    metricKey: 'bets',
    target: 50,
    unit: '次',
    points: 45,
    rewardPPoints: 250,
    rarity: 'rare',
    flavorText: '在勝負毫釐之間遊刃有餘，掌握拼卡桌上的絕對節奏。',
    actionLink: '/bet',
    actionText: '參與拼卡',
  },
  {
    id: 'bet-legend',
    title: '拼卡之神',
    category: '拼卡',
    iconKey: 'dices',
    condition: '參與拼卡 200 次',
    metricKey: 'bets',
    target: 200,
    unit: '次',
    points: 100,
    rewardPPoints: 800,
    rarity: 'legendary',
    flavorText: '拼卡桌上的不敗神話，每一次出牌都令全場屏息。',
    actionLink: '/bet',
    actionText: '封神之戰',
  },

  // === 活動 ===
  {
    id: 'lucky-bag-pro',
    title: '福袋達人',
    category: '活動',
    iconKey: 'ticket',
    condition: '購買福袋 10 次',
    metricKey: 'luckyBags',
    target: 10,
    unit: '次',
    points: 35,
    rewardPPoints: 200,
    rarity: 'rare',
    flavorText: '拆開未知驚喜的瞬間，正是收藏最令人心跳加速的魔法。',
    actionLink: '/lucky-bags',
    actionText: '搶購福袋',
  },
  {
    id: 'break-pioneer',
    title: '團拆先鋒',
    category: '活動',
    iconKey: 'users',
    condition: '參與團拆 5 次',
    metricKey: 'groupBreaks',
    target: 5,
    unit: '次',
    points: 35,
    rewardPPoints: 200,
    rarity: 'rare',
    flavorText: '與志同道合的卡友一同開箱，同享揭曉名卡的震撼與狂歡。',
    actionLink: '/group-break',
    actionText: '加入團拆',
  },

  // === 資產與管理 ===
  {
    id: 'sell-king',
    title: '快速轉點王',
    category: '資產',
    iconKey: 'refresh',
    condition: '使用快速轉點 10 次',
    metricKey: 'quickSells',
    target: 10,
    unit: '次',
    points: 20,
    rewardPPoints: 100,
    rarity: 'common',
    flavorText: '靈活調度手頭資源，將暫不需要的卡片瞬間轉化為新戰力。',
    actionLink: '/collection',
    actionText: '資產管理',
  },
  {
    id: 'wealthy',
    title: '晶鑽大亨',
    category: '資產',
    iconKey: 'gem',
    condition: '累計消費達 50,000 鑽石',
    metricKey: 'totalSpent',
    target: 50000,
    unit: '💎',
    points: 60,
    rewardPPoints: 400,
    rarity: 'epic',
    flavorText: '深不見底的晶鑽實力，足以在任何頂級卡池縱橫捭闔。',
    actionLink: '/vip',
    actionText: '查看 VIP 權益',
  },
  {
    id: 'p-plus-pro',
    title: '紅利大富翁',
    category: '資產',
    iconKey: 'pplus',
    condition: '持有或累計獲得 50,000 P+ 紅利',
    metricKey: 'bonusHeld',
    target: 50000,
    unit: 'P+',
    points: 80,
    rewardPPoints: 500,
    rarity: 'epic',
    flavorText: '豐厚的紅利點數入帳，這是對尊榮會員最崇高的禮遇。',
    actionLink: '/bet',
    actionText: '前往兌換獎品',
  },
  {
    id: 'referral-ambassador',
    title: '卡友領路人',
    category: '活動',
    iconKey: 'share',
    condition: '成功推薦 3 位好友加入',
    metricKey: 'referralCount',
    target: 3,
    unit: '人',
    points: 45,
    rewardPPoints: 300,
    rarity: 'rare',
    flavorText: '獨樂樂不如眾樂樂，攜手好友一同踏入收藏殿堂。',
    actionLink: '/profile',
    actionText: '查看推薦碼',
  },
];

export function computeAchievementMetrics(input: {
  userProfile?: Record<string, any> | null;
  userCards?: Array<Record<string, any>> | null;
  transactions?: Array<Record<string, any>> | null;
}): AchievementMetrics {
  const userProfile = input.userProfile || {};
  const userCards = Array.isArray(input.userCards) ? input.userCards : [];
  const transactions = Array.isArray(input.transactions) ? input.transactions : [];

  const activeCards = userCards.filter(
    (c) => !c.isRecycled && !c.redeemedAsPoints && c.status !== 'recycled'
  );

  return {
    cardCount: activeCards.length,
    legends: activeCards.filter((c) => c.rarity === 'legendary').length,
    foils: activeCards.filter((c) => Boolean(c.isFoil)).length,
    draws: transactions.filter((t) => t.section === 'draw' || t.transactionType === 'Draw').length,
    bets: transactions.filter((t) => t.section === 'betting' || t.section === 'betting-direct').length,
    luckyBags: transactions.filter((t) => t.section === 'lucky-bag' || t.section === 'lucky_bag').length,
    groupBreaks: transactions.filter((t) => t.section === 'group-break' || t.section === 'group_break').length,
    quickSells: transactions.filter((t) => t.transactionType === 'QuickSell').length,
    diamonds: Number(userProfile.points || 0),
    totalSpent: Number(userProfile.totalSpent || 0),
    bonusHeld: Math.max(Number(userProfile.bonusPoints || 0), Number(userProfile.totalBonusEarned || 0)),
    referralCount: Math.max(Number(userProfile.referralCount || 0), Number((userProfile as any).inviteCount || 0)),
  };
}

export function evaluateAchievements(metrics: AchievementMetrics): EvaluatedAchievement[] {
  return ACHIEVEMENT_CATALOG.map((def) => {
    const current = Math.max(0, Number(metrics[def.metricKey] || 0));
    return {
      ...def,
      current,
      unlocked: current >= def.target,
    };
  });
}
