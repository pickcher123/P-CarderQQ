import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import {
  DEFAULT_SUPPORT_CONFIG,
  SupportKnowledgeConfig,
  getNextShippingDaySummary,
  normalizeSupportConfig,
} from '@/lib/ai-support-knowledge';
import {
  SupportChannel,
  invalidateSupportConfigCache,
  loadSupportConfig,
  resolveSupportReply,
} from '@/lib/ai-support-service';
import { getRabiModelOrder, isGeminiAiConfigured, isRabiAiConfigured } from '@/lib/rabi-ai';

export const dynamic = 'force-dynamic';

function serializeTs(ts: any): number {
  if (!ts) return Date.now();
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    const { config, supportLineUrl } = await loadSupportConfig();

    const envStatus = {
      lineChannelSecret: Boolean(process.env.LINE_CHANNEL_SECRET?.trim()),
      lineChannelAccessToken: Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim()),
      lineOwnerId: Boolean(process.env.LINE_OWNER_ID?.trim()),
      rabiApiKey: isRabiAiConfigured(),
      rabiDefaultModel: getRabiModelOrder()[0],
      geminiApiKey: isGeminiAiConfigured(),
    };

    let logs: Array<{
      id: string;
      channel: string;
      intent: string;
      resolvedBy: string;
      needsHuman: boolean;
      humanResolved: boolean;
      userMessage: string;
      replyPreview: string;
      userId: string | null;
      userEmail: string | null;
      lineUserId: string | null;
      createdAtMs: number;
    }> = [];

    if (db) {
      try {
        const snap = await db
          .collection('aiSupportLogs')
          .orderBy('createdAt', 'desc')
          .limit(120)
          .get();

        logs = snap.docs.map((doc) => {
          const d = doc.data() || {};
          return {
            id: doc.id,
            channel: String(d.channel || 'web'),
            intent: String(d.intent || 'general'),
            resolvedBy: String(d.resolvedBy || 'faq_direct'),
            needsHuman: Boolean(d.needsHuman),
            humanResolved: d.humanResolved !== false,
            userMessage: String(d.userMessage || ''),
            replyPreview: String(d.replyPreview || ''),
            userId: d.userId ? String(d.userId) : null,
            userEmail: d.userEmail ? String(d.userEmail) : null,
            lineUserId: d.lineUserId ? String(d.lineUserId) : null,
            createdAtMs: serializeTs(d.createdAt),
          };
        });
      } catch (err) {
        console.warn('[API /api/admin/ai-support GET] Failed to load logs:', err);
      }
    }

    const totalCount = logs.length;
    const webCount = logs.filter((l) => l.channel === 'web').length;
    const lineCount = logs.filter((l) => l.channel === 'line').length;
    const pendingHumanCount = logs.filter((l) => l.needsHuman && !l.humanResolved).length;
    const autoResolvedCount = logs.filter((l) => !l.needsHuman).length;
    const autoResolveRate = totalCount > 0 ? Math.round((autoResolvedCount / totalCount) * 100) : 100;

    const intentBreakdown: Record<string, number> = {};
    for (const l of logs) {
      intentBreakdown[l.intent] = (intentBreakdown[l.intent] || 0) + 1;
    }

    return NextResponse.json({
      success: true,
      config,
      supportLineUrl,
      nextShippingSummary: getNextShippingDaySummary(config.shippingDaysOfWeek),
      envStatus,
      stats: {
        totalCount,
        webCount,
        lineCount,
        pendingHumanCount,
        autoResolvedCount,
        autoResolveRate,
        intentBreakdown,
      },
      logs,
    });
  } catch (err: any) {
    console.error('[API /api/admin/ai-support GET] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '讀取 AI 客服中心資料失敗' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    if (action === 'save_config') {
      const normalized = normalizeSupportConfig(body?.config as Partial<SupportKnowledgeConfig>);
      const payload: SupportKnowledgeConfig = {
        ...normalized,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.user.email || auth.user.uid,
      };

      await db.collection('systemConfig').doc('aiSupport').set(payload, { merge: true });
      invalidateSupportConfigCache();

      return NextResponse.json({
        success: true,
        config: payload,
        nextShippingSummary: getNextShippingDaySummary(payload.shippingDaysOfWeek),
        message: 'AI 一線客服知識庫與排程設定已立即生效！',
      });
    }

    if (action === 'reset_default') {
      const payload: SupportKnowledgeConfig = {
        ...DEFAULT_SUPPORT_CONFIG,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.user.email || auth.user.uid,
      };
      await db.collection('systemConfig').doc('aiSupport').set(payload);
      invalidateSupportConfigCache();
      return NextResponse.json({
        success: true,
        config: payload,
        message: '已還原為 P+Carder 預設標準知識庫。',
      });
    }

    if (action === 'test_reply') {
      const message = String(body?.message || '').trim();
      const channel: SupportChannel = body?.channel === 'line' ? 'line' : 'web';
      const simulateMember = Boolean(body?.simulateMember);
      if (!message) {
        return NextResponse.json({ success: false, error: '請輸入測試訊息' }, { status: 400 });
      }

      const result = await resolveSupportReply({
        message,
        channel,
        userId: simulateMember ? auth.user.uid : null,
        userEmail: simulateMember ? auth.user.email : null,
        dryRun: true,
      });

      return NextResponse.json({
        success: true,
        result,
      });
    }

    if (action === 'resolve_log') {
      const logId = String(body?.logId || '').trim();
      if (!logId) {
        return NextResponse.json({ success: false, error: '缺少紀錄編號' }, { status: 400 });
      }
      await db.collection('aiSupportLogs').doc(logId).update({
        humanResolved: true,
        resolvedAt: FieldValue.serverTimestamp(),
        resolvedByAdmin: auth.user.email || auth.user.uid,
      });
      return NextResponse.json({ success: true, message: '已標記為真人處理完成' });
    }

    return NextResponse.json({ success: false, error: '不支援的操作類型' }, { status: 400 });
  } catch (err: any) {
    console.error('[API /api/admin/ai-support POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '操作失敗' },
      { status: 500 }
    );
  }
}
