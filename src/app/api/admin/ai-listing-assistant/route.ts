import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/server-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { normalizeInventoryCode } from '@/lib/inventory-code-guard';
import {
  callRabiChatCompletion,
  getGeminiApiKey,
  getProviderPriority,
} from '@/lib/rabi-ai';
import {
  type AiListingBatchSummary,
  type AiListingCardInput,
  type AiListingCardSuggestion,
  type AiListingCommandCardPatch,
  type AiListingIssue,
  type AiPricingStatus,
  type AiRecommendedChannel,
  VALID_LISTING_CATEGORIES,
  computeNextInventoryCodes,
  evaluateDeterministicCardQa,
  inferDefaultChannel,
  inferGradingCompany,
} from '@/lib/ai-listing-assistant';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LISTING_AI_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'] as const;
const VALID_CATEGORIES_SET = new Set<string>(VALID_LISTING_CATEGORIES);

interface LivePoolLite {
  id: string;
  name: string;
  price: number;
  remainingPacks: number;
  totalPacks: number;
  isActive: boolean;
  enablePickNumber?: boolean;
  isHybridBlindSpMode?: boolean;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function safeParseJson<T>(rawText: string | null | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continue
      }
    }
    const startObj = trimmed.indexOf('{');
    const endObj = trimmed.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(trimmed.slice(startObj, endObj + 1)) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

async function runStructuredInteraction<T>(
  ai: GoogleGenAI | null,
  params: {
    systemInstruction: string;
    input: string;
    schema: Record<string, unknown>;
    temperature?: number;
    timeoutMs?: number;
  },
  fallback: T
): Promise<{ data: T; model: string }> {
  const providers = getProviderPriority();
  if (providers.length === 0) {
    throw Object.assign(
      new Error('伺服器尚未配置 RABI_API_KEY 或 GEMINI_API_KEY，請確認環境變數設定。'),
      { statusCode: 500 }
    );
  }

  let lastErr: unknown;
  const timeoutMs = params.timeoutMs ?? 24000;

  for (const provider of providers) {
    if (provider === 'rabi') {
      try {
        const schemaHint = `\n\n【回傳 JSON Schema 結構】\n${JSON.stringify(params.schema)}`;
        const rabiResult = await callRabiChatCompletion({
          systemInstruction: params.systemInstruction + schemaHint,
          messages: [{ role: 'user', content: params.input }],
          temperature: params.temperature ?? 0.2,
          maxTokens: 6144,
          timeoutMs,
          jsonMode: true,
        });
        return { data: safeParseJson<T>(rabiResult.text, fallback), model: rabiResult.model };
      } catch (err: any) {
        lastErr = err;
        console.warn('[ai-listing-assistant] Rabi AI failed, trying next provider:', err?.message || err);
      }
      continue;
    }

    if (!ai) continue;

    for (const model of LISTING_AI_MODELS) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model,
            input: params.input,
            system_instruction: params.systemInstruction,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: params.schema,
            },
            generation_config: {
              temperature: params.temperature ?? 0.2,
            },
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(Object.assign(new Error(`AI 上架建檔模型 (${model}) 回應逾時`), { statusCode: 504 })),
              timeoutMs
            );
          }),
        ]);

        const text = interaction?.output_text;
        if (text && text.trim()) {
          return { data: safeParseJson<T>(text, fallback), model };
        }
        throw new Error(`Model ${model} returned empty output_text`);
      } catch (err: any) {
        lastErr = err;
        console.warn(`[ai-listing-assistant] Model ${model} failed, trying fallback:`, err?.message || err);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  throw lastErr || new Error('AI 上架建檔服務暫時無法使用，請稍後再試');
}

