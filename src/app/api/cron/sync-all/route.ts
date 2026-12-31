import { NextResponse } from 'next/server';
import { syncPredictionsToFirestore, syncExhibitionsToFirestore } from '@/lib/auto-sync-service';
import { autoSettlePendingPredictions } from '@/lib/prediction-settlement-service';
import { verifyCronOrAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 允許最長 60 秒供 AI 搜尋與寫入

let lastRunTime = 0;
const COOLDOWN_MS = 15 * 1000; // 15 秒基本防刷冷卻

async function handleSync(req: Request) {
  // 強制先驗證排程金鑰 (CRON_SECRET) 或管理員憑證，杜絕未授權請求觸發冷卻或探測狀態
  const denied = await verifyCronOrAdminRequest(req);
  if (denied) return denied;

  const now = Date.now();
  if (now - lastRunTime < COOLDOWN_MS) {
    return NextResponse.json({
      success: true,
      message: '排程正在冷卻中（15秒內避免重複執行），已跳過本次請求。',
      timestamp: new Date().toISOString(),
    });
  }

  lastRunTime = now;

  try {
    // 平行同步體育賽事預測、卡展，以及執行賽事賽果自動結算派獎
    const [predictionResult, exhibitionResult, settlementResult] = await Promise.allSettled([
      syncPredictionsToFirestore(),
      syncExhibitionsToFirestore(),
      autoSettlePendingPredictions(),
    ]);

    const predictions = predictionResult.status === 'fulfilled'
      ? predictionResult.value
      : { error: (predictionResult.reason as any)?.message || '同步失敗' };

    const exhibitions = exhibitionResult.status === 'fulfilled'
      ? exhibitionResult.value
      : { error: (exhibitionResult.reason as any)?.message || '同步失敗' };

    const settlements = settlementResult.status === 'fulfilled'
      ? settlementResult.value
      : { error: (settlementResult.reason as any)?.message || '結算失敗' };

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      summary: {
        predictions,
        exhibitions,
        settlements,
      },
      message: '自動排程同步與賽果派獎作業已順利執行完成！',
    });
  } catch (error: any) {
    console.error('[Cron Sync All Error]:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || '自動同步發生未知異常',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleSync(req);
}

export async function POST(req: Request) {
  return handleSync(req);
}
