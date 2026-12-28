import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { getNextShippingDaySummary } from '@/lib/ai-support-knowledge';
import {
  SupportChatTurn,
  loadSupportConfig,
  resolveSupportReply,
} from '@/lib/ai-support-service';
import { pushLineMessage } from '@/lib/line';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// 輕量記憶體節流：避免單一來源洗頻消耗 Gemini 額度（每分鐘最多 25 次）
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || entry.resetAt <= now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 25) return false;
  entry.count += 1;
  return true;
}

async function resolveOptionalUser(req: Request): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) return null;

  const adminAuth = getAdminAuth();
  if (!adminAuth) return null;

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: (decoded.email || '').toLowerCase().trim(),
    };
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const { config, supportLineUrl } = await loadSupportConfig();
    const nextShippingSummary = getNextShippingDaySummary(config.shippingDaysOfWeek);

    return NextResponse.json({
      success: true,
      enabled: config.enabled,
      departmentName: config.departmentName,
      serviceHours: config.serviceHours,
      shippingSchedule: config.shippingSchedule,
      nextShippingSummary,
      welcomeMessage: config.welcomeMessage,
      supportLineUrl,
      quickTopics: [
        { id: 'rules', label: '玩法規則', message: '請介紹 P+Carder 玩法與許願卡包規則' },
        { id: 'shipping', label: '出貨日與運費', message: '請問固定出貨日與運費怎麼算？' },
        { id: 'buyback', label: '買回機制', message: '卡片買回折數與回饋怎麼計算？' },
        { id: 'order_lookup', label: '查單引導', message: '我要查詢我的出貨訂單進度' },
        { id: 'fairness', label: '斷線與公平', message: '抽卡斷線怎麼辦？怎麼驗證公平性？' },
      ],
    });
  } catch (err: any) {
    console.error('[API /api/support/chat GET] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '讀取 AI 客服設定失敗' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const forwarded = req.headers.get('x-forwarded-for') || '';
    const clientIp = forwarded.split(',')[0]?.trim() || 'unknown';
    const user = await resolveOptionalUser(req);
    const rateKey = user ? `uid:${user.uid}` : `ip:${clientIp}`;

    if (!checkRateLimit(rateKey)) {
      return NextResponse.json(
        { success: false, error: '提問頻率過高，請稍候 1 分鐘再試。' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'chat').trim();

    // 一鍵轉人工客服（寫入雙向站內信收件匣 + 記錄 AI 轉人工日誌 + 選配 LINE 通知站長）
    if (action === 'escalate') {
      const issue = String(body?.message || '').trim().slice(0, 1500);
      const orderRef = String(body?.orderRef || '').trim().slice(0, 60);
      const contactHint = String(body?.contact || '').trim().slice(0, 120);

      if (!issue) {
        return NextResponse.json(
          { success: false, error: '請簡要描述您需要真人客服協助的問題。' },
          { status: 400 }
        );
      }

      const db = getAdminDb();
      if (!db) {
        return NextResponse.json(
          { success: false, error: '系統暫時忙碌，請改用官方 LINE@ 聯繫客服。' },
          { status: 503 }
        );
      }

      let senderName = '訪客用戶';
      let senderEmail = user?.email || contactHint || '';
      if (user?.uid) {
        const userSnap = await db.collection('users').doc(user.uid).get().catch(() => null);
        const uData = userSnap?.data() || {};
        senderName = String(uData.username || uData.realName || user.email || '會員');
        senderEmail = String(uData.email || user.email || senderEmail);
      }

      const fullContent = [
        `【來源】AI 一線客服轉人工工單`,
        orderRef ? `【關聯單號】${orderRef}` : null,
        contactHint ? `【聯絡資訊】${contactHint}` : null,
        `【問題內容】\n${issue}`,
      ]
        .filter(Boolean)
        .join('\n');

      await Promise.all([
        db.collection('siteMessages').add({
          direction: 'user_to_admin',
          recipientId: 'ADMIN',
          recipientName: 'P+Carder 客服團隊',
          senderId: user?.uid || 'GUEST_SUPPORT',
          senderName,
          senderEmail,
          subject: `【AI 客服轉真人】${issue.slice(0, 36)}`,
          content: fullContent,
          category: 'AI轉人工',
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        }),
        db.collection('aiSupportLogs').add({
          channel: 'web',
          intent: 'human_handoff',
          resolvedBy: 'human_handoff',
          needsHuman: true,
          humanResolved: false,
          userMessage: `[轉真人客服] ${issue}`.slice(0, 500),
          replyPreview: '已建立站內信轉人工工單，等待客服團隊回覆。',
          userId: user?.uid || null,
          userEmail: senderEmail || null,
          lineUserId: null,
          createdAt: FieldValue.serverTimestamp(),
        }),
      ]);

      const ownerLineId = process.env.LINE_OWNER_ID?.trim();
      if (ownerLineId) {
        void pushLineMessage(
          ownerLineId,
          `🔔【P+Carder AI 客服轉人工提醒】\n會員：${senderName}${senderEmail ? ` (${senderEmail})` : ''}\n${orderRef ? `單號：${orderRef}\n` : ''}問題：${issue.slice(0, 180)}\n\n請至後台「站內信管理」或「AI 客服中心」回覆。`
        );
      }

      return NextResponse.json({
        success: true,
        message: '已成功轉交真人客服團隊！我們將於每日 11:00–18:00 透過站內信或您留下的聯絡方式回覆您。',
      });
    }

    // 一般 AI 一線客服問答
    const { config } = await loadSupportConfig();
    if (!config.enabled) {
      return NextResponse.json(
        { success: false, error: 'AI 一線客服目前維護中，請直接透過官方 LINE@ 聯繫客服團隊。' },
        { status: 503 }
      );
    }

    const message = String(body?.message || '').trim();
    if (!message) {
      return NextResponse.json({ success: false, error: '請輸入您想詢問的問題。' }, { status: 400 });
    }
    if (message.length > 500) {
      return NextResponse.json({ success: false, error: '單則訊息上限為 500 字。' }, { status: 400 });
    }

    const history: SupportChatTurn[] = Array.isArray(body?.history)
      ? body.history
          .filter(
            (h: any) =>
              h &&
              (h.role === 'user' || h.role === 'assistant') &&
              typeof h.content === 'string' &&
              h.content.trim().length > 0
          )
          .slice(-6)
          .map((h: any) => ({
            role: h.role,
            content: String(h.content).slice(0, 400),
          }))
      : [];

    const result = await resolveSupportReply({
      message,
      channel: 'web',
      userId: user?.uid || null,
      userEmail: user?.email || null,
      history,
    });

    return NextResponse.json({
      success: true,
      authenticated: Boolean(user),
      ...result,
    });
  } catch (err: any) {
    console.error('[API /api/support/chat POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'AI 客服暫時無法回應，請稍後再試。' },
      { status: 500 }
    );
  }
}
