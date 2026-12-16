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
  | 'wishDraws'
  | 'tierBHits'
  | 'tierAHits'
  | 'cardCount'
  | 'totalDraws'
  | 'legends'
  | 'quickSells'
  | 'totalSpent'
  | 'dailyActivity';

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
  rewardPPoints: number; // 輕量鼓勵 P+ 紅利獎勵（10 ~ 300 P+）
  rarity: AchievementRarity;
  flavorText: string;
  actionLink: string;
  actionText: string;
}

export interface AchievementMetrics {
  wishDraws: number;
  tierBHits: number;
  tierAHits: number;
  cardCount: number;
  totalDraws: number;
  legends: number;
  quickSells: number;
  totalSpent: number;
  dailyActivity: number;
}

export interface EvaluatedAchievement extends AchievementDefinition {
  current: number;
  unlocked: boolean;
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  // === 1. 許願開包（Wish Pack） ===
  {
    id: 'wish-first',
    title: '許願啟程',
    category: '許願開包',
    iconKey: 'sparkles',
    condition: '在 Wish Pack 完成首次開包',
    metricKey: 'wishDraws',
    target: 1,
    unit: '次',
    points: 10,
    rewardPPoints: 10,
    rarity: 'common',
    flavorText: '親手裝入第一張夢幻大獎，開啟專屬你的許願開包之旅。',
    actionLink: '/wish-pack',
    actionText: '前往許願包',
  },
  {
    id: 'wish-10',
    title: '許願常客',
    category: '許願開包',
    iconKey: 'flame',
    condition: 'Wish Pack 累計開包 10 次',
    metricKey: 'wishDraws',
    target: 10,
    unit: '次',
    points: 20,
    rewardPPoints: 25,
    rarity: 'common',
    flavorText: '熟練掌握單抽價與機率節奏，每一包都充滿期待。',
    actionLink: '/wish-pack',
    actionText: '前往許願包',
  },
  {
    id: 'wish-50',
    title: '許願達人',
    category: '許願開包',
    iconKey: 'trophy',
    condition: 'Wish Pack 累計開包 50 次',
    metricKey: 'wishDraws',
    target: 50,
    unit: '次',
    points: 45,
    rewardPPoints: 80,
    rarity: 'rare',
    flavorText: '無數次精準佈局與撕包體驗，你是許願戰場的真正高手。',
    actionLink: '/wish-pack',
    actionText: '前往許願包',
  },
  {
    id: 'wish-hit-b',
    title: '精準狩獵',
    category: '許願開包',
    iconKey: 'award',
    condition: '收藏庫獲得 1 張 B 賞精選卡',
    metricKey: 'tierBHits',
    target: 1,
    unit: '張',
    points: 30,
    rewardPPoints: 50,
    rarity: 'rare',
    flavorText: '銀光乍現，高價精選卡正式收入囊中！',
    actionLink: '/wish-pack',
    actionText: '前往許願包',
  },
  {
    id: 'wish-hit-a',
    title: '天選歐皇',
    category: '許願開包',
    iconKey: 'crown',
    condition: '收藏庫獲得 1 張 A 賞頂級大獎',
    metricKey: 'tierAHits',
    target: 1,
    unit: '張',
    points: 60,
    rewardPPoints: 150,
    rarity: 'epic',
    flavorText: '金光衝擊波綻放全場！親手許下的夢幻 A 賞此刻成真。',
    actionLink: '/wish-pack',
    actionText: '前往許願包',
  },

  // === 2. 抽卡與收藏 ===
  {
    id: 'first-card',
    title: '初次收藏',
    category: '抽卡收藏',
    iconKey: 'package',
    condition: '收藏庫獲得第 1 張卡片',
    metricKey: 'cardCount',
    target: 1,
    unit: '張',
    points: 10,
    rewardPPoints: 10,
    rarity: 'common',
    flavorText: '第一張收入收藏庫的卡牌，是偉大收藏家生涯的起點。',
    actionLink: '/draw',
    actionText: '前往抽卡',
  },
  {
    id: 'collection-15',
    title: '藏家入門',
    category: '抽卡收藏',
    iconKey: 'library',
    condition: '收藏庫達到 15 張卡片',
    metricKey: 'cardCount',
    target: 15,
    unit: '張',
    points: 20,
    rewardPPoints: 25,
    rarity: 'common',
    flavorText: '卡冊的第一章逐漸豐盈，屬於你的收藏版圖正在成形。',
    actionLink: '/collection',
    actionText: '查看收藏庫',
  },
  {
    id: 'collection-50',
    title: '資深館長',
    category: '抽卡收藏',
    iconKey: 'archive',
    condition: '收藏庫達到 50 張卡片',
    metricKey: 'cardCount',
    target: 50,
    unit: '張',
    points: 40,
    rewardPPoints: 60,
    rarity: 'rare',
    flavorText: '滿滿的珍藏陳列於展櫃之中，每一張都代表一次熱血開包。',
    actionLink: '/collection',
    actionText: '查看收藏庫',
  },
  {
    id: 'draw-50',
    title: '開包狂熱',
    category: '抽卡收藏',
    iconKey: 'zap',
    condition: '全站累計開包（Wish + God Pack）達 50 次',
    metricKey: 'totalDraws',
    target: 50,
    unit: '次',
    points: 40,
    rewardPPoints: 60,
    rarity: 'rare',
    flavorText: '撕開鋁箔封口的清脆聲響，早已成為最令人著迷的節奏。',
    actionLink: '/draw',
    actionText: '前往抽卡',
  },
  {
    id: 'legend-5',
    title: '傳奇殿堂',
    category: '抽卡收藏',
    iconKey: 'crown',
    condition: '收藏庫擁有 5 張傳奇／A 賞大獎卡',
    metricKey: 'legends',
    target: 5,
    unit: '張',
    points: 100,
    rewardPPoints: 300,
    rarity: 'legendary',
    flavorText: '頂級神卡齊聚一堂，你已是全站藏家仰望的傳奇存在。',
    actionLink: '/collection',
    actionText: '查看收藏庫',
  },

