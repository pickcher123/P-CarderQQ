import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  callRabiChatCompletion,
  getGeminiApiKey,
  getProviderPriority,
} from '@/lib/rabi-ai';
import {
  DEFAULT_SUPPORT_CONFIG,
  SupportFaqItem,
  SupportIntent,
  SupportKnowledgeConfig,
  getNextShippingDaySummary,
  normalizeSupportConfig,
} from '@/lib/ai-support-knowledge';

export type SupportChannel = 'web' | 'line';
export type SupportResolvedBy =
  | 'faq_direct'
  | 'order_lookup'
  | 'pools_live'
  | 'rabi_ai'
  | 'gemini_ai'
  | 'rule_fallback'
  | 'human_handoff';

export interface SupportActionLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface SupportQuickReply {
  label: string;
  message: string;
}

export interface ShippingOrderSummary {
  id: string;
  shortId: string;
  status: string;
  statusLabel: string;
  shippingMethod: string;
  cardCount: number;
  trackingNumber?: string;
  trackingUrl?: string;
  createdAtText: string;
  fee: number;
}

export interface SupportReplyResult {
  reply: string;
  intent: SupportIntent;
  resolvedBy: SupportResolvedBy;
  needsHuman: boolean;
  actions: SupportActionLink[];
  quickReplies: SupportQuickReply[];
  orders?: ShippingOrderSummary[];
  nextShippingSummary?: string;
  supportLineUrl?: string;
}

export interface SupportChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const SEVEN_ELEVEN_TRACKING_URL = 'https://eservice.7-11.com.tw/e-tracking/search.aspx';

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: '待處理（排程打包中）',
  processing: '處理中（倉庫揀貨加固）',
  shipped: '已出貨',
  redeemed: '已核銷完成',
  cancelled: '已取消',
};

const DEFAULT_QUICK_REPLIES: SupportQuickReply[] = [
  { label: '📦 出貨日與運費', message: '請問固定出貨日與運費怎麼算？' },
  { label: '💎 買回機制', message: '卡片買回折數與回饋怎麼計算？' },
  { label: '🔍 查單引導', message: '我要查詢我的出貨訂單進度' },
  { label: '📖 玩法規則', message: '請介紹 P+Carder 玩法與許願卡包規則' },
  { label: '🙋 轉真人客服', message: '我要轉接真人客服' },
];

const AI_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'] as const;

let cachedConfig: { config: SupportKnowledgeConfig; supportLineUrl: string; expiresAt: number } | null = null;

export function invalidateSupportConfigCache() {
  cachedConfig = null;
}

export async function loadSupportConfig(): Promise<{
  config: SupportKnowledgeConfig;
  supportLineUrl: string;
}> {
  const now = Date.now();
  if (cachedConfig && cachedConfig.expiresAt > now) {
    return { config: cachedConfig.config, supportLineUrl: cachedConfig.supportLineUrl };
  }

  let config = normalizeSupportConfig(DEFAULT_SUPPORT_CONFIG);
  let supportLineUrl = 'https://line.me/R/ti/p/@288qqsyq';

  const db = getAdminDb();
  if (db) {
    try {
      const [aiSnap, mainSnap] = await Promise.all([
        db.collection('systemConfig').doc('aiSupport').get(),
        db.collection('systemConfig').doc('main').get(),
      ]);
      if (aiSnap.exists) {
        config = normalizeSupportConfig(aiSnap.data() as Partial<SupportKnowledgeConfig>);
      }
      if (mainSnap.exists) {
        const mainData = mainSnap.data() || {};
        if (typeof mainData.supportLineUrl === 'string' && mainData.supportLineUrl.trim()) {
          supportLineUrl = mainData.supportLineUrl.trim();
        }
      }
    } catch (err) {
      console.warn('[ai-support-service] Failed to load Firestore support config, using defaults:', err);
    }
  }

  cachedConfig = {
    config,
    supportLineUrl,
    expiresAt: now + 30_000,
  };

  return { config, supportLineUrl };
}

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'number') return ts;
  return 0;
}

