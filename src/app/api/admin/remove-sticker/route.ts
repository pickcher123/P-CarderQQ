import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

interface StickerBoxHint {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

function getApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('伺服器未配置 GEMINI_API_KEY，請至 Settings > Secrets 確認金鑰設定。'),
      { statusCode: 500 }
    );
  }
  return apiKey;
}

function parseBase64Image(input: string): { data: string; mimeType: string } {
  const trimmed = String(input || '').trim();
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
    if (match) {
      return {
        mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
        data: match[2].replace(/\s+/g, ''),
      };
    }
  }
  return {
    mimeType: 'image/png',
    data: trimmed.replace(/\s+/g, ''),
  };
}

function formatBoxHintsText(boxHints: StickerBoxHint[]): string {
  if (!Array.isArray(boxHints) || boxHints.length === 0) return '';
  return boxHints
    .slice(0, 8)
    .map((b, i) => {
      const x1 = Math.max(0, Math.min(100, Math.round(Number(b.xPct) || 0)));
      const y1 = Math.max(0, Math.min(100, Math.round(Number(b.yPct) || 0)));
      const x2 = Math.max(x1 + 1, Math.min(100, Math.round((Number(b.xPct) || 0) + (Number(b.wPct) || 0))));
      const y2 = Math.max(y1 + 1, Math.min(100, Math.round((Number(b.yPct) || 0) + (Number(b.hPct) || 0))));
      return `Region ${i + 1}: x=${x1}%..${x2}%, y=${y1}%..${y2}%`;
    })
    .join('; ');
}

function pickNearestAspectRatio(width?: number, height?: number): string | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  const ratio = width / height;
  const candidates: Array<{ label: string; value: number }> = [
    { label: '1:1', value: 1 },
    { label: '2:3', value: 2 / 3 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:5', value: 4 / 5 },
    { label: '9:16', value: 9 / 16 },
    { label: '3:2', value: 3 / 2 },
    { label: '4:3', value: 4 / 3 },
    { label: '5:4', value: 5 / 4 },
    { label: '16:9', value: 16 / 9 },
  ];
  let best = candidates[0];
  let bestDiff = Math.abs(ratio - best.value);
  for (const c of candidates) {
    const diff = Math.abs(ratio - c.value);
    if (diff < bestDiff) {
      best = c;
      bestDiff = diff;
    }
  }
  return best.label;
}

