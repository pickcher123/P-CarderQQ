import { NextRequest, NextResponse } from 'next/server';
import { WebhookEvent, validateSignature } from '@line/bot-sdk';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { loadSupportConfig, resolveSupportReply } from '@/lib/ai-support-service';
import {
  LineQuickReplyItemInput,
  pushLineMessage,
  replyLineMessages,
  replyLineTextWithQuickReplies,
} from '@/lib/line';
import {
  buildOwnerDailyDrawDigest,
  type DailyDrawNotifySlot,
} from '@/lib/daily-draw-owner-notify';

const OWNER_QUICK_REPLIES: LineQuickReplyItemInput[] = [
  { label: '⏰ 20:00 倒數文案', text: '倒數文案' },
  { label: '🎉 21:00 開獎榜單', text: '開獎榜單' },
  { label: '🔥 22:00 開搶文案', text: '開搶文案' },
  { label: '🎯 即時卡池', text: '查詢目前卡池狀態' },
];

function detectOwnerDigestCommand(text: string): DailyDrawNotifySlot | null {
  const clean = text.trim().toLowerCase();
  if (/^(倒數文案|催票文案|抽獎文案|20點文案|群組文案|bingo文案|賓果文案)$/.test(clean)) {
    return 'countdown';
  }
  if (/^(開獎榜單|開獎文案|21點文案|中獎名單|bingo開獎)$/.test(clean)) {
    return 'result';
  }
  if (/^(開搶文案|22點文案|新一期文案|新期開搶)$/.test(clean)) {
    return 'open';
  }
  return null;
}

const LINE_QUICK_REPLIES: LineQuickReplyItemInput[] = [
  { label: '📦 出貨日與運費', text: '請問固定出貨日與運費怎麼算？' },
  { label: '💎 買回機制', text: '卡片買回折數與回饋怎麼計算？' },
  { label: '🔍 查單引導', text: '我要查詢我的出貨訂單進度' },
  { label: '📖 玩法規則', text: '請介紹 P+Carder 玩法與許願卡包規則' },
  { label: '🎯 即時卡池', text: '查詢目前卡池狀態' },
  { label: '🙋 轉真人客服', text: '我要轉接真人客服' },
];

function resolveSiteBaseUrl(req: NextRequest): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    '';
  if (configured) return configured.replace(/\/+$/, '');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return '';
}

function formatLineReplyBody(
  reply: string,
  actions: Array<{ label: string; href: string; external?: boolean }>,
  siteBaseUrl: string
): string {
  const linkLines: string[] = [];
  for (const act of actions.slice(0, 2)) {
    if (act.external && act.href.startsWith('http')) {
      linkLines.push(`🔗 ${act.label}：${act.href}`);
    } else if (siteBaseUrl && act.href.startsWith('/')) {
      linkLines.push(`🔗 ${act.label}：${siteBaseUrl}${act.href}`);
    }
  }
  if (linkLines.length === 0) return reply;
  return `${reply}\n\n${linkLines.join('\n')}`;
}

export async function handleLineWebhookRequest(req: NextRequest): Promise<NextResponse> {
  const channelSecret = process.env.LINE_CHANNEL_SECRET?.trim() || '';
  if (!channelSecret) {
    return new NextResponse('Webhook secret not configured', { status: 503 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-line-signature') || '';

  if (!signature || !validateSignature(rawBody, channelSecret, signature)) {
    return new NextResponse('Invalid signature', { status: 401 });
  }

  let parsed: { events?: WebhookEvent[] } = {};
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const events = Array.isArray(parsed?.events) ? parsed.events : [];
  if (events.length === 0) {
    // LINE Developers Console Verify 驗證請求會送空 events 陣列
    return NextResponse.json({ success: true, verified: true });
  }

  const { config } = await loadSupportConfig();
  if (!config.enabled || !config.lineAutoReplyEnabled) {
    return NextResponse.json({ success: true, skipped: 'auto_reply_disabled' });
  }

  const siteBaseUrl = resolveSiteBaseUrl(req);
  const ownerLineId = process.env.LINE_OWNER_ID?.trim() || '';
  const db = getAdminDb();

  for (const event of events) {
    const lineUserId =
      event.source && 'userId' in event.source && typeof event.source.userId === 'string'
        ? event.source.userId
        : undefined;

    // 1. 新加入好友自動歡迎詞 + 快捷按鈕
    if (event.type === 'follow' && event.replyToken) {
      await replyLineTextWithQuickReplies(
        event.replyToken,
        `${config.welcomeMessage}\n\n👇 直接點選下方快捷鍵，24H 秒答！`,
        LINE_QUICK_REPLIES
      );
      continue;
    }

    // 2. 文字訊息或 Postback 訊息
    let userText = '';
    let replyToken = '';

    if (event.type === 'message' && event.message?.type === 'text') {
      userText = String(event.message.text || '').trim();
      replyToken = event.replyToken || '';
    } else if (event.type === 'postback') {
      userText = String(event.postback?.data || '').trim();
      replyToken = event.replyToken || '';
    } else {
      continue;
    }

    if (!userText || !replyToken) continue;

    // 站長專屬即時快報指令（嚴格限定 LINE_OWNER_ID，Reply 模式 0 推播額度消耗）
    if (ownerLineId && lineUserId && lineUserId === ownerLineId) {
      const ownerSlot = detectOwnerDigestCommand(userText);
      if (ownerSlot) {
        try {
          const digest = await buildOwnerDailyDrawDigest(ownerSlot);
          await replyLineMessages(
            replyToken,
            [digest.adminBubble, digest.groupBubble],
            OWNER_QUICK_REPLIES
          );
          continue;
        } catch (ownerErr) {
          console.error('[line-support-handler] Owner digest command failed:', ownerErr);
        }
      }
    }

    try {
      const result = await resolveSupportReply({
        message: userText,
        channel: 'line',
        lineUserId: lineUserId || null,
      });

      const formattedText = formatLineReplyBody(result.reply, result.actions, siteBaseUrl);
      await replyLineTextWithQuickReplies(replyToken, formattedText, LINE_QUICK_REPLIES);

      // 若觸發轉真人客服，同步寫入站內信收件匣並推播通知站長（若有設 LINE_OWNER_ID）
      if (result.needsHuman) {
        if (db) {
          void db.collection('siteMessages').add({
            direction: 'user_to_admin',
            recipientId: 'ADMIN',
            recipientName: 'P+Carder 客服團隊',
            senderId: lineUserId || 'LINE_USER',
            senderName: lineUserId ? `LINE@ 用戶 (${lineUserId.slice(-6)})` : 'LINE@ 用戶',
            senderEmail: '',
            subject: `【LINE@ 轉真人】${userText.slice(0, 36)}`,
            content: `【來源】LINE@ AI 一線客服轉人工\n【LINE User ID】${lineUserId || '未知'}\n【用戶訊息】\n${userText}`,
            category: 'AI轉人工',
            isRead: false,
            createdAt: FieldValue.serverTimestamp(),
          });
        }
        if (ownerLineId && ownerLineId !== lineUserId) {
          void pushLineMessage(
            ownerLineId,
            `🔔【LINE@ 轉真人客服通知】\nLINE 用戶尾碼：${lineUserId ? lineUserId.slice(-6) : '未知'}\n訊息：${userText.slice(0, 180)}\n\n請至 LINE Official Account Manager 或後台「AI 客服中心」跟進。`
          );
        }
      }
    } catch (err) {
      console.error('[line-support-handler] Failed to process event:', err);
    }
  }

  return NextResponse.json({ success: true });
}
