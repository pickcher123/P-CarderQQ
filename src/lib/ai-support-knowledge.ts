export type SupportCategory =
  | 'rules'
  | 'shipping'
  | 'buyback'
  | 'order_lookup'
  | 'fairness'
  | 'account';

export type SupportIntent =
  | 'order_lookup'
  | 'shipping'
  | 'buyback'
  | 'rules'
  | 'fairness'
  | 'account'
  | 'pools'
  | 'human_handoff'
  | 'general';

export interface SupportFaqItem {
  id: string;
  category: SupportCategory;
  title: string;
  question: string;
  answer: string;
  keywords: string[];
  actionLabel?: string;
  actionHref?: string;
  enabled: boolean;
  priority: number;
}

export interface SupportKnowledgeConfig {
  enabled: boolean;
  lineAutoReplyEnabled: boolean;
  useGeminiFallback: boolean;
  departmentName: string;
  serviceHours: string;
  shippingSchedule: string;
  shippingDaysOfWeek: number[]; // 0=日, 1=一, 2=二, 3=三, 4=四, 5=五, 6=六 (預設 [1, 4] 週一/週四)
  shippingFeeText: string;
  buybackPolicyText: string;
  custodyLimitText: string;
  welcomeMessage: string;
  humanHandoffMessage: string;
  faqItems: SupportFaqItem[];
  updatedAt?: string;
  updatedBy?: string;
}

export const SUPPORT_CATEGORY_META: Record<
  SupportCategory,
  { label: string; shortLabel: string; emoji: string }
> = {
  rules: { label: '玩法與規則', shortLabel: '玩法規則', emoji: '📖' },
  shipping: { label: '出貨日與運費', shortLabel: '出貨日', emoji: '📦' },
  buyback: { label: '買回與轉點機制', shortLabel: '買回機制', emoji: '💎' },
  order_lookup: { label: '查單與物流引導', shortLabel: '查單引導', emoji: '🔍' },
  fairness: { label: '公平驗證與斷線保護', shortLabel: '公平驗證', emoji: '⚖️' },
  account: { label: '點數與會員權益', shortLabel: '會員點數', emoji: '👑' },
};