function extractOutputImage(interaction: any): { data: string; mimeType: string } | null {
  if (interaction?.output_image?.data) {
    return {
      data: String(interaction.output_image.data),
      mimeType: String(interaction.output_image.mime_type || 'image/png'),
    };
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type !== 'model_output') continue;
    const content = Array.isArray(step.content) ? step.content : [];
    for (let j = content.length - 1; j >= 0; j--) {
      const item = content[j];
      if (item?.type === 'image' && item?.data) {
        return {
          data: String(item.data),
          mimeType: String(item.mime_type || 'image/png'),
        };
      }
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const rawImage = typeof body?.image === 'string' ? body.image : '';
    const rawMask = typeof body?.mask === 'string' ? body.mask : '';
    const mode: 'masked' | 'auto' = rawMask ? 'masked' : body?.mode === 'masked' ? 'masked' : 'auto';
    const boxHints: StickerBoxHint[] = Array.isArray(body?.boxHints) ? body.boxHints : [];
    const customNote = typeof body?.customNote === 'string' ? body.customNote.trim().slice(0, 300) : '';
    const imageWidth = Number(body?.width || 0);
    const imageHeight = Number(body?.height || 0);

    if (!rawImage) {
      return NextResponse.json({ success: false, error: '未提供待修復的卡片圖片資料。' }, { status: 400 });
    }

    const baseImg = parseBase64Image(rawImage);
    const maskImg = rawMask ? parseBase64Image(rawMask) : null;
    const apiKey = getApiKey();
    const aspectRatio = pickNearestAspectRatio(imageWidth, imageHeight);
    const hintStr = formatBoxHintsText(boxHints);

    const maskedPrompt = [
      'You are an expert trading card and graded slab photo restoration specialist.',
      'Remove ONLY the adhesive sticker, white blank label, price tag, seller barcode sticker, or tape located inside the white masked region(s).',
      hintStr ? `Target sticker region(s): ${hintStr}.` : '',
      customNote ? `Additional user instruction: ${customNote}.` : '',
      'Reconstruct the exact underlying clear acrylic slab plastic, beveled case edge, metallic sheen, card border, holo/foil reflection, or background texture seamlessly so no trace of the sticker, adhesive edge, or shadow remains.',
      'CRITICAL PRESERVATION RULES:',
      '- Keep 100% of the unmasked image completely untouched and identical: same framing, same aspect ratio, same lighting, same player face, same card artwork, same foil pattern.',
      '- NEVER alter, blur, or rewrite any official PSA / BGS / CGC / SGC / ARS grading label text, grade numbers, subgrades, barcodes, or certification numbers outside the mask.',
      '- Do NOT add any new text, logos, watermarks, or borders.',
    ]
      .filter(Boolean)
      .join('\n');

    const autoPrompt = [
      'You are an expert trading card and graded slab photo restoration specialist.',
      'Inspect this trading card (raw card, toploader, magnetic one-touch case, or PSA/BGS/CGC/SGC graded slab) and cleanly remove ALL removable external adhesive stickers: white blank stickers, handwritten inventory stickers, price tags, seller barcode labels, and Scotch/painter tape stuck on the outer case, sleeve, or corners.',
      hintStr ? `Pay special attention to sticker region(s): ${hintStr}.` : '',
      customNote ? `Additional user instruction: ${customNote}.` : '',
      'Seamlessly reconstruct the underlying clear plastic slab surface, beveled acrylic edge, metallic reflections, card surface, or background texture where the sticker was removed.',
      'CRITICAL PRESERVATION RULES:',
      '- DO NOT remove or modify official PSA / BGS / CGC / SGC / ARS grading slab header labels, grade scores, subgrades, official barcodes, or certification numbers.',
      '- DO NOT remove official manufacturer autograph stickers (e.g., Panini/Topps clear player autograph stickers) or official rookie/brand logos printed on the card.',
      '- Keep the exact framing, crop, aspect ratio, colors, player face, and every printed letter on the card identical.',
    ]
      .filter(Boolean)
      .join('\n');

    const aiV1Beta = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: 'v1beta',
        timeout: 120_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const aiV1 = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 120_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    let lastErr: unknown;

    // 策略 1：Nano Banana 3 (v1beta) — 支援原生 Hard Mask (`image_metadata`) 與最高精準度局部修圖
    try {
      const nb3Input: any[] =
        maskImg
          ? [
              {
                type: 'image',
                mime_type: baseImg.mimeType,
                data: baseImg.data,
                annotations: [{ type: 'image_metadata', reference_type: 'base_image' }],
              },
              {
                type: 'image',
                mime_type: 'image/png',
                data: maskImg.data,
                annotations: [{ type: 'image_metadata', reference_type: 'mask' }],
              },
              { type: 'text', text: maskedPrompt },
            ]
          : [
              {
                type: 'image',
                mime_type: baseImg.mimeType,
                data: baseImg.data,
              },
              { type: 'text', text: autoPrompt },
            ];

      const interaction = await aiV1Beta.interactions.create({
        model: 'gemini-nano-banana-3',
        input: nb3Input,
        store: false,
        response_modalities: ['image'],
        generation_config: { thinking_level: 'medium' } as any,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          image_size: '2K',
          ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
        } as any,
      });

      const out = extractOutputImage(interaction);
      if (out?.data) {
        return NextResponse.json({
          success: true,
          imageUrl: `data:${out.mimeType};base64,${out.data}`,
          model: 'gemini-nano-banana-3',
          mode,
        });
      }
      throw new Error('gemini-nano-banana-3 未回傳修復後圖片');
    } catch (err: any) {
      lastErr = err;
      console.warn('[remove-sticker] gemini-nano-banana-3 failed, falling back:', err?.message || err);
    }

    // 策略 2：Nano Banana 2.1 / Nano Banana Pro 備援（高效率且穩定的影像編輯模型）
    const fallbackModels = ['gemini-nano-banana-2.1', 'gemini-3-pro-image'] as const;
    for (const model of fallbackModels) {
      try {
        const fbInput: any[] = maskImg
          ? [
              {
                type: 'text',
                text: `${maskedPrompt}\n\nImage 1 is the original trading card photo. Image 2 is a binary mask of the exact same dimensions where WHITE pixels indicate the ONLY area(s) to edit and remove stickers from, and BLACK pixels must remain completely identical to Image 1.`,
              },
              {
                type: 'image',
                mime_type: baseImg.mimeType,
                data: baseImg.data,
              },
              {
                type: 'image',
                mime_type: 'image/png',
                data: maskImg.data,
              },
            ]
          : [
              { type: 'text', text: autoPrompt },
              {
                type: 'image',
                mime_type: baseImg.mimeType,
                data: baseImg.data,
              },
            ];

        const interaction = await aiV1.interactions.create({
          model,
          input: fbInput,
          store: false,
          response_modalities: ['image'],
          response_format: {
            type: 'image',
            ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
          } as any,
        });

        const out = extractOutputImage(interaction);
        if (out?.data) {
          return NextResponse.json({
            success: true,
            imageUrl: `data:${out.mimeType};base64,${out.data}`,
            model,
            mode,
          });
        }
        throw new Error(`${model} 未回傳修復後圖片`);
      } catch (err: any) {
        lastErr = err;
        console.warn(`[remove-sticker] ${model} failed, trying next fallback:`, err?.message || err);
      }
    }

    const rawMsg = String((lastErr as any)?.message || 'AI 強力去貼紙失敗，請稍後再試');
    const status = Number((lastErr as any)?.status || (lastErr as any)?.statusCode || 500);
    return NextResponse.json(
      { success: false, error: rawMsg },
      { status: status >= 400 && status < 600 ? status : 500 }
    );
  } catch (error: any) {
    console.error('[API /api/admin/remove-sticker] Error:', error);
    const status = Number(error?.statusCode || error?.status || 500);
    return NextResponse.json(
      { success: false, error: error?.message || 'AI 強力去貼紙發生未預期錯誤' },
      { status: status >= 400 && status < 600 ? status : 500 }
    );
  }
}
