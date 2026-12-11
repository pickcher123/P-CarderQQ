import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/server-auth';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const { 
      prompt, 
      title = '', 
      category = '', 
      type = 'card-pool', // 'card-pool' | 'news-banner' | 'category' | 'general'
      style = 'obsidian-gold', 
      aspectRatio = '16:9', // '16:9' | '4:3' | '3:4' | '1:1' | '9:16'
      enhancePrompt = true
    } = await req.json();

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: '伺服器未配置 GEMINI_API_KEY 環境變數' },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    let finalPrompt = prompt || title;

    const styleDescriptions: Record<string, string> = {
      'obsidian-gold': 'P+CARDER signature luxury editorial style: deep dark obsidian navy starry background (#080d1a to #0d1528), subtle constellation lines and faint wireframe collectible card outlines, soft warm champagne-gold radial corner glows, refined metallic champagne-gold (#FDE68A to #C89B3C) icon and hairline divider with center diamond accent, minimalist ultra-premium composition, restrained lighting, zero garish rainbow neon',
      'pixel-art': 'Pixel Art style, authentic 16-bit retro arcade game sprite aesthetic, crisp pixel grid, vibrant nostalgic 90s console gaming colors, pixelated sports card collectibles',
      'cinematic': 'Cinematic luxury, hyper-realistic, dramatic stadium volumetric lighting, glistening metallic gold foil textures',
      'holographic': 'Holographic laser, rainbow prism reflections, chrome metallic shine',
      '3d-render': '3D studio render, octane render, smooth glossy materials, hyper-detailed reflections',
      'cyberpunk': 'Cyberpunk neon, glowing electric blue and magenta, futuristic metropolis glow',
      'anime': 'Ethereal Japanese anime illustration, celestial light beams, sparkling particle effects',
    };
    const currentStyleGuide = styleDescriptions[style] || style;

    // 如果使用者只輸入簡短文字或勾選了 AI 擴寫潤飾，先用 gemini-4-neon 將 prompt 轉化為極致質感的生圖指令
    if (enhancePrompt && finalPrompt) {
      try {
        const enhancerPrompt = `You are a world-class prompt engineer for AI image generators (like Imagen / Gemini Image Generation).
The user wants an image for a premium sports trading card & mystery box platform (P-Carder).
Context Type: ${type}
Target Title/Topic: ${title}
Category: ${category}
User Notes: ${prompt}
Style Preference: ${style} (${currentStyleGuide})

TASK:
Write a single, vivid, high-impact English prompt (under 120 words) for the image generator.
Focus on:
- Subject: Detailed subject (e.g. pristine luxury sports card packs, championship trophies, collectible trading cards). ${style === 'pixel-art' ? 'CRITICAL REQUIREMENT: Strictly ensure authentic 16-bit retro pixel art aesthetic with visible pixel grid, sharp pixel edges, and retro arcade game graphics. Do NOT make it smooth or photorealistic.' : ''}
- Lighting & Atmosphere: Dramatic lighting and color palette matching the requested ${style} style.
- NO text, letters, or spelling inside the image. Clean, professional composition suitable for a ${aspectRatio} banner or cover.

Output ONLY the prompt text in English, no introductory or concluding remarks.`;

        const enhancementRes = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: enhancerPrompt,
        });

        const enhancedText = enhancementRes.text?.trim();
        if (enhancedText) {
          finalPrompt = enhancedText;
        }
      } catch (enhanceErr) {
        console.warn('Prompt enhancement fallback to original:', enhanceErr);
      }
    } else if (style === 'pixel-art' && !finalPrompt.toLowerCase().includes('pixel')) {
      finalPrompt = `${finalPrompt}, 16-bit retro pixel art style, crisp arcade pixel graphics`;
    }

    // 呼叫生圖模型：全站預設使用 Nano Banana 3 (gemini-3-pro-image-preview)，失敗時自動備援
    const imageModels = ['gemini-3-pro-image-preview', 'gemini-3.1-flash-image-preview'];
    for (const modelName of imageModels) {
      try {
        const imageResponse = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [{ text: finalPrompt }],
          },
          config: {
            imageConfig: {
              aspectRatio: aspectRatio as '1:1' | '3:4' | '4:3' | '9:16' | '16:9',
            },
          },
        });

        const parts = imageResponse.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          if ('inlineData' in part && part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            const imageUrl = `data:${mime};base64,${part.inlineData.data}`;
            return NextResponse.json({
              success: true,
              imageUrl,
              usedPrompt: finalPrompt,
              model: modelName,
            });
          }
        }
      } catch (modelErr: any) {
        console.warn(`${modelName} failed, trying next model:`, modelErr?.message);
      }
    }

    // 最終備援模型 imagen-3.0-generate-002
    try {
      const imagenResponse = await ai.models.generateImages({
        model: 'imagen-3.0-generate-002',
        prompt: finalPrompt,
        config: {
          numberOfImages: 1,
          aspectRatio: (['1:1', '3:4', '4:3', '9:16', '16:9'].includes(aspectRatio) ? aspectRatio : '16:9') as any,
          outputMimeType: 'image/jpeg',
        },
      });

      const generatedImage = imagenResponse.generatedImages?.[0];
      if (generatedImage?.image?.imageBytes) {
        const imageUrl = `data:image/jpeg;base64,${generatedImage.image.imageBytes}`;
        return NextResponse.json({
          success: true,
          imageUrl,
          usedPrompt: finalPrompt,
          model: 'imagen-3.0-generate-002',
        });
      }
    } catch (imagenErr: any) {
      console.error('All image generation models failed:', imagenErr);
      throw imagenErr;
    }

    return NextResponse.json(
      { error: '模型未能產出有效圖片，請嘗試修改關鍵字後重試' },
      { status: 500 }
    );

  } catch (error: any) {
    console.error('AI Image Generation API Error:', error);
    return NextResponse.json(
      { error: error?.message || '生成圖片時發生錯誤，請檢查 API Key 或網路狀態' },
      { status: 500 }
    );
  }
}
