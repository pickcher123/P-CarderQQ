/**
 * Rabi (UnieAI) OpenAI-Compatible AI Client
 *
 * 官方端點參考：https://rabi.unieai.com/zh-tw/help/api-reference
 * - Base URL: https://rabi.unieai.com (呼叫 POST /api/desktop/v1/chat/completions)
 * - Auth: Authorization: Bearer <RABI_API_KEY>
 * - 支援純文字對話、JSON 結構化輸出與圖片辨識（acceptsImages: true）
 */

export const DEFAULT_RABI_BASE_URL = 'https://rabi.unieai.com';

export const RABI_FALLBACK_MODELS = [
  'UNAI-DeepSeek-V4.1-Flash',
  'UNAI-qwen4-35b-a3b',
  'UNAI-Muse-Spark-Open',
  'UNAI-Inkling-2-Mini',
] as const;

export type RabiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface RabiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | RabiContentPart[];
}

export interface RabiChatOptions {
  messages: RabiChatMessage[];
  systemInstruction?: string;
  models?: string[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}

export interface RabiChatResult {
  text: string;
  model: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export function getRabiApiKey(): string | null {
  const raw = (process.env.RABI_API_KEY || '').trim();
  if (!raw || raw === 'YOUR_RABI_API_KEY') return null;
  return raw;
}

export function getGeminiApiKey(): string | null {
  const raw = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY || '').trim();
  if (!raw || raw === 'YOUR_API_KEY') return null;
  return raw;
}

export function isRabiAiConfigured(): boolean {
  return Boolean(getRabiApiKey());
}

export function isGeminiAiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getRabiChatCompletionsUrl(): string {
  const rawBase = (process.env.RABI_BASE_URL || DEFAULT_RABI_BASE_URL).trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(rawBase)) {
    return rawBase;
  }
  if (/\/api\/desktop\/v1$/i.test(rawBase)) {
    return `${rawBase}/chat/completions`;
  }
  return `${rawBase}/api/desktop/v1/chat/completions`;
}

export function getRabiModelOrder(preferredModels?: string[]): string[] {
  const envDefault = (process.env.RABI_DEFAULT_MODEL || '').trim();
  const candidates = [
    ...(preferredModels || []),
    ...(envDefault ? [envDefault] : []),
    ...RABI_FALLBACK_MODELS,
  ].filter(Boolean);
  return Array.from(new Set(candidates));
}

/**
 * 決定文字／視覺任務的 AI 供應商優先順序。
 * - AI_PROVIDER=gemini：優先 Gemini，失敗再備援 Rabi
 * - AI_PROVIDER=rabi：優先 Rabi，失敗再備援 Gemini
 * - AI_PROVIDER=auto（預設）：若已設定 RABI_API_KEY 則優先 Rabi 並自動備援 Gemini；否則走 Gemini
 */
export function getProviderPriority(): Array<'rabi' | 'gemini'> {
  const mode = (process.env.AI_PROVIDER || 'auto').trim().toLowerCase();
  const hasRabi = isRabiAiConfigured();
  const hasGemini = isGeminiAiConfigured();

  if (mode === 'gemini') {
    const order: Array<'rabi' | 'gemini'> = [];
    if (hasGemini) order.push('gemini');
    if (hasRabi) order.push('rabi');
    return order;
  }

  // 'rabi' 或 'auto'：優先已設定的 Rabi，備援 Gemini
  const order: Array<'rabi' | 'gemini'> = [];
  if (hasRabi) order.push('rabi');
  if (hasGemini) order.push('gemini');
  return order;
}

function parseRabiErrorPayload(rawText: string, status: number): { code: string; message: string } {
  try {
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.error === 'string') {
      return { code: parsed.error, message: `Rabi API error (${status}): ${parsed.error}` };
    }
    if (parsed?.error && typeof parsed.error === 'object') {
      const code = String(parsed.error.code || parsed.error.type || `http_${status}`);
      const msg = String(parsed.error.message || code);
      return { code, message: `Rabi API error (${status} ${code}): ${msg}` };
    }
  } catch {
    // plain text error
  }
  return {
    code: `http_${status}`,
    message: `Rabi API HTTP ${status}: ${rawText.slice(0, 240)}`,
  };
}