  // === 3. 消費與資產 ===
  {
    id: 'quicksell-5',
    title: '靈活週轉',
    category: '消費資產',
    iconKey: 'refresh',
    condition: '使用收藏庫快速轉點 5 次',
    metricKey: 'quickSells',
    target: 5,
    unit: '次',
    points: 15,
    rewardPPoints: 15,
    rarity: 'common',
    flavorText: '善用站內即時回收，將重複卡片化為下一次衝擊大獎的彈藥。',
    actionLink: '/collection',
    actionText: '前往收藏庫',
  },
  {
    id: 'spent-10k',
    title: '萬鑽藏家',
    category: '消費資產',
    iconKey: 'gem',
    condition: '全站累計消費達 10,000 鑽石',
    metricKey: 'totalSpent',
    target: 10000,
    unit: '鑽',
    points: 35,
    rewardPPoints: 50,
    rarity: 'rare',
    flavorText: '正式邁入進階藏家行列，會員消費回饋同步累積中。',
    actionLink: '/draw',
    actionText: '前往抽卡',
  },
  {
    id: 'spent-100k',
    title: '十萬大戶',
    category: '消費資產',
    iconKey: 'gem',
    condition: '全站累計消費達 100,000 鑽石',
    metricKey: 'totalSpent',
    target: 100000,
    unit: '鑽',
    points: 75,
    rewardPPoints: 150,
    rarity: 'epic',
    flavorText: '出手果斷大氣，尊榮大師級藏家風範展露無遺。',
    actionLink: '/profile',
    actionText: '查看會員等級',
  },
  {
    id: 'spent-500k',
    title: '殿堂尊榮',
    category: '消費資產',
    iconKey: 'pplus',
    condition: '全站累計消費達 500,000 鑽石',
    metricKey: 'totalSpent',
    target: 500000,
    unit: '鑽',
    points: 120,
    rewardPPoints: 300,
    rarity: 'legendary',
    flavorText: '站上殿堂級玩家之巔，享受全站最尊榮的回饋禮遇。',
    actionLink: '/profile',
    actionText: '查看會員等級',
  },

  // === 4. 每日互動 ===
  {
    id: 'wheel-first',
    title: '幸運啟動',
    category: '每日互動',
    iconKey: 'dices',
    condition: '完成 1 次每日幸運轉盤或簽到',
    metricKey: 'dailyActivity',
    target: 1,
    unit: '次',
    points: 10,
    rewardPPoints: 10,
    rarity: 'common',
    flavorText: '每天花三秒轉一下，免費好禮與好運天天上門。',
    actionLink: '/draw',
    actionText: '開啟轉盤',
  },
  {
    id: 'wheel-15',
    title: '天天報到',
    category: '每日互動',
    iconKey: 'ticket',
    condition: '累計完成 15 次每日轉盤或簽到',
    metricKey: 'dailyActivity',
    target: 15,
    unit: '次',
    points: 40,
    rewardPPoints: 60,
    rarity: 'rare',
    flavorText: '持之以恆的鐵粉卡友，每日幸運都與你同行！',
    actionLink: '/draw',
    actionText: '開啟轉盤',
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

  const wishDraws = transactions.filter(
    (t) => t.section === 'wish-pack' && t.transactionType === 'Draw'
  ).length;

  const totalDraws = transactions.filter(
    (t) => t.section === 'draw' || t.section === 'wish-pack' || t.transactionType === 'Draw'
  ).length;

  const tierAHits = activeCards.filter(
    (c) => c.tierCode === 'A' || c.rarity === 'legendary'
  ).length;

  const tierBHits = activeCards.filter((c) => c.tierCode === 'B').length;

  const dailyActivity = Math.max(
    Number(userProfile.dailyWheelSpins || 0),
    Number(userProfile.checkInStreak || 0),
    userProfile.lastDailyWheelDate ? 1 : 0
  );

  return {
    wishDraws,
    tierBHits,
    tierAHits,
    cardCount: activeCards.length,
    totalDraws,
    legends: tierAHits,
    quickSells: transactions.filter((t) => t.transactionType === 'QuickSell').length,
    totalSpent: Number(userProfile.totalSpent || 0),
    dailyActivity,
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
