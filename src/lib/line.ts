import { messagingApi } from '@line/bot-sdk';

let lineClient: messagingApi.MessagingApiClient | null = null;

export function getLineMessagingClient(): messagingApi.MessagingApiClient | null {
  const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() || '';
  if (!channelAccessToken) {
    return null;
  }
  if (!lineClient) {
    lineClient = new messagingApi.MessagingApiClient({
      channelAccessToken,
    });
  }
  return lineClient;
}

export async function pushLineMessage(userId: string, message: string): Promise<boolean> {
  return pushLineMessages(userId, [message]);
}

/**
 * 單次 Push API 呼叫最多可發送 5 則文字氣泡（僅消耗 1 則 LINE 推播額度）
 */
export async function pushLineMessages(userId: string, messages: string[]): Promise<boolean> {
  const client = getLineMessagingClient();
  if (!client) {
    console.warn('[line] LINE_CHANNEL_ACCESS_TOKEN is not set');
    return false;
  }
  const cleanMessages = messages
    .map((m) => String(m || '').trim())
    .filter(Boolean)
    .slice(0, 5);
  if (!userId || cleanMessages.length === 0) return false;

  try {
    await client.pushMessage({
      to: userId,
      messages: cleanMessages.map((text) => ({
        type: 'text',
        text: text.slice(0, 4900),
      })),
    });
    return true;
  } catch (error) {
    console.error('[line] Error pushing LINE messages:', error);
    return false;
  }
}

export interface LineQuickReplyItemInput {
  label: string;
  text: string;
}

export async function replyLineTextWithQuickReplies(
  replyToken: string,
  text: string,
  quickReplies?: LineQuickReplyItemInput[]
): Promise<boolean> {
  return replyLineMessages(replyToken, [text], quickReplies);
}

/**
 * 單次 Reply API 呼叫回覆多則文字氣泡（0 推播額度消耗），quickReply 附加於最後一則氣泡
 */
export async function replyLineMessages(
  replyToken: string,
  messages: string[],
  quickReplies?: LineQuickReplyItemInput[]
): Promise<boolean> {
  const client = getLineMessagingClient();
  if (!client || !replyToken) {
    console.warn('[line] Missing LINE_CHANNEL_ACCESS_TOKEN or replyToken');
    return false;
  }

  const cleanMessages = messages
    .map((m) => String(m || '').trim())
    .filter(Boolean)
    .slice(0, 5);
  if (cleanMessages.length === 0) return false;

  const quickReplyItems: messagingApi.QuickReplyItem[] | undefined =
    Array.isArray(quickReplies) && quickReplies.length > 0
      ? quickReplies.slice(0, 13).map((item) => ({
          type: 'action',
          action: {
            type: 'message',
            label: item.label.slice(0, 20),
            text: item.text.slice(0, 300),
          },
        }))
      : undefined;

  try {
    await client.replyMessage({
      replyToken,
      messages: cleanMessages.map((text, idx) => ({
        type: 'text',
        text: text.slice(0, 4900),
        ...(quickReplyItems && idx === cleanMessages.length - 1
          ? { quickReply: { items: quickReplyItems } }
          : {}),
      })),
    });
    return true;
  } catch (error) {
    console.error('[line] Error replying LINE messages:', error);
    return false;
  }
}