export const DEFAULT_FAQ_ITEMS: SupportFaqItem[] = [
  {
    id: 'faq-shipping-schedule',
    category: 'shipping',
    title: '固定出貨日與配送時效',
    question: '什麼時候出貨？申請寄送後多久會收到？',
    answer:
      '📦【固定出貨日】每週一、週四為倉庫固定出貨日（若遇國定假日順延至次一工作日）。\n' +
      '• 包裝規格：所有實體卡皆免費加裝專業保護套並採防震氣泡加固包裝。\n' +
      '• 配送時間：寄出後超商（7-11）與宅配約 2～3 個工作天送達指定門市或地址。\n' +
      '• 查件方式：寄出後系統會更新物流單號，請至「會員中心 → 出貨紀錄」一鍵複製單號或直接開啟 7-11 查件。',
    keywords: ['出貨日', '幾天出貨', '什麼時候出貨', '出貨時間', '寄出', '多久會到', '配送', '寄送時間', '超商', '7-11', '宅配'],
    actionLabel: '前往查看出貨紀錄',
    actionHref: '/profile?tab=shipping',
    enabled: true,
    priority: 100,
  },
  {
    id: 'faq-shipping-fee',
    category: 'shipping',
    title: '運費標準、免運資格與保管期限',
    question: '運費怎麼計算？哪些情況可以免運？卡片能放多久？',
    answer:
      '🚚【運費與免運標準】\n' +
      '• 7-11 超商取貨／宅配／郵寄：每筆運單手續費固定為 60 鑽石（單筆最多可合併寄出 400 張卡）。\n' +
      '• 免運資格：選擇「面交自取」免運費；達標享有免運權益之 VIP 會員等級亦享免運。\n' +
      '• 保管期限：藏品入庫後享最長 180 天（6 個月）24H 恆溫防潮免費保管，請於期限內申請寄送或買回。',
    keywords: ['運費', '免運', '手續費', '面交', '自取', '保管', '放多久', '180天', '合併出貨'],
    actionLabel: '前往我的收藏庫申請出貨',
    actionHref: '/collection',
    enabled: true,
    priority: 95,
  },
  {
    id: 'faq-buyback-policy',
    category: 'buyback',
    title: '卡片買回折數與會員回饋',
    question: '卡片買回（轉點）怎麼算？可以換現金嗎？',
    answer:
      '💎【站內買回規則】\n' +
      '• 實體評級卡／簽名卡／球卡：全站統一享「檯面價 90% 即時買回換鑽石」（GodPack 一番賞買回再依會員階級加贈 0%～10% 紅利 P+ 點）。\n' +
      '• 隨機球員普／特卡：每張固定 40 鑽石（或卡片標示之面額）一鍵即時買回。\n' +
      '• 操作路徑：前往「我的卡庫（收藏庫）」勾選卡片即可一鍵即時入帳（單次最多 50 張）。買回點數為站內鑽石，僅限站內使用，不可折換現金。',
    keywords: ['買回', '賣回', '回收', '轉點', '折數', '9折', '90%', '8折', '換鑽', '普特卡', '40鑽', '折現', '提現'],
    actionLabel: '前往卡庫即時買回',
    actionHref: '/collection',
    enabled: true,
    priority: 100,
  },
  {
    id: 'faq-order-lookup',
    category: 'order_lookup',
    title: '如何查詢出貨進度與交易紀錄',
    question: '怎麼查我的訂單、物流單號與抽卡紀錄？',
    answer:
      '🔍【快速查單三步驟】\n' +
      '1. 登入官網後點擊右上角進入「會員中心（/profile）」。\n' +
      '2. 查詢實體出貨進度與物流單號：切換至「出貨紀錄」分頁，可查看狀態（待處理／處理中／已出貨）並一鍵複製 7-11 交貨便單號查詢物流。\n' +
      '3. 查詢儲值、抽卡與買回明細：切換至「交易紀錄」分頁即可查看每筆點數異動與 Provably Fair 公平驗證碼。\n' +
      '※ 若您已於站內登入，直接輸入「查單」即可由 AI 客服即時幫您顯示最新出貨狀態！',
    keywords: ['查單', '查訂單', '訂單狀態', '物流', '單號', '包裹', '寄了嗎', '出貨進度', '出貨查詢', '交貨便'],
    actionLabel: '開啟我的出貨紀錄',
    actionHref: '/profile?tab=shipping',
    enabled: true,
    priority: 100,
  },
  {
    id: 'faq-game-rules',
    category: 'rules',
    title: '平台核心玩法與活動介紹',
    question: 'P+Carder 有哪些玩法？許願卡包與一番賞差在哪？',
    answer:
      '🃏【P+Carder 核心玩法一覽】\n' +
      '• 許願池（Wish Pack｜主打創新）：自由從實體卡庫挑選 1～10 張心儀目標卡自組卡包，可自訂單抽鑽石（定價）或目標勝率（定率），分為「初級・小資場（B+C 賞最高 50%）」與「中級・經典場（A 賞搭 B/C/D 副獎）」（每抽回饋 10% P+ 紅利，享 3 抽 97 折／10 抽 95 折），以及「高級・決戰場（2～10 張 A+B 賞 100% 全實卡對決、單張最高 90%）」；另支援 5 分鐘鎖卡保護與 P+ 紅利 1:1 免費兌換實體卡！\n' +
      '• GodPack 一番賞（限量盲盒）：公開固定總抽數、剩餘抽數與完整五色賞單（黑金 SP／金 A／銀 B／銅 C／星光 D），抽完最後一抽額外帶走「最後賞（LAST PRIZE）」，且每抽享 P+ 紅利回饋，支援撕包與滑動咪牌體驗。\n' +
      '• 每日免費抽獎：包含「每日 Bingo（每晚 22:00 搶號、隔晚 21:00 開獎免費抽鑽石）」與「VIP 每日專屬寶箱（近 5 日儲值達標免費開箱抽鑽石、加碼券與實體卡）」。',
    keywords: ['規則', '玩法', '怎麼玩', '新手', '一番賞', 'godpack', '許願', 'wish', '初級', '中級', '高級', '決戰場', 'bingo', '賓果', '寶箱', '鎖卡', '咪牌', '最後賞'],
    actionLabel: '查看完整新手教學',
    actionHref: '/guide',
    enabled: true,
    priority: 95,
  },
  {
    id: 'faq-points-vip',
    category: 'account',
    title: '鑽石與紅利 P+ 點 1:1 兌換與 VIP 權益',
    question: '鑽石和紅利 P+ 點有什麼不同？會員等級有什麼福利？',
    answer:
      '👑【雙軌點數與 VIP 權益】\n' +
      '• 鑽石：儲值與卡片買回專用代幣，可用於許願池、GodPack 一番賞抽卡及支付出貨手續費（單筆儲值滿額享最高 6% 加贈）。\n' +
      '• 紅利 P+ 點（1:1 紅利保底）：透過抽卡回饋與 VIP 返點累積，1 點 P+ 紅利即等值 NT$1 兌換額度，達標即可在許願池直接免費兌換實體卡片帶回家！\n' +
      '• VIP 專屬權益：依等級享 0%～10% 消費回饋、許願池免費 5 分鐘鎖卡額度、達標解鎖 VIP 每日白銀／黃金／傳奇寶箱與免運優惠。',
    keywords: ['鑽石', 'p點', 'p+', '紅利', '兌換', '1:1', 'vip', '會員等級', '回饋', '寶箱', '儲值', '加贈'],
    actionLabel: '查看我的 VIP 權益',
    actionHref: '/profile?tab=vip',
    enabled: true,
    priority: 85,
  },
  {
    id: 'faq-fairness-disconnect',
    category: 'fairness',
    title: '抽卡斷線保護與公平驗證機制',
    question: '抽卡到一半斷線或閃退怎麼辦？怎麼驗證沒有暗箱操作？',
    answer:
      '⚖️【斷線保護與可驗證公平】\n' +
      '• 原子交易保護：一旦扣點成功，卡片已於伺服器端即時鎖定並存入「我的收藏庫」，就算斷網或閃退也 100% 不會遺失，重新登入收藏庫或交易紀錄即可查看。\n' +
      '• Provably Fair + Base 公鏈存證：每筆開獎採 SHA-256 / HMAC-SHA256 事前承諾演算法，並定期將雜湊打包上鏈至 Base 公鏈，隨時可至「公平驗證中心」公開核驗。',
    keywords: ['斷線', '閃退', '扣點', '沒拿到', '公平', '驗證', '公鏈', '暗箱', '作弊', '機率', 'sha256'],
    actionLabel: '前往公平驗證中心',
    actionHref: '/fairness',
    enabled: true,
    priority: 90,
  },
];

