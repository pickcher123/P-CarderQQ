import { NextRequest, NextResponse } from 'next/server';
import dns from 'dns/promises';
import net from 'net';

// 記憶體快取代理後的圖片資料（嚴格限制項目數與總位元組上限，防記憶體耗盡）
const imageCache = new Map<string, { buffer: Buffer; contentType: string; bytes: number }>();
let imageCacheTotalBytes = 0;
const MAX_CACHE_ENTRIES = 120;
const MAX_CACHE_BYTES = 30 * 1024 * 1024; // 30MB 總上限
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 單張 10MB 上限，防 OOM DoS
const ALLOWED_PORTS = new Set(['', '80', '443']);

// 僅允許安全點陣圖 MIME，明確拒絕 image/svg+xml 以防同源 Reflected XSS
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function isValidRasterMagicBytes(buf: Buffer): boolean {
  if (!buf || buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true;
  }
  // GIF87a / GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }
  // AVIF / HEIF: ....ftyp(avif|avis|mif1|msf1)
  if (
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70
  ) {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'msf1') {
      return true;
    }
  }
  return false;
}

async function readResponseBufferWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    return Buffer.from(ab);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('PAYLOAD_TOO_LARGE');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim().split('%')[0];
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / Cloud Metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / Reserved
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('ff') ||
      normalized.startsWith('64:ff9b:') || // NAT64
      normalized.startsWith('100::') // Discard-only
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('INVALID_PROTOCOL');
  }
  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new Error('BLOCKED_PORT');
  }
  if (parsed.username || parsed.password) {
    throw new Error('CREDENTIALS_NOT_ALLOWED');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('BLOCKED_HOST');
  }

  // 若直接輸入 IP，檢查是否為私網或保留位址
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw new Error('BLOCKED_IP');
    return parsed;
  }

  // 解析所有 DNS 紀錄，防範 DNS 指向內網 / Cloud Metadata (SSRF)
  const records = await dns.lookup(host, { all: true });
  if (!records.length) throw new Error('DNS_FAILED');
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('BLOCKED_RESOLVED_IP');
    }
  }
  return parsed;
}

function setBoundedCache(key: string, buffer: Buffer, contentType: string) {
  const bytes = buffer.byteLength;
  if (bytes > MAX_CACHE_BYTES / 2) return;
  const existing = imageCache.get(key);
  if (existing) {
    imageCacheTotalBytes -= existing.bytes;
    imageCache.delete(key);
  }
  while (
    imageCache.size >= MAX_CACHE_ENTRIES ||
    (imageCacheTotalBytes + bytes > MAX_CACHE_BYTES && imageCache.size > 0)
  ) {
    const firstKey = imageCache.keys().next().value;
    if (!firstKey) break;
    const evicted = imageCache.get(firstKey);
    if (evicted) imageCacheTotalBytes -= evicted.bytes;
    imageCache.delete(firstKey);
  }
  imageCache.set(key, { buffer, contentType, bytes });
  imageCacheTotalBytes += bytes;
}

/**
 * 圖片跨域代理 API (Image Proxy API)
 * 已內建 SSRF 防護（阻擋內網/Metadata IP、非標準埠、重導向重檢、點陣圖 Magic Bytes 驗證與 10MB 大小限制）
 * 去背處理已全面改為瀏覽器端 Canvas 執行，不在伺服器執行任何外部 CLI 程式。
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const imageUrl = searchParams.get('url');

  if (!imageUrl || imageUrl.length > 2048) {
    return new NextResponse('Missing or invalid url parameter', { status: 400 });
  }

  try {
    const safeUrl = await assertSafePublicUrl(imageUrl);

    const cacheKey = safeUrl.toString();
    if (imageCache.has(cacheKey)) {
      const cached = imageCache.get(cacheKey)!;
      return new NextResponse(new Uint8Array(cached.buffer), {
        status: 200,
        headers: {
          'Content-Type': cached.contentType,
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000',
        },
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    let response: Response;
    try {
      response = await fetch(safeUrl.toString(), {
        headers: { 'User-Agent': 'Mozilla/5.0 (CardApp-ImageProxy/1.0)' },
        redirect: 'manual',
        signal: controller.signal,
      });

      // 若遇到 3xx 重導向，重新驗證目標 URL 是否仍為公開安全位址（最多追蹤 1 次）
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return new NextResponse('Blocked redirect', { status: 400 });
        const redirectedUrl = new URL(location, safeUrl).toString();
        const safeRedirect = await assertSafePublicUrl(redirectedUrl);
        response = await fetch(safeRedirect.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (CardApp-ImageProxy/1.0)' },
          redirect: 'error',
          signal: controller.signal,
        });
      }
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      return new NextResponse('Failed to fetch upstream image', { status: 502 });
    }

    const rawContentType = (response.headers.get('content-type') || '').toLowerCase();
    const contentType = rawContentType.split(';')[0].trim();
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return new NextResponse('Unsupported or unsafe image content type', { status: 415 });
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_IMAGE_BYTES) {
      return new NextResponse('Image exceeds maximum allowed size', { status: 413 });
    }

    const finalBuffer: Buffer = await readResponseBufferWithLimit(response, MAX_IMAGE_BYTES);
    if (!isValidRasterMagicBytes(finalBuffer)) {
      return new NextResponse('Invalid raster image payload', { status: 415 });
    }

    const normalizedContentType = contentType === 'image/jpg' ? 'image/jpeg' : contentType;
    setBoundedCache(cacheKey, finalBuffer, normalizedContentType);

    return new NextResponse(new Uint8Array(finalBuffer), {
      status: 200,
      headers: {
        'Content-Type': normalizedContentType,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000',
      },
    });
  } catch (error: any) {
    const code = String(error?.message || '');
    if (code === 'PAYLOAD_TOO_LARGE') {
      return new NextResponse('Image exceeds maximum allowed size', { status: 413 });
    }
    if (
      [
        'INVALID_PROTOCOL',
        'BLOCKED_PORT',
        'CREDENTIALS_NOT_ALLOWED',
        'BLOCKED_HOST',
        'BLOCKED_IP',
        'BLOCKED_RESOLVED_IP',
      ].includes(code)
    ) {
      return new NextResponse('Forbidden target URL', { status: 403 });
    }
    console.error('Image proxy error:', error);
    return new NextResponse('Failed to proxy image', { status: 502 });
  }
}
