import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * 舊版拼卡／轉盤專區已正式下線，封閉此 API 端點以符合全站合規營運規範。
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: '此舊版活動專區已停止服務，請改至「許願池」或「GodPack 一番賞」體驗。',
    },
    { status: 410 }
  );
}