export const DEFAULT_SUPPORT_CONFIG: SupportKnowledgeConfig = {
  enabled: true,
  lineAutoReplyEnabled: true,
  useGeminiFallback: true,
  departmentName: 'P+Carder AI 一線客服',
  serviceHours: '每日 11:00–18:00（非服務時段由 AI 客服 24H 即時應答）',
  shippingSchedule: '每週一、週四固定出貨（遇國定假日順延至次一工作日），寄出後超商約 2～3 天配達。',
  shippingDaysOfWeek: [1, 4],
  shippingFeeText: '7-11 超商／宅配／郵寄每筆 60 鑽石；面交自取與免運 VIP 等級免運費。',
  buybackPolicyText:
    '全站實體卡統一享檯面價 90% 即時買回換鑽石（GodPack 一番賞另享會員階級 0%～10% P+ 紅利回饋）；隨機球員普／特卡固定 40 鑽（或標示面額）買回；買回僅發放站內鑽石，不可折換現金。',
  custodyLimitText: '藏品入庫日起享 180 天（6 個月）24H 恆溫防潮免費保管。',
  welcomeMessage:
    '您好！歡迎來到 P+Carder AI 一線客服 ✨\n我可以 24 小時即時為您解答「玩法規則、固定出貨日、買回機制、即時查單引導」。請直接點擊下方快捷主題，或輸入您的問題！',
  humanHandoffMessage:
    '沒問題！若您遇到儲值異常、包裹破損、或需要專人核對訂單細節，請點擊「轉交真人客服」留下您的問題與單號，真人客服將於每日 11:00–18:00 優先為您處理。',
  faqItems: DEFAULT_FAQ_ITEMS,
};

const WEEKDAY_LABELS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

/**
 * 依據台北時間 (UTC+8) 推算「下一個固定出貨日」文字說明
 */