function isFatalRabiError(status: number, code: string): boolean {
  if (status === 401) return true;
  if (status === 403 && /insufficient_scope|account_pending|org_membership_revoked/i.test(code)) {
    return true;
  }
  if (status === 429 && /plan_limit_reached|org_pool_exhausted|org_spend_limit_reached/i.test(code)) {
    return true;
  }
  if (status === 402 && /org_wallet_empty/i.test(code)) {
    return true;
  }
  return false;
}

/**
 * 呼叫 Rabi OpenAI 相容端點（含多模型自動備援與逾時保護）。
 * 注意：Rabi 上部分模型（如 DeepSeek-V4.1-Flash / Qwen4）為推理模型，
 * reasoning_tokens 會計入 max_tokens，因此預設給予充裕額度（2048+）避免回覆被截斷。
 */
export async function callRabiChatCompletion(options: RabiChatOptions): Promise<RabiChatResult> {
  const apiKey = getRabiApiKey();
  if (!apiKey) {
    throw Object.assign(new Error('伺服器未配置 RABI_API_KEY'), { statusCode: 500 });
  }

  const endpoint = getRabiChatCompletionsUrl();
  const models = getRabiModelOrder(options.models);
  const timeoutMs = options.timeoutMs ?? 24000;
  const maxTokens = Math.max(options.maxTokens ?? 2048, options.jsonMode ? 4096 : 1536);

  const builtMessages: RabiChatMessage[] = [];
  if (options.systemInstruction && options.systemInstruction.trim()) {
    const sysText = options.jsonMode
      ? `${options.systemInstruction.trim()}\n\n【重要輸出規範】請僅輸出合法的純 JSON，不要附加 Markdown 說明文字或前後寒暄。`
      : options.systemInstruction.trim();
    builtMessages.push({ role: 'system', content: sysText });
  }
  builtMessages.push(...options.messages);

  let lastErr: unknown;

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const payload: Record<string, unknown> = {
        model,
        messages: builtMessages,
        stream: false,
        temperature: options.temperature ?? 0.3,
        max_tokens: maxTokens,
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        const { code, message } = parseRabiErrorPayload(rawText, res.status);
        const err = Object.assign(new Error(message), { statusCode: res.status, code });
        if (isFatalRabiError(res.status, code)) {
          throw err;
        }
        lastErr = err;
        console.warn(`[rabi-ai] Model ${model} failed (${res.status} ${code}), trying next model`);
        continue;
      }

      const data = JSON.parse(rawText);
      const choice = data?.choices?.[0];
      const rawContent = choice?.message?.content;
      const text =
        typeof rawContent === 'string'
          ? rawContent.trim()
          : Array.isArray(rawContent)
            ? rawContent
                .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
                .join('')
                .trim()
            : '';

      if (!text) {
        const finishReason = choice?.finish_reason || 'empty';
        throw Object.assign(
          new Error(`Rabi model ${model} returned empty content (finish_reason: ${finishReason})`),
          { statusCode: 502 }
        );
      }

      return {
        text,
        model: `rabi/${model}`,
        usage: data?.usage,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        lastErr = Object.assign(
          new Error(`Rabi 模型 (${model}) 回應逾時 (${Math.round(timeoutMs / 1000)}s)`),
          { statusCode: 504 }
        );
      } else if (isFatalRabiError(Number(err?.statusCode || 0), String(err?.code || ''))) {
        throw err;
      } else {
        lastErr = err;
      }
      console.warn(`[rabi-ai] Model ${model} error:`, (lastErr as any)?.message || lastErr);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr || Object.assign(new Error('Rabi AI 服務暫時無法使用'), { statusCode: 502 });
}

export function safeParseAiJson<T>(rawText: string | null | undefined, fallback: T): T {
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
