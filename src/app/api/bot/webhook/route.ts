import { NextRequest, NextResponse } from 'next/server';
import { messagingApi, WebhookEvent, validateSignature } from '@line/bot-sdk';
import { getAdminDb } from '@/lib/firebase-admin';

const channelSecret = process.env.LINE_CHANNEL_SECRET || '';
const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || '';

const client = new messagingApi.MessagingApiClient({
  channelAccessToken,
});

export async function POST(req: NextRequest) {
  try {
    if (!channelSecret) {
      return new NextResponse('Webhook secret not configured', { status: 503 });
    }
    const body = await req.text();
    const signature = req.headers.get('x-line-signature') || '';

    if (!signature || !validateSignature(body, channelSecret, signature)) {
      return new NextResponse('Invalid signature', { status: 401 });
    }

    const parsed = JSON.parse(body);
    const events: WebhookEvent[] = Array.isArray(parsed?.events) ? parsed.events : [];
    
    for (const event of events) {
      if (event.type === 'message' && event.message?.type === 'text') {
        const text = event.message.text;
        
        if (text.includes('卡池')) {
          await handlePoolQuery(event);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API /api/bot/webhook] Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function handlePoolQuery(event: WebhookEvent) {
  if (event.type !== 'message' || event.message?.type !== 'text') return;

  const db = getAdminDb();
  if (!db) {
    console.error('[API /api/bot/webhook] Database unavailable');
    return;
  }
  
  const poolsSnapshot = await db.collection('cardPools').get();
  let message = '目前卡池狀態：\n';
  
  poolsSnapshot.forEach((doc: any) => {
    const data = doc.data();
    message += `- ${data.name || '未知卡池'}: 剩餘 ${data.remainingPacks || 0} 包\n`;
  });

  await client.replyMessage({
    replyToken: event.replyToken,
    messages: [
      {
        type: 'text',
        text: message,
      },
    ],
  });
}