export function getNextShippingDaySummary(shippingDays: number[] = [1, 4], now: Date = new Date()): string {
  const validDays = Array.from(
    new Set(
      (Array.isArray(shippingDays) && shippingDays.length > 0 ? shippingDays : [1, 4])
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);

  if (validDays.length === 0) return '每週一、週四固定出貨';

  // 轉換至台北時區 (UTC+8)
  const taipeiMs = now.getTime() + 8 * 60 * 60 * 1000;
  const taipeiDate = new Date(taipeiMs);
  const currentWeekday = taipeiDate.getUTCDay();
  const currentHour = taipeiDate.getUTCHours();

  // 若當天是出貨日且在中午 12:00 前，視為當日梯次；否則往後找最近一個出貨日
  for (let offset = 0; offset <= 7; offset++) {
    const candidateDay = (currentWeekday + offset) % 7;
    if (!validDays.includes(candidateDay)) continue;
    if (offset === 0 && currentHour >= 12) continue;

    const target = new Date(taipeiMs + offset * 24 * 60 * 60 * 1000);
    const month = target.getUTCMonth() + 1;
    const day = target.getUTCDate();
    const label = WEEKDAY_LABELS[candidateDay];
    if (offset === 0) {
      return `今日（${month}/${day} ${label}）為固定出貨日（中午 12:00 前申請之訂單優先排入本梯次）`;
    }
    return `最近一梯次固定出貨日預計為 ${month}/${day}（${label}）`;
  }

  return `固定出貨日為每週 ${validDays.map((d) => WEEKDAY_LABELS[d]).join('、')}`;
}

export function normalizeSupportConfig(raw?: Partial<SupportKnowledgeConfig> | null): SupportKnowledgeConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SUPPORT_CONFIG, faqItems: DEFAULT_FAQ_ITEMS.map((i) => ({ ...i })) };
  }

  const faqItems: SupportFaqItem[] = Array.isArray(raw.faqItems) && raw.faqItems.length > 0
    ? raw.faqItems
        .filter((item): item is SupportFaqItem => Boolean(item && typeof item === 'object' && item.question && item.answer))
        .map((item, idx) => ({
          id: String(item.id || `faq-${idx + 1}`).trim(),
          category: (['rules', 'shipping', 'buyback', 'order_lookup', 'fairness', 'account'].includes(item.category)
            ? item.category
            : 'rules') as SupportCategory,
          title: String(item.title || item.question).trim().slice(0, 80),
          question: String(item.question).trim().slice(0, 200),
          answer: String(item.answer).trim().slice(0, 2000),
          keywords: Array.isArray(item.keywords)
            ? item.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 30)
            : [],
          actionLabel: item.actionLabel ? String(item.actionLabel).trim().slice(0, 40) : undefined,
          actionHref: item.actionHref ? String(item.actionHref).trim().slice(0, 120) : undefined,
          enabled: item.enabled !== false,
          priority: Number.isFinite(Number(item.priority)) ? Number(item.priority) : 50,
        }))
    : DEFAULT_FAQ_ITEMS.map((i) => ({ ...i }));

  const shippingDays = Array.isArray(raw.shippingDaysOfWeek)
    ? raw.shippingDaysOfWeek.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : DEFAULT_SUPPORT_CONFIG.shippingDaysOfWeek;

  return {
    enabled: raw.enabled !== false,
    lineAutoReplyEnabled: raw.lineAutoReplyEnabled !== false,
    useGeminiFallback: raw.useGeminiFallback !== false,
    departmentName: String(raw.departmentName || DEFAULT_SUPPORT_CONFIG.departmentName).trim().slice(0, 60),
    serviceHours: String(raw.serviceHours || DEFAULT_SUPPORT_CONFIG.serviceHours).trim().slice(0, 120),
    shippingSchedule: String(raw.shippingSchedule || DEFAULT_SUPPORT_CONFIG.shippingSchedule).trim().slice(0, 400),
    shippingDaysOfWeek: shippingDays.length > 0 ? shippingDays : [1, 4],
    shippingFeeText: String(raw.shippingFeeText || DEFAULT_SUPPORT_CONFIG.shippingFeeText).trim().slice(0, 400),
    buybackPolicyText: String(raw.buybackPolicyText || DEFAULT_SUPPORT_CONFIG.buybackPolicyText).trim().slice(0, 600),
    custodyLimitText: String(raw.custodyLimitText || DEFAULT_SUPPORT_CONFIG.custodyLimitText).trim().slice(0, 300),
    welcomeMessage: String(raw.welcomeMessage || DEFAULT_SUPPORT_CONFIG.welcomeMessage).trim().slice(0, 600),
    humanHandoffMessage: String(raw.humanHandoffMessage || DEFAULT_SUPPORT_CONFIG.humanHandoffMessage).trim().slice(0, 600),
    faqItems,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}