function formatTaipeiDateTime(ms: number): string {
  if (!ms) return '近期';
  const d = new Date(ms + 8 * 60 * 60 * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

export function detectSupportIntent(rawMessage: string): SupportIntent {
  const text = rawMessage.trim().toLowerCase();

  if (/(真人|人工|專人|找客服|轉客服|客訴|投訴|儲值沒入帳|刷卡失敗|重複扣款|退款|卡片破損|寄錯|少寄|遺失)/.test(text)) {
    return 'human_handoff';
  }
  if (/(查單|查訂單|我的訂單|出貨進度|出貨狀態|寄了嗎|寄出了嗎|物流|單號|交貨便|包裹在哪|出貨查詢|訂單查詢)/.test(text)) {
    return 'order_lookup';
  }
  if (/(卡池|剩餘包數|剩幾包|機台狀態|目前卡池)/.test(text)) {
    return 'pools';
  }
  if (/(買回|賣回|回收|轉點|折數|9折|九折|8折|八折|換鑽|普特卡|40鑽|折現|換現金|提現)/.test(text)) {
    return 'buyback';
  }
  if (/(出貨日|幾天出貨|什麼時候出貨|哪天出貨|出貨時間|運費|免運|面交|自取|7-11|超商|宅配|郵寄|保管|180天|寄送|幾天會到|多久會到)/.test(text)) {
    return 'shipping';
  }
  if (/(斷線|閃退|扣點沒拿到|沒進收藏|公平|驗證|公鏈|暗箱|作弊|sha256|provably)/.test(text)) {
    return 'fairness';
  }
  if (/(鑽石|p點|p\+|紅利|vip|會員等級|等級回饋|簽到|儲值方式|怎麼儲值|推薦碼|優惠碼)/.test(text)) {
    return 'account';
  }
  if (/(規則|玩法|怎麼玩|新手|教學|一番賞|godpack|許願|wish|初級|中級|高級|決戰場|bingo|賓果|寶箱|鎖卡|咪牌|最後賞|卡展)/.test(text)) {
    return 'rules';
  }
  return 'general';
}

function matchBestFaq(
  message: string,
  intent: SupportIntent,
  faqItems: SupportFaqItem[]
): { item: SupportFaqItem | null; score: number } {
  const normalized = message.trim().toLowerCase();
  const activeFaqs = faqItems.filter((f) => f.enabled);
  if (activeFaqs.length === 0) return { item: null, score: 0 };

  let bestItem: SupportFaqItem | null = null;
  let bestScore = 0;

  for (const faq of activeFaqs) {
    let score = 0;
    if (normalized === faq.question.trim().toLowerCase() || normalized === faq.title.trim().toLowerCase()) {
      score += 100;
    }
    if (faq.category === intent) {
      score += 12;
    }
    for (const kw of faq.keywords) {
      const k = kw.trim().toLowerCase();
      if (!k) continue;
      if (normalized.includes(k)) {
        score += k.length >= 3 ? 18 : 12;
      }
    }
    score += Math.min(8, Math.floor((faq.priority || 0) / 15));

    if (score > bestScore) {
      bestScore = score;
      bestItem = faq;
    }
  }

  return { item: bestItem, score: bestScore };
}

async function fetchUserOrderSummaries(uid: string): Promise<{
  orders: ShippingOrderSummary[];
  userLevel?: string;
  points?: number;
  bonusPoints?: number;
  username?: string;
}> {
  const db = getAdminDb();
  if (!db) return { orders: [] };

  try {
    const [userSnap, ordersSnap] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('shippingOrders').where('userId', '==', uid).limit(20).get(),
    ]);

    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const orders: ShippingOrderSummary[] = ordersSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const createdMs = toMillis(d.createdAt);
        const status = String(d.status || 'pending');
        const shippingMethod = String(d.shippingMethod || '7-11');
        const trackingNumber =
          typeof d.trackingNumber === 'string' && d.trackingNumber.trim()
            ? d.trackingNumber.trim()
            : undefined;
        return {
          id: doc.id,
          shortId: doc.id.slice(0, 8).toUpperCase(),
          status,
          statusLabel: ORDER_STATUS_LABELS[status] || status,
          shippingMethod,
          cardCount: Number(d.cardCount || (Array.isArray(d.cardIds) ? d.cardIds.length : 0)),
          trackingNumber,
          trackingUrl:
            trackingNumber && shippingMethod.includes('7-11')
              ? SEVEN_ELEVEN_TRACKING_URL
              : undefined,
          createdAtText: formatTaipeiDateTime(createdMs),
          fee: Number(d.fee || 0),
          _createdMs: createdMs,
        };
      })
      .sort((a, b) => b._createdMs - a._createdMs)
      .slice(0, 5)
      .map(({ _createdMs: _unused, ...rest }) => rest);

    return {
      orders,
      userLevel: String(userData.userLevel || '新手收藏家'),
      points: Number(userData.points || 0),
      bonusPoints: Number(userData.bonusPoints || 0),
      username: String(userData.username || userData.displayName || ''),
    };
  } catch (err) {
    console.warn('[ai-support-service] Failed to fetch user order summaries:', err);
    return { orders: [] };
  }
}

