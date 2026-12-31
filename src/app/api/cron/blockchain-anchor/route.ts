import { NextRequest, NextResponse } from 'next/server';
import { POST as runBlockchainAnchor } from '@/app/api/admin/blockchain-anchor/route';
import { timingSafeEqualStr } from '@/lib/server-auth';

/**
 * 自動定時上鏈排程端點（供 Vercel Cron / Google Cloud Scheduler 呼叫）
 * - 驗證 Authorization: Bearer <CRON_SECRET> 或 x-cron-secret: <CRON_SECRET>
 * - 自動將尚未上鏈的開獎紀錄打包成 Merkle Root 寫入 Base 公鏈
 */
async function handleCron(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: '尚未設定 CRON_SECRET 環境變數' },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerSecret = req.headers.get('x-cron-secret')?.trim() || '';

  if (!timingSafeEqualStr(bearer, cronSecret) && !timingSafeEqualStr(headerSecret, cronSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // 轉發給核心批次上鏈處理器（帶入 x-cron-secret 授權）
  const headers = new Headers(req.headers);
  headers.set('x-cron-secret', cronSecret);
  const internalReq = new NextRequest(req.url, {
    method: 'POST',
    headers,
  });

  return runBlockchainAnchor(internalReq);
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
