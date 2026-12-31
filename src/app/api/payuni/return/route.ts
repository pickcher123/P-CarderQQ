import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

function buildResultRedirect(req: NextRequest) {
  const envBase = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
  const base =
    envBase ||
    (process.env.NODE_ENV !== 'production' && req.nextUrl?.origin && !req.nextUrl.origin.includes('0.0.0.0')
      ? req.nextUrl.origin
      : 'https://p-carder.com');
  const status = req.nextUrl.searchParams.get('status');
  const target = new URL('/payment/result', base);
  if (status) {
    target.searchParams.set('status', status.slice(0, 32));
  }
  return NextResponse.redirect(target, { status: 303 });
}

/**
 * PAYUNi UPP 2.0 付款完成後會以 HTTP POST 表單送回 ReturnURL。
 * 此端點接收 POST 並回傳 303 See Other 導向 /payment/result 頁面，避免 App Router Page 回傳 405。
 */
export async function POST(req: NextRequest) {
  return buildResultRedirect(req);
}

export async function GET(req: NextRequest) {
  return buildResultRedirect(req);
}