async function resolveUidByLineUserId(lineUserId: string): Promise<string | null> {
  const db = getAdminDb();
  if (!db || !lineUserId) return null;
  try {
    const snap = await db.collection('users').where('lineUserId', '==', lineUserId).limit(1).get();
    if (!snap.empty) return snap.docs[0].id;
  } catch {
    // ignore
  }
  return null;
}

async function fetchActivePoolsSummary(): Promise<string> {
  const db = getAdminDb();
  if (!db) {
    return '目前無法即時讀取卡池庫存，請直接前往官網「抽卡專區」查看最新剩餘包數與機率！';
  }
  try {
    const snap = await db.collection('cardPools').where('isActive', '==', true).limit(12).get();
    const lines: string[] = [];
    snap.docs.forEach((doc) => {
      const d = doc.data() || {};
      if (String(d.status || '').toLowerCase() === 'ended') return;
      const remaining = Number(d.remainingPacks ?? 0);
      const total = Number(d.totalPacks ?? 0);
      const packInfo = total > 0 ? `剩餘 ${remaining} / ${total} 包` : `剩餘 ${remaining} 包`;
      lines.push(`• ${d.name || '精選卡池'}：${packInfo}`);
    });
    if (lines.length === 0) {
      return '目前沒有進行中的機台卡池，您也可以體驗「許願自組卡包（Wish Pack）」自選目標卡開抽！';
    }
    return `🎯【即時進行中卡池狀態】\n${lines.slice(0, 8).join('\n')}\n\n詳細卡表與各賞即時機率請至官網抽卡專區查看！`;
  } catch {
    return '目前讀取卡池較繁忙，請直接前往官網「抽卡專區」查看即時剩餘包數。';
  }
}

async function callSupportAiModel(params: {
  message: string;
  history?: SupportChatTurn[];
  config: SupportKnowledgeConfig;
  channel: SupportChannel;
  nextShippingSummary: string;
  userContextText?: string;
}): Promise<{ text: string; resolvedBy: 'rabi_ai' | 'gemini_ai' } | null> {
  const providers = getProviderPriority();
  if (providers.length === 0) {
    return null;
  }

  const faqKnowledgeBlock = params.config.faqItems
    .filter((f) => f.enabled)
    .map((f) => `- [${f.title}] Q: ${f.question}\n  A: ${f.answer}`)
    .join('\n');

  const systemInstruction = [
    `你是「${params.config.departmentName}」，專門服務台灣運動卡與收藏卡平台 P+Carder 的玩家。`,
    `請使用自然、親切、簡明有條理的「繁體中文（台灣用語）」回答，長度控制在 220 字以內，適合${params.channel === 'line' ? 'LINE 對話框' : '網站右下角客服視窗'}閱讀。`,
    '',
    '【必須嚴格遵守的官方規則事實（絕不可自行編造或更改）】',
    `1. 固定出貨日：${params.config.shippingSchedule}（目前推算：${params.nextShippingSummary}）`,
    `2. 運費與免運：${params.config.shippingFeeText}`,
    `3. 買回機制：${params.config.buybackPolicyText}`,
    `4. 保管期限：${params.config.custodyLimitText}`,
    `5. 真人客服時段：${params.config.serviceHours}`,
    '6. 查單路徑：官網「會員中心（/profile）→ 出貨紀錄」可查物流與 7-11 單號；「交易紀錄」可查扣點與買回明細。',
    '7. 資安與合規紅線：絕不承諾將買回鑽石折換現金或私下退款；不捏造未在知識庫中的優惠碼或活動；遇到金流異常、儲值未入帳、卡片破損爭議或系統錯誤，請明確引導轉接真人客服。',
    '',
    '【完整 FAQ 知識庫】',
    faqKnowledgeBlock,
    params.userContextText ? `\n【此已登入會員之即時帳戶摘要（僅供回答本人問題）】\n${params.userContextText}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const historyLines = Array.isArray(params.history)
    ? params.history
        .slice(-4)
        .map((t) => `${t.role === 'user' ? '玩家' : 'AI客服'}：${String(t.content || '').slice(0, 300)}`)
        .join('\n')
    : '';

  const userInput = historyLines
    ? `以下是最近對話紀錄：\n${historyLines}\n\n玩家最新提問：${params.message}`
    : params.message;

  for (const provider of providers) {
    if (provider === 'rabi') {
      try {
        const rabiMessages = [
          ...(Array.isArray(params.history)
            ? params.history.slice(-4).map((t) => ({
                role: t.role === 'user' ? ('user' as const) : ('assistant' as const),
                content: String(t.content || '').slice(0, 300),
              }))
            : []),
          { role: 'user' as const, content: params.message },
        ];
        const res = await callRabiChatCompletion({
          systemInstruction,
          messages: rabiMessages,
          temperature: 0.3,
          maxTokens: 2048,
          timeoutMs: 12000,
        });
        if (res.text) {
          return { text: res.text, resolvedBy: 'rabi_ai' };
        }
      } catch (err: any) {
        console.warn('[ai-support-service] Rabi AI failed, trying next provider:', err?.message || err);
      }
      continue;
    }

    const geminiKey = getGeminiApiKey();
    if (!geminiKey) continue;
    const ai = new GoogleGenAI({ apiKey: geminiKey });

    for (const model of AI_MODELS) {
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model,
            input: userInput,
            system_instruction: systemInstruction,
            store: false,
            generation_config: {
              temperature: 0.3,
              max_output_tokens: 420,
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Gemini timeout (${model})`)), 9000)
          ),
        ]);

        const text = interaction?.output_text?.trim();
        if (text) return { text, resolvedBy: 'gemini_ai' };
      } catch (err: any) {
        console.warn(`[ai-support-service] Model ${model} failed:`, err?.message || err);
      }
    }
  }

  return null;
}

