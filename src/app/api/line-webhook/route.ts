import { NextRequest } from 'next/server';
import { handleLineWebhookRequest } from '@/lib/line-support-handler';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  return handleLineWebhookRequest(req);
}
