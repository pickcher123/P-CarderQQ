import { GoogleGenAI, Type } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/server-auth';
import {
  callRabiChatCompletion,
  getGeminiApiKey,
  getProviderPriority,
} from '@/lib/rabi-ai';

export const dynamic = 'force-dynamic';

const GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';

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

function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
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

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : '';
    const defaultCategory = typeof body.defaultCategory === 'string' && body.defaultCategory.trim()
      ? body.defaultCategory.trim()
      : '籃球';

    if (!rawText) {
      return NextResponse.json({ success: false, error: '請先貼上表格文字或上傳表格檔案。' }, { status: 400 });
    }
    if (rawText.length > 120000) {
      return NextResponse.json({ success: false, error: '單次貼上的表格內容過長，請分批匯入。' }, { status: 400 });
    }

    const providers = getProviderPriority();
    if (providers.length === 0) {
      return NextResponse.json(
        { success: false, error: '伺服器未配置 RABI_API_KEY 或 GEMINI_API_KEY，無法使用 AI 解析，請改用「快速表格解析」或檢查金鑰設定。' },
        { status: 500 }
      );
    }

    const ai = getGeminiClient();

    const prompt = `你是專業的球卡後台資料結構化助理。請將使用者貼上的「預查卡表（可能為 Excel 複製的 Tab 分隔、CSV、Markdown 表格或文字清單）」精準轉換為標準 JSON 格式。

規則：
1. 一份表格可能包含「單一組別」或「多個組別」（例如：籃球正反10、棒球正反1、足球正反3、寶可夢1 等；若表格未明確標示組別名稱，請依庫存代碼前綴如 10-1BK -> 籃球正反10、1-1BB -> 棒球正反1、1-1SC -> 足球正反1 等自動分組；若連前綴都無則歸為一組「自訂卡組」）。
2. 每組的 category（運動分類）只能是：「籃球」、「棒球」、「足球」、「美足」、「Marvel」、「Disney」、「女孩卡」、「女優」、「TCG」、「其他」之一（寶可夢／海賊王等集換式卡牌請歸類為「TCG」，NFL 請歸類為「美足」，漫威為「Marvel」，迪士尼為「Disney」）。若內容看不出分類，使用預設分類「${defaultCategory}」。
3. 每張卡片包含：
   - inventoryCode：庫存代碼 / ID（例如 "10-1BK"、"1-2BB" 等，若無則依序給 "組號-序號"）
   - position：掃描位置文字（例如 "上排左（1）"、"上排中（2）"、"上排右（3）"、"下排左（4）"、"下排中（5）"、"下排右（6）"）
   - positionIndex：整數 1~6（優先從位置文字中的數字或庫存代碼的 -1~-6 判斷，預設照順序 1, 2, 3, 4, 5, 6）
   - name：完整卡片名稱資訊（年份、品牌、系列、球員、卡號、限量編號、Auto/RC 等）
   - clValueUsd：CardLadder USD 數值（純數字，若查無成交或空白則為 null）
   - twdPrice：新台幣參考錨定價（純整數，若表格只有 USD 沒寫台幣則自動以 Math.round(clValueUsd * 1.3 * 33) 換算；若查無成交或空白則為 null）
   - note：附註文字（如【成交過舊】、【查無成交】等，沒有則空字串）
4. 不要漏掉任何一張有效卡片，也不要把表頭列（例如「ID / 位置 / 名稱 / USD / 台幣」）當成卡片。

以下是使用者提供的原始表格內容：
"""
${rawText}
"""`;

    let responseText: string | undefined;
    let lastAiError: unknown;

    for (const provider of providers) {
      if (provider === 'rabi') {
        try {
          const rabiRes = await callRabiChatCompletion({
            systemInstruction:
              '你是專業的球卡後台資料結構化助理。請僅輸出合法的純 JSON 物件，格式為 {"groups":[{"label":"...","groupNumber":1,"category":"...","statusTag":"","cards":[{"inventoryCode":"...","position":"...","positionIndex":1,"name":"...","clValueUsd":null,"twdPrice":null,"note":""}]}]}。',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.1,
            maxTokens: 6144,
            timeoutMs: 30000,
            jsonMode: true,
          });
          responseText = rabiRes.text;
          break;
        } catch (err) {
          lastAiError = err;
          console.warn('[parse-preset-cards] Rabi AI failed, trying next provider:', err);
        }
        continue;
      }

      if (!ai) continue;
      try {
        const response = await ai.models.generateContent({
          model: GEMINI_TEXT_MODEL,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                groups: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      groupNumber: { type: Type.NUMBER },
                      category: { type: Type.STRING },
                      statusTag: { type: Type.STRING },
                      cards: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            inventoryCode: { type: Type.STRING },
                            position: { type: Type.STRING },
                            positionIndex: { type: Type.NUMBER },
                            name: { type: Type.STRING },
                            clValueUsd: { type: Type.NUMBER, nullable: true },
                            twdPrice: { type: Type.NUMBER, nullable: true },
                            note: { type: Type.STRING },
                          },
                          required: ['inventoryCode', 'position', 'positionIndex', 'name'],
                        },
                      },
                    },
                    required: ['label', 'cards'],
                  },
                },
              },
              required: ['groups'],
            },
          },
        });
        responseText = response.text;
        break;
      } catch (err) {
        lastAiError = err;
        console.warn('[parse-preset-cards] Gemini failed, trying next provider:', err);
      }
    }

    if (!responseText) {
      throw lastAiError || new Error('AI 解析表格失敗');
    }

    const parsed = safeParseJson<{ groups?: any[] }>(responseText, { groups: [] });
    const rawGroups = Array.isArray(parsed.groups) ? parsed.groups : [];

    const VALID_CATEGORIES = new Set(['籃球', '棒球', '足球', '美足', 'Marvel', 'Disney', '女孩卡', '女優', 'TCG', '其他']);
    const DEFAULT_POSITIONS = [
      '上排左（1）',
      '上排中（2）',
      '上排右（3）',
      '下排左（4）',
      '下排中（5）',
      '下排右（6）',
    ];

    const normalizedGroups = rawGroups
      .filter((g) => g && Array.isArray(g.cards) && g.cards.length > 0)
      .map((g, gIdx) => {
        const label = String(g.label || `自訂卡組 ${gIdx + 1}`).trim();
        const numMatch = label.match(/(\d+)/);
        const groupNumber = Number.isFinite(Number(g.groupNumber)) && Number(g.groupNumber) > 0
          ? Math.floor(Number(g.groupNumber))
          : (numMatch ? parseInt(numMatch[1], 10) : gIdx + 1);
        const category = VALID_CATEGORIES.has(String(g.category || '').trim())
          ? String(g.category).trim()
          : defaultCategory;

        const cards = g.cards
          .filter((c: any) => c && String(c.name || '').trim())
          .map((c: any, cIdx: number) => {
            const posIdxRaw = Number(c.positionIndex);
            const positionIndex = Number.isInteger(posIdxRaw) && posIdxRaw >= 1 && posIdxRaw <= 12
              ? posIdxRaw
              : cIdx + 1;
            const clVal = c.clValueUsd !== null && c.clValueUsd !== undefined && Number.isFinite(Number(c.clValueUsd))
              ? Number(Number(c.clValueUsd).toFixed(2))
              : null;
            const twdVal = c.twdPrice !== null && c.twdPrice !== undefined && Number.isFinite(Number(c.twdPrice))
              ? Math.round(Number(c.twdPrice))
              : (clVal !== null && clVal > 0 ? Math.round(clVal * 1.3 * 33) : null);

            return {
              inventoryCode: String(c.inventoryCode || `${groupNumber}-${positionIndex}`).trim(),
              position: String(c.position || DEFAULT_POSITIONS[(positionIndex - 1) % DEFAULT_POSITIONS.length]).trim(),
              positionIndex,
              name: String(c.name).trim(),
              clValueUsd: clVal,
              twdPrice: twdVal,
              ...(c.note && String(c.note).trim() ? { note: String(c.note).trim() } : {}),
            };
          });

        return {
          id: `custom-${Date.now()}-${gIdx}-${Math.random().toString(36).slice(2, 7)}`,
          groupNumber,
          label,
          category,
          ...(g.statusTag && String(g.statusTag).trim() ? { statusTag: String(g.statusTag).trim() } : {}),
          cards,
        };
      })
      .filter((g) => g.cards.length > 0);

    if (normalizedGroups.length === 0) {
      return NextResponse.json({ success: false, error: 'AI 未能在內容中辨識出有效的卡片資料，請確認表格內容。' }, { status: 400 });
    }

    return NextResponse.json({ success: true, groups: normalizedGroups });
  } catch (error: any) {
    console.error('[API /api/admin/parse-preset-cards] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'AI 解析表格時發生錯誤，請稍後再試或改用快速規則解析。' },
      { status: error?.statusCode || 500 }
    );
  }
}