async function logSupportInteraction(payload: {
  channel: SupportChannel;
  intent: SupportIntent;
  resolvedBy: SupportResolvedBy;
  needsHuman: boolean;
  userMessage: string;
  replyPreview: string;
  userId?: string | null;
  userEmail?: string | null;
  lineUserId?: string | null;
}) {
  const db = getAdminDb();
  if (!db) return;
  try {
    await db.collection('aiSupportLogs').add({
      channel: payload.channel,
      intent: payload.intent,
      resolvedBy: payload.resolvedBy,
      needsHuman: payload.needsHuman,
      humanResolved: !payload.needsHuman,
      userMessage: payload.userMessage.slice(0, 500),
      replyPreview: payload.replyPreview.slice(0, 500),
      userId: payload.userId || null,
      userEmail: payload.userEmail || null,
      lineUserId: payload.lineUserId || null,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('[ai-support-service] Failed to write aiSupportLogs:', err);
  }
}

export async function resolveSupportReply(params: {
  message: string;
  channel: SupportChannel;
  userId?: string | null;
  userEmail?: string | null;
  lineUserId?: string | null;
  history?: SupportChatTurn[];
  dryRun?: boolean;
}): Promise<SupportReplyResult> {
  const cleanMessage = String(params.message || '').trim().slice(0, 500);
  const { config, supportLineUrl } = await loadSupportConfig();
  const nextShippingSummary = getNextShippingDaySummary(config.shippingDaysOfWeek);

  if (!cleanMessage) {
    return {
      reply: config.welcomeMessage,
      intent: 'general',
      resolvedBy: 'faq_direct',
      needsHuman: false,
      actions: [
        { label: '新手玩法指南', href: '/guide' },
        { label: '前往我的出貨紀錄', href: '/profile?tab=shipping' },
      ],
      quickReplies: DEFAULT_QUICK_REPLIES,
      nextShippingSummary,
      supportLineUrl,
    };
  }

  const intent = detectSupportIntent(cleanMessage);
  let resolvedUid = params.userId || null;
  if (!resolvedUid && params.channel === 'line' && params.lineUserId) {
    resolvedUid = await resolveUidByLineUserId(params.lineUserId);
  }

  let result: SupportReplyResult;

  // 1. 轉真人客服意圖
  if (intent === 'human_handoff') {
    const reply =
      `${config.humanHandoffMessage}\n\n` +
      `🕒 真人服務時段：${config.serviceHours}\n` +
      (params.channel === 'line'
        ? '請直接在此對話框留下您的「會員名稱／Email、運單編號與問題說明」，專員上線後將依序回覆！'
        : '您可以直接點擊下方「送出站內信給真人客服」，或前往官方 LINE@ 聯繫專員。');

    result = {
      reply,
      intent: 'human_handoff',
      resolvedBy: 'human_handoff',
      needsHuman: true,
      actions: [
        { label: '開啟官方 LINE@ 客服', href: supportLineUrl, external: true },
        { label: '查看我的出貨紀錄', href: '/profile?tab=shipping' },
      ],
      quickReplies: DEFAULT_QUICK_REPLIES,
      nextShippingSummary,
      supportLineUrl,
    };
  }
  // 2. 查單引導與即時查詢
  else if (intent === 'order_lookup') {
    if (resolvedUid) {
      const ctx = await fetchUserOrderSummaries(resolvedUid);
      if (ctx.orders.length > 0) {
        const orderLines = ctx.orders.slice(0, 3).map((o) => {
          const trackPart = o.trackingNumber ? `｜單號：${o.trackingNumber}` : '';
          return `• 單號 #${o.shortId}（${o.cardCount} 張｜${o.shippingMethod}）\n  狀態：${o.statusLabel}${trackPart}`;
        });
        const reply =
          `🔍 已為您查詢到最近 ${ctx.orders.length} 筆出貨紀錄${ctx.username ? `（${ctx.username}）` : ''}：\n\n` +
          `${orderLines.join('\n')}\n\n` +
          `📅 ${nextShippingSummary}\n` +
          `完整卡片明細與 7-11 物流追蹤可點擊下方前往「會員中心 → 出貨紀錄」。`;

        result = {
          reply,
          intent: 'order_lookup',
          resolvedBy: 'order_lookup',
          needsHuman: false,
          orders: ctx.orders,
          actions: [
            { label: '前往出貨紀錄查單', href: '/profile?tab=shipping' },
            { label: '查看交易紀錄', href: '/profile?tab=transactions' },
          ],
          quickReplies: DEFAULT_QUICK_REPLIES,
          nextShippingSummary,
          supportLineUrl,
        };
      } else {
        const reply =
          `🔍 目前查無您的出貨申請紀錄${ctx.username ? `（${ctx.username}）` : ''}。\n\n` +
          `• 若您已抽中卡片尚未申請寄送：請前往「我的收藏庫」勾選卡片申請出貨。\n` +
          `• 若您想查詢儲值、抽卡或買回紀錄：請前往「會員中心 → 交易紀錄」。\n` +
          `📅 ${nextShippingSummary}`;

        result = {
          reply,
          intent: 'order_lookup',
          resolvedBy: 'order_lookup',
          needsHuman: false,
          orders: [],
          actions: [
            { label: '前往我的收藏庫', href: '/collection' },
            { label: '查看交易紀錄', href: '/profile?tab=transactions' },
          ],
          quickReplies: DEFAULT_QUICK_REPLIES,
          nextShippingSummary,
          supportLineUrl,
        };
      }
    } else {
      const reply =
        '🔍【查單引導三步驟】\n' +
        '為保護會員隱私，出貨單與交易明細需登入本人帳號查看：\n' +
        '1. 登入官網後點擊右上角進入「會員中心（/profile）」。\n' +
        '2. 切換至「出貨紀錄」分頁，即可查看待處理／處理中／已出貨狀態，並一鍵複製 7-11 物流單號。\n' +
        '3. 切換至「交易紀錄」分頁可核對每筆儲值、抽卡與買回明細。\n\n' +
        `📅 ${nextShippingSummary}\n` +
        (params.channel === 'web'
          ? '💡 登入會員後再點一次「查單引導」，我就能直接幫您拉出最新出貨進度！'
          : '💡 若需專人協助核對單號，請直接回覆「轉真人客服」並留下您的會員 Email 與單號。');

      result = {
        reply,
        intent: 'order_lookup',
        resolvedBy: 'order_lookup',
        needsHuman: false,
        actions: [
          { label: '登入並查看出貨紀錄', href: '/profile?tab=shipping' },
          { label: '前往 7-11 貨態查詢', href: SEVEN_ELEVEN_TRACKING_URL, external: true },
        ],
        quickReplies: DEFAULT_QUICK_REPLIES,
        nextShippingSummary,
        supportLineUrl,
      };
    }
  }
  // 3. 即時卡池剩餘查詢（完整相容原有 LINE Bot 功能）
  else if (intent === 'pools') {
    const poolsText = await fetchActivePoolsSummary();
    result = {
      reply: poolsText,
      intent: 'pools',
      resolvedBy: 'pools_live',
      needsHuman: false,
      actions: [
        { label: '前往抽卡專區', href: '/draw' },
        { label: '體驗許願自組卡包', href: '/wish-pack' },
      ],
      quickReplies: DEFAULT_QUICK_REPLIES,
      nextShippingSummary,
      supportLineUrl,
    };
  }
  // 4. FAQ 精準命中 or Gemini 智慧語意回覆
  else {
    const matched = matchBestFaq(cleanMessage, intent, config.faqItems);
    const isExactFaqHit = matched.item !== null && matched.score >= 30 && cleanMessage.length <= 28;

    let replyText: string | null = null;
    let resolvedBy: SupportResolvedBy = 'faq_direct';
    const actions: SupportActionLink[] = [];

    if (isExactFaqHit && matched.item) {
      replyText = matched.item.answer;
      if (intent === 'shipping') {
        replyText += `\n\n📅 即時排程提醒：${nextShippingSummary}`;
      }
      if (matched.item.actionLabel && matched.item.actionHref) {
        actions.push({ label: matched.item.actionLabel, href: matched.item.actionHref });
      }
    } else if (config.useGeminiFallback) {
      let userContextText = '';
      if (resolvedUid && (intent === 'account' || intent === 'shipping' || intent === 'buyback')) {
        const ctx = await fetchUserOrderSummaries(resolvedUid);
        userContextText = `會員等級：${ctx.userLevel || '新手收藏家'}；目前鑽石：${ctx.points ?? 0}；紅利 P+ 點：${ctx.bonusPoints ?? 0}；近期出貨單數：${ctx.orders.length}`;
      }

      const aiResult = await callSupportAiModel({
        message: cleanMessage,
        history: params.history,
        config,
        channel: params.channel,
        nextShippingSummary,
        userContextText,
      });

      if (aiResult?.text) {
        replyText = aiResult.text;
        resolvedBy = aiResult.resolvedBy;
      }
    }

    if (!replyText) {
      if (matched.item && matched.score >= 16) {
        replyText = matched.item.answer;
        if (intent === 'shipping') {
          replyText += `\n\n📅 即時排程提醒：${nextShippingSummary}`;
        }
        resolvedBy = 'rule_fallback';
      } else {
        replyText =
          `感謝您的提問！目前我可以立即協助您了解：\n` +
          `• 📦 出貨日：${config.shippingSchedule}（${nextShippingSummary}）\n` +
          `• 💎 買回機制：${config.buybackPolicyText}\n` +
          `• 🔍 查單引導：登入官網至「會員中心 → 出貨紀錄」查看物流單號\n\n` +
          `請點選下方快捷主題，或輸入「轉真人客服」由專員（${config.serviceHours}）為您服務！`;
        resolvedBy = 'rule_fallback';
      }
    }

    if (actions.length === 0) {
      if (matched.item?.actionLabel && matched.item?.actionHref) {
        actions.push({ label: matched.item.actionLabel, href: matched.item.actionHref });
      } else if (intent === 'shipping') {
        actions.push({ label: '查看我的出貨紀錄', href: '/profile?tab=shipping' });
      } else if (intent === 'buyback') {
        actions.push({ label: '前往我的收藏庫買回', href: '/collection' });
      } else if (intent === 'fairness') {
        actions.push({ label: '前往公平驗證中心', href: '/fairness' });
      } else {
        actions.push({ label: '查看完整新手教學', href: '/guide' });
      }
    }

    result = {
      reply: replyText,
      intent,
      resolvedBy,
      needsHuman: false,
      actions,
      quickReplies: DEFAULT_QUICK_REPLIES,
      nextShippingSummary,
      supportLineUrl,
    };
  }

  if (!params.dryRun) {
    void logSupportInteraction({
      channel: params.channel,
      intent: result.intent,
      resolvedBy: result.resolvedBy,
      needsHuman: result.needsHuman,
      userMessage: cleanMessage,
      replyPreview: result.reply,
      userId: resolvedUid,
      userEmail: params.userEmail || null,
      lineUserId: params.lineUserId || null,
    });
  }

  return result;
}