async function loadLiveInventoryContext(): Promise<{
  availablePools: LivePoolLite[];
  existingInventoryCodes: Set<string>;
  existingCertNumbers: Set<string>;
}> {
  const availablePools: LivePoolLite[] = [];
  const existingInventoryCodes = new Set<string>();
  const existingCertNumbers = new Set<string>();

  const db = getAdminDb();
  if (!db) {
    return { availablePools, existingInventoryCodes, existingCertNumbers };
  }

  try {
    const [poolsSnap, allCardsSnap, privateCardsSnap] = await Promise.all([
      db
        .collection('cardPools')
        .select('name', 'price', 'remainingPacks', 'totalPacks', 'isActive', 'status', 'enablePickNumber', 'isHybridBlindSpMode')
        .get()
        .catch(() => null),
      db
        .collection('allCards')
        .select('inventoryCode', 'certNumber')
        .get()
        .catch(() => null),
      db
        .collection('privateVaultCards')
        .select('inventoryCode', 'certNumber')
        .get()
        .catch(() => null),
    ]);

    poolsSnap?.docs.forEach((doc) => {
      const d = doc.data() || {};
      const status = String(d.status || '').toLowerCase();
      if (status === 'ended') return;
      availablePools.push({
        id: doc.id,
        name: String(d.name || '未命名卡池'),
        price: Number(d.price || 0),
        remainingPacks: Number(d.remainingPacks || 0),
        totalPacks: Number(d.totalPacks || 0),
        isActive: d.isActive !== false,
        enablePickNumber: Boolean(d.enablePickNumber),
        isHybridBlindSpMode: Boolean(d.isHybridBlindSpMode),
      });
    });

    availablePools.sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.price - a.price);

    allCardsSnap?.docs.forEach((doc) => {
      const d = doc.data() || {};
      const code = normalizeInventoryCode(d.inventoryCode);
      if (code) existingInventoryCodes.add(code);
      const cert = String(d.certNumber || '').trim().toUpperCase();
      if (cert) existingCertNumbers.add(cert);
    });

    privateCardsSnap?.docs.forEach((doc) => {
      const d = doc.data() || {};
      const code = normalizeInventoryCode(d.inventoryCode);
      if (code) existingInventoryCodes.add(code);
      const cert = String(d.certNumber || '').trim().toUpperCase();
      if (cert) existingCertNumbers.add(cert);
    });
  } catch (err) {
    console.warn('[ai-listing-assistant] loadLiveInventoryContext warning:', err);
  }

  return { availablePools, existingInventoryCodes, existingCertNumbers };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const { availablePools } = await loadLiveInventoryContext();
    return NextResponse.json({
      success: true,
      availablePools,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || '載入上架卡池清單失敗' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const mode = body?.mode === 'command' ? 'command' : 'analyze';
    const rawCards: AiListingCardInput[] = Array.isArray(body?.cards) ? body.cards : [];

    if (rawCards.length === 0) {
      return NextResponse.json({ success: false, error: '目前沒有可供分析的掃描卡片，請先上傳並切分卡片。' }, { status: 400 });
    }
    if (rawCards.length > 40) {
      return NextResponse.json({ success: false, error: '單次最多分析 40 張卡片，請分批處理。' }, { status: 400 });
    }

    if (getProviderPriority().length === 0) {
      return NextResponse.json(
        { success: false, error: '伺服器未配置 RABI_API_KEY 或 GEMINI_API_KEY，請至環境變數確認金鑰設定。' },
        { status: 500 }
      );
    }

    const ai = getGeminiClient();
    const { availablePools, existingInventoryCodes, existingCertNumbers } = await loadLiveInventoryContext();

    // 合併前端可能傳來的已知庫存碼（防止快取尚未寫入）
    if (Array.isArray(body?.extraExistingCodes)) {
      body.extraExistingCodes.forEach((c: unknown) => {
        const norm = normalizeInventoryCode(String(c || ''));
        if (norm) existingInventoryCodes.add(norm);
      });
    }

    // 計算同批重複庫存碼
    const batchCodeCounts = new Map<string, number>();
    rawCards.forEach((c) => {
      const norm = normalizeInventoryCode(c.inventoryCode);
      if (norm) batchCodeCounts.set(norm, (batchCodeCounts.get(norm) || 0) + 1);
    });
    const batchDuplicateCodes = new Set<string>();
    batchCodeCounts.forEach((cnt, code) => {
      if (cnt > 1) batchDuplicateCodes.add(code);
    });

    // 預先為本批卡片產生保證不撞碼的續編庫存編號
    const autoCodeMap = computeNextInventoryCodes(rawCards, existingInventoryCodes);
    const poolById = new Map(availablePools.map((p) => [p.id, p]));
    const poolSummaryForPrompt = availablePools.slice(0, 18).map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      remainingPacks: p.remainingPacks,
      isActive: p.isActive,
    }));

    // =========================================================================
    // 模式 A：自然語言 AI 指令批次精修（mode === 'command'）
    // =========================================================================
    if (mode === 'command') {
      const instruction = String(body?.instruction || '').trim();
      if (!instruction) {
        return NextResponse.json({ success: false, error: '請輸入要執行的 AI 建檔指令。' }, { status: 400 });
      }
      if (instruction.length > 1000) {
        return NextResponse.json({ success: false, error: '指令過長，請精簡至 1,000 字以內。' }, { status: 400 });
      }

      const commandSystemInstruction = `你是「P+Carder AI 上架建檔助手」，專門協助球卡與收藏卡營運團隊批次修改掃描建檔中的卡片欄位。
請嚴格依據管理員的自然語言指令，計算每一張需要修改的卡片欄位更新內容（只輸出有變更的卡片與有變更的欄位）。

【平台欄位規範】
- category 僅能使用：${VALID_LISTING_CATEGORIES.join('、')}
- sellPrice / costPrice 必須為正整數（新台幣／點數）
- grade：如 "PSA 10", "PSA 9", "BGS 9.5", "CGC 10", "RAW"
- gradingCompany：如 "PSA", "BGS", "CGC", "SGC", "ARS", "RAW"
- features：簡短特徵陣列，如 ["RC", "AUTO", "PATCH", "Numbered", "1/1", "SP"]
- tags：中英文雙語搜尋關鍵字陣列（3~8 個，包含球員中文俗稱與英文名、球隊、系列）
- description：繁體中文高轉換上架賣點文案（25~65 字，生動不浮誇）
- recommendedChannel：僅能為 "wish_pack_a" | "wish_pack_shared" | "draw_pool" | "inventory_only"
- recommendedTier：許願卡包為 "A" | "B" | "C" | "D"；抽卡池為 "legendary" | "rare" | "common"
- 若指令要求自動續編庫存碼或修正重複庫存碼，請直接採用我提供的 suggestedInventoryCode，絕不編造衝突代碼。`;

      const commandInputPayload = {
        instruction,
        availablePools: poolSummaryForPrompt,
        cards: rawCards.map((c) => ({
          id: c.id,
          index: c.index,
          name: c.name,
          category: c.category,
          sellPrice: c.sellPrice,
          costPrice: c.costPrice || 0,
          grade: c.grade || 'RAW',
          gradingCompany: c.gradingCompany || inferGradingCompany(c.grade, c.slabLabelText),
          player: c.player || '',
          year: c.year || null,
          brand: c.brand || '',
          series: c.series || '',
          cardNumber: c.cardNumber || '',
          serialNumber: c.serialNumber || '',
          certNumber: c.certNumber || '',
          slabLabelText: c.slabLabelText || '',
          inventoryCode: c.inventoryCode || '',
          suggestedInventoryCode: autoCodeMap.get(c.id) || '',
          features: c.features || [],
          tags: c.tags || [],
          description: c.description || '',
          priceRange: c.priceRange || '',
        })),
      };

      const commandSchema = {
        type: 'object',
        properties: {
          summary: {
            type: 'string',
            description: '以繁體中文簡潔總結本次批次調整內容（1~2 句）。',
          },
          patches: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                reason: { type: 'string' },
                name: { type: 'string' },
                category: { type: 'string' },
                sellPrice: { type: 'integer' },
                costPrice: { type: 'integer' },
                grade: { type: 'string' },
                gradingCompany: { type: 'string' },
                player: { type: 'string' },
                year: { type: 'integer' },
                brand: { type: 'string' },
                series: { type: 'string' },
                cardNumber: { type: 'string' },
                serialNumber: { type: 'string' },
                inventoryCode: { type: 'string' },
                features: { type: 'array', items: { type: 'string' } },
                tags: { type: 'array', items: { type: 'string' } },
                description: { type: 'string' },
                recommendedChannel: { type: 'string' },
                recommendedTier: { type: 'string' },
              },
              required: ['id', 'reason'],
            },
          },
        },
        required: ['summary', 'patches'],
      };

      const { data: cmdResult, model: usedModel } = await runStructuredInteraction<{
        summary?: string;
        patches?: Array<Record<string, any>>;
      }>(
        ai,
        {
          systemInstruction: commandSystemInstruction,
          input: `請執行以下批次建檔指令並回傳 JSON：\n${JSON.stringify(commandInputPayload, null, 2)}`,
          schema: commandSchema,
          temperature: 0.25,
          timeoutMs: 28000,
        },
        { summary: '未偵測到需要修改的欄位。', patches: [] }
      );

      const validIds = new Set(rawCards.map((c) => c.id));
      const allowedChannels = new Set<AiRecommendedChannel>([
        'wish_pack_a',
        'wish_pack_shared',
        'draw_pool',
        'inventory_only',
      ]);

      const normalizedPatches: AiListingCommandCardPatch[] = (Array.isArray(cmdResult.patches) ? cmdResult.patches : [])
        .filter((p) => p && validIds.has(String(p.id || '')))
        .map((p) => {
          const fields: AiListingCommandCardPatch['fields'] = {};
          if (typeof p.name === 'string' && p.name.trim()) fields.name = p.name.trim();
          if (typeof p.category === 'string' && VALID_CATEGORIES_SET.has(p.category.trim())) {
            fields.category = p.category.trim();
          }
          if (p.sellPrice !== undefined && Number.isFinite(Number(p.sellPrice)) && Number(p.sellPrice) >= 0) {
            fields.sellPrice = Math.round(Number(p.sellPrice));
          }
          if (p.costPrice !== undefined && Number.isFinite(Number(p.costPrice)) && Number(p.costPrice) >= 0) {
            fields.costPrice = Math.round(Number(p.costPrice));
          }
          if (typeof p.grade === 'string' && p.grade.trim()) fields.grade = p.grade.trim();
          if (typeof p.gradingCompany === 'string' && p.gradingCompany.trim()) {
            fields.gradingCompany = p.gradingCompany.trim();
          }
          if (typeof p.player === 'string' && p.player.trim()) fields.player = p.player.trim();
          if (p.year !== undefined && Number.isFinite(Number(p.year)) && Number(p.year) >= 1900 && Number(p.year) <= 2035) {
            fields.year = Math.round(Number(p.year));
          }
          if (typeof p.brand === 'string' && p.brand.trim()) fields.brand = p.brand.trim();
          if (typeof p.series === 'string' && p.series.trim()) fields.series = p.series.trim();
          if (typeof p.cardNumber === 'string' && p.cardNumber.trim()) fields.cardNumber = p.cardNumber.trim();
          if (typeof p.serialNumber === 'string' && p.serialNumber.trim()) fields.serialNumber = p.serialNumber.trim();
          if (typeof p.inventoryCode === 'string' && p.inventoryCode.trim()) {
            fields.inventoryCode = normalizeInventoryCode(p.inventoryCode);
          }
          if (Array.isArray(p.features) && p.features.length > 0) {
            fields.features = p.features.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 8);
          }
          if (Array.isArray(p.tags) && p.tags.length > 0) {
            fields.tags = p.tags.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 10);
          }
          if (typeof p.description === 'string' && p.description.trim()) {
            fields.description = p.description.trim();
          }
          if (typeof p.recommendedChannel === 'string' && allowedChannels.has(p.recommendedChannel as AiRecommendedChannel)) {
            fields.recommendedChannel = p.recommendedChannel as AiRecommendedChannel;
          }
          if (typeof p.recommendedTier === 'string' && p.recommendedTier.trim()) {
            fields.recommendedTier = p.recommendedTier.trim();
          }

          return {
            id: String(p.id),
            fields,
            reason: String(p.reason || '依指令調整'),
          };
        })
        .filter((p) => Object.keys(p.fields).length > 0);

      return NextResponse.json({
        success: true,
        model: usedModel,
        summary: String(cmdResult.summary || `已完成 ${normalizedPatches.length} 張卡片的調整預覽。`),
        patches: normalizedPatches,
      });
    }

    // =========================================================================
    // 模式 B：AI 上架建檔全能分析（mode === 'analyze'）
    // =========================================================================
    const analyzeSystemInstruction = `你是「P+Carder」收藏卡電商與線上抽卡平台的資深上架建檔總監。
你的任務是根據「上傳卡片掃描器」辨識出的卡片草稿，為每張卡片補齊標準化結構欄位、高轉換繁體中文賣點文案、雙語搜尋關鍵字、定價健檢，以及最適合的上架管道與賞別分流建議。

【P+Carder 上架分流標準】
1. 許願卡包 A 賞目錄（recommendedChannel: "wish_pack_a", recommendedTier: "A"）：單張價值 >= NT$8,000 的高單價核心大獎（PSA 10、人氣巨星親簽 AUTO、低限量編號、經典 RC）。
2. 許願卡包共用池（recommendedChannel: "wish_pack_shared"）：
   - B 賞（recommendedTier: "B"）：NT$3,000 ~ 7,999
   - C 賞（recommendedTier: "C"）：NT$600 ~ 2,999
   - D 賞（recommendedTier: "D"）：NT$1 ~ 599
3. 抽卡池專區上架（recommendedChannel: "draw_pool", recommendedTier: "legendary"|"rare"|"common"）：若現有活躍/籌備中的抽卡池主題與該卡高度吻合（例如同運動或同價位帶），可推薦放入該卡池並填入精確的 recommendedPoolId！
4. 卡片總管待分配（recommendedChannel: "inventory_only"）：若資訊嚴重缺失、尚待人工鑑價或查無成交。

【欄位標準】
- standardizedTitle：國際收藏卡標準格式「年份 品牌 系列 #卡號 球員名 版本/限量/簽名 評級」（乾淨無多餘符號）。
- player：球員英文與常見中文名（如 "Stephen Curry 柯瑞"、"Shohei Ohtani 大谷翔平"；若是寶可夢/TCG 則寫角色名）。
- year：發行年份 4 位數整數（無法判斷則 null）。
- brand：發行商（如 Panini, Topps, Bowman, Upper Deck, Epoch, Pokemon, One Piece 等）。
- series：系列名稱（如 Prizm, Optic, Chrome, Select, National Treasures, Museum Collection 等）。
- gradingCompany：PSA / BGS / CGC / SGC / ARS / RAW。
- serialNumber：限量編號（如 "15/99"、"1/1"、"/25"，無則空字串）。
- category：必為 ${VALID_LISTING_CATEGORIES.join(' / ')} 之一。
- tags：4~8 個繁體中文＋英文搜尋關鍵字（球員中文暱稱、英文名、隊名、系列、特徵如 親簽、新秀卡、滿分鑑定）。
- marketingCopy：30~65 字繁體中文賣點介紹，直接可用於商品頁與抽卡池展示，聚焦稀有度、評級與收藏亮點。
- suggestedPrice：建議定價（新台幣整數，取漂亮尾數如 50/80/00；若已有合理價格則維持或微調）。
- pricingStatus："ok"（合理）| "underpriced"（疑似低估）| "overpriced"（疑似偏高）| "needs_review"（查無行情或資訊不足需人工確認）。
- pricingNote：15~45 字繁體中文定價與買回安全建議（如有 costPrice 可順帶評論毛利空間）。
- recommendationReason：20~50 字繁體中文，說明為何推薦該上架管道與賞別。`;

    const analyzeSchema = {
      type: 'object',
      properties: {
        suggestions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              standardizedTitle: { type: 'string' },
              player: { type: 'string' },
              year: { type: 'integer', nullable: true },
              brand: { type: 'string' },
              series: { type: 'string' },
              gradingCompany: { type: 'string' },
              grade: { type: 'string' },
              cardNumber: { type: 'string' },
              serialNumber: { type: 'string' },
              category: { type: 'string' },
              features: { type: 'array', items: { type: 'string' } },
              tags: { type: 'array', items: { type: 'string' } },
              marketingCopy: { type: 'string' },
              suggestedPrice: { type: 'integer' },
              pricingStatus: { type: 'string' },
              pricingNote: { type: 'string' },
              recommendedChannel: { type: 'string' },
              recommendedTier: { type: 'string' },
              recommendedPoolId: { type: 'string' },
              recommendationReason: { type: 'string' },
              extraIssues: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    severity: { type: 'string' },
                    message: { type: 'string' },
                  },
                  required: ['severity', 'message'],
                },
              },
            },
            required: [
              'id',
              'standardizedTitle',
              'player',
              'category',
              'marketingCopy',
              'suggestedPrice',
              'pricingStatus',
              'pricingNote',
              'recommendedChannel',
              'recommendedTier',
              'recommendationReason',
            ],
          },
        },
        overallAdvice: {
          type: 'string',
          description: '針對這批卡片整體上架策略的 1~2 句精簡營運建議（繁體中文）。',
        },
      },
      required: ['suggestions', 'overallAdvice'],
    };

    const CHUNK_SIZE = 6;
    const chunks: AiListingCardInput[][] = [];
    for (let i = 0; i < rawCards.length; i += CHUNK_SIZE) {
      chunks.push(rawCards.slice(i, i + CHUNK_SIZE));
    }

    const chunkOutputs = await Promise.all(
      chunks.map(async (chunk) => {
        const promptInput = JSON.stringify(
          {
            availablePools: poolSummaryForPrompt,
            cards: chunk.map((c) => ({
              id: c.id,
              index: c.index,
              name: c.name,
              formattedTitle: c.formattedTitle || '',
              category: c.category,
              sellPrice: c.sellPrice,
              costPrice: c.costPrice || 0,
              grade: c.grade || 'RAW',
              cardNumber: c.cardNumber || '',
              serialNumber: c.serialNumber || '',
              certNumber: c.certNumber || '',
              subgrades: c.subgrades || '',
              slabLabelText: c.slabLabelText || '',
              features: c.features || [],
              description: c.description || '',
              inventoryCode: c.inventoryCode || '',
              priceRange: c.priceRange || '',
              priceRationale: c.priceRationale || '',
              hasBackImage: Boolean(c.hasBackImage),
            })),
          },
          null,
          2
        );

        return runStructuredInteraction<{
          suggestions?: Array<Record<string, any>>;
          overallAdvice?: string;
        }>(
          ai,
          {
            systemInstruction: analyzeSystemInstruction,
            input: `請分析以下掃描卡片並產生完整上架建檔建議（JSON）：\n${promptInput}`,
            schema: analyzeSchema,
            temperature: 0.2,
            timeoutMs: 26000,
          },
          { suggestions: [], overallAdvice: '' }
        );
      })
    );

    const aiMap = new Map<string, Record<string, any>>();
    const advices: string[] = [];
    let usedModel: string = LISTING_AI_MODELS[0];

    chunkOutputs.forEach(({ data, model }) => {
      if (model) usedModel = model;
      if (data?.overallAdvice) advices.push(String(data.overallAdvice).trim());
      (Array.isArray(data?.suggestions) ? data.suggestions : []).forEach((s) => {
        if (s?.id) aiMap.set(String(s.id), s);
      });
    });

    const allowedPricingStatuses = new Set<AiPricingStatus>([
      'ok',
      'underpriced',
      'overpriced',
      'needs_review',
    ]);
    const allowedChannels = new Set<AiRecommendedChannel>([
      'wish_pack_a',
      'wish_pack_shared',
      'draw_pool',
      'inventory_only',
    ]);

    const finalSuggestions: AiListingCardSuggestion[] = rawCards.map((card) => {
      const aiItem = aiMap.get(card.id) || {};
      const detQa = evaluateDeterministicCardQa(card, {
        existingInventoryCodes,
        batchDuplicateCodes,
        existingCertNumbers,
      });

      const resolvedCategory = VALID_CATEGORIES_SET.has(String(aiItem.category || '').trim())
        ? String(aiItem.category).trim()
        : VALID_CATEGORIES_SET.has(card.category)
          ? card.category
          : '其他';

      const suggestedPriceRaw = Number(aiItem.suggestedPrice);
      const suggestedPrice =
        Number.isFinite(suggestedPriceRaw) && suggestedPriceRaw > 0
          ? Math.round(suggestedPriceRaw)
          : Math.max(0, Math.round(Number(card.sellPrice) || 0));

      const defaultFlow = inferDefaultChannel(suggestedPrice);
      let recommendedChannel: AiRecommendedChannel = allowedChannels.has(aiItem.recommendedChannel)
        ? (aiItem.recommendedChannel as AiRecommendedChannel)
        : defaultFlow.channel;

      const matchedPool =
        typeof aiItem.recommendedPoolId === 'string' && poolById.has(aiItem.recommendedPoolId)
          ? poolById.get(aiItem.recommendedPoolId)
          : undefined;

      if (recommendedChannel === 'draw_pool' && !matchedPool && availablePools.length === 0) {
        recommendedChannel = defaultFlow.channel;
      }

      const recommendedTier =
        typeof aiItem.recommendedTier === 'string' && aiItem.recommendedTier.trim()
          ? aiItem.recommendedTier.trim()
          : defaultFlow.tier;

      const pricingStatus: AiPricingStatus = allowedPricingStatuses.has(aiItem.pricingStatus)
        ? (aiItem.pricingStatus as AiPricingStatus)
        : suggestedPrice <= 0
          ? 'needs_review'
          : 'ok';

      const mergedIssues: AiListingIssue[] = [...detQa.issues];
      const existingIssueTexts = new Set(mergedIssues.map((i) => i.message));
      if (Array.isArray(aiItem.extraIssues)) {
        aiItem.extraIssues.forEach((iss: any) => {
          const msg = String(iss?.message || '').trim();
          if (!msg || existingIssueTexts.has(msg)) return;
          const sev =
            iss?.severity === 'error' || iss?.severity === 'warning' || iss?.severity === 'info'
              ? iss.severity
              : 'info';
          mergedIssues.push({ severity: sev, message: msg });
          existingIssueTexts.add(msg);
        });
      }

      const yearNum = Number(aiItem.year);
      const resolvedYear =
        aiItem.year !== null &&
        aiItem.year !== undefined &&
        Number.isFinite(yearNum) &&
        yearNum >= 1900 &&
        yearNum <= 2035
          ? Math.round(yearNum)
          : card.year || null;

      const resolvedGrade = String(aiItem.grade || card.grade || 'RAW').trim() || 'RAW';
      const resolvedGradingCompany =
        String(aiItem.gradingCompany || '').trim() ||
        inferGradingCompany(resolvedGrade, card.slabLabelText);

      const resolvedFeatures = Array.isArray(aiItem.features)
        ? Array.from(new Set(aiItem.features.map((f: any) => String(f || '').trim()).filter(Boolean))).slice(0, 8)
        : card.features || [];

      const resolvedTags = Array.isArray(aiItem.tags)
        ? Array.from(new Set(aiItem.tags.map((t: any) => String(t || '').trim()).filter(Boolean))).slice(0, 10)
        : card.tags || [];

      return {
        id: card.id,
        standardizedTitle: String(aiItem.standardizedTitle || card.formattedTitle || card.name || `卡片 #${card.index}`).trim(),
        player: String(aiItem.player || card.player || '').trim(),
        year: resolvedYear,
        brand: String(aiItem.brand || card.brand || '').trim(),
        series: String(aiItem.series || card.series || '').trim(),
        gradingCompany: resolvedGradingCompany,
        grade: resolvedGrade,
        cardNumber: String(aiItem.cardNumber || card.cardNumber || '').trim(),
        serialNumber: String(aiItem.serialNumber || card.serialNumber || '').trim(),
        category: resolvedCategory,
        features: resolvedFeatures,
        tags: resolvedTags,
        marketingCopy: String(aiItem.marketingCopy || card.description || '').trim(),
        suggestedPrice,
        pricingStatus,
        pricingNote: String(aiItem.pricingNote || card.priceRationale || '建議核對近期同品項成交行情。').trim(),
        suggestedInventoryCode: autoCodeMap.get(card.id) || normalizeInventoryCode(card.inventoryCode) || '',
        recommendedChannel,
        recommendedTier,
        ...(matchedPool ? { recommendedPoolId: matchedPool.id, recommendedPoolName: matchedPool.name } : {}),
        recommendationReason: String(
          aiItem.recommendationReason ||
            (recommendedChannel === 'wish_pack_a'
              ? '高單價稀有焦點卡，適合作為許願卡包 A 賞大獎吸引玩家。'
              : recommendedChannel === 'wish_pack_shared'
                ? `符合許願卡包共用池 ${recommendedTier} 賞價值區間，有助平衡獎池結構。`
                : '建議先入庫至卡片總管並依主題分配至卡池。')
        ).trim(),
        completenessScore: detQa.score,
        issues: mergedIssues,
      };
    });

    const channelBreakdown = {
      wishPackA: finalSuggestions.filter((s) => s.recommendedChannel === 'wish_pack_a').length,
      wishPackShared: finalSuggestions.filter((s) => s.recommendedChannel === 'wish_pack_shared').length,
      drawPool: finalSuggestions.filter((s) => s.recommendedChannel === 'draw_pool').length,
      inventoryOnly: finalSuggestions.filter((s) => s.recommendedChannel === 'inventory_only').length,
    };

    const summary: AiListingBatchSummary = {
      totalEstimatedValue: finalSuggestions.reduce((sum, s) => sum + Math.max(0, s.suggestedPrice), 0),
      averageCompleteness:
        finalSuggestions.length > 0
          ? Math.round(finalSuggestions.reduce((sum, s) => sum + s.completenessScore, 0) / finalSuggestions.length)
          : 0,
      warningCount: finalSuggestions.reduce(
        (sum, s) => sum + s.issues.filter((i) => i.severity === 'warning').length,
        0
      ),
      errorCount: finalSuggestions.reduce(
        (sum, s) => sum + s.issues.filter((i) => i.severity === 'error').length,
        0
      ),
      channelBreakdown,
      overallAdvice:
        advices.filter(Boolean).join(' ') ||
        `本批共 ${finalSuggestions.length} 張卡片，總估值約 NT$${finalSuggestions
          .reduce((sum, s) => sum + s.suggestedPrice, 0)
          .toLocaleString()}，建議套用標準化品名、庫存續編碼與賣點文案後一鍵入庫上架。`,
    };

    return NextResponse.json({
      success: true,
      model: usedModel,
      suggestions: finalSuggestions,
      summary,
      availablePools,
    });
  } catch (error: any) {
    console.error('[API /api/admin/ai-listing-assistant] Error:', error);
    const status = Number(error?.statusCode || error?.status || 500);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'AI 上架建檔助手處理失敗，請稍後再試。',
      },
      { status: status >= 400 && status < 600 ? status : 500 }
    );
  }
}
