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

export async function pushLineMessage(userId: string, message: string) {
  const client = getLineMessagingClient();
  if (!client) {
    console.warn('LINE_CHANNEL_ACCESS_TOKEN is not set');
    return;
  }

  try {
    await client.pushMessage({
      to: userId,
      messages: [
        {
          type: 'text',
          text: message.slice(0, 4900),
        },
      ],
    });
  } catch (error) {
    console.error('Error pushing LINE message:', error);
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
) {
  const client = getLineMessagingClient();
  if (!client || !replyToken) {
    console.warn('[line] Missing LINE_CHANNEL_ACCESS_TOKEN or replyToken');
    return;
  }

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
      messages: [
        {
          type: 'text',
          text: text.slice(0, 4900),
          ...(quickReplyItems ? { quickReply: { items: quickReplyItems } } : {}),
        },
      ],
    });
  } catch (error) {
    console.error('[line] Error replying LINE message:', error);
  }
}
