import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface CitySearchSpec {
  pattern: RegExp;
  query: string;
  wikiTitle: string;
  label: string;
}

const CITY_QUERY_RULES: CitySearchSpec[] = [
  { pattern: /高雄|kaohsiung/i, query: 'Kaohsiung skyline', wikiTitle: 'Kaohsiung', label: 'KAOHSIUNG' },
  { pattern: /台北|臺北|新北|taipei/i, query: 'Taipei 101 skyline', wikiTitle: 'Taipei', label: 'TAIPEI' },
  { pattern: /台中|臺中|taichung/i, query: 'Taichung skyline', wikiTitle: 'Taichung', label: 'TAICHUNG' },
  { pattern: /台南|臺南|tainan/i, query: 'Tainan city', wikiTitle: 'Tainan', label: 'TAINAN' },
  { pattern: /桃園|taoyuan/i, query: 'Taoyuan Taiwan', wikiTitle: 'Taoyuan', label: 'TAOYUAN' },
  { pattern: /新竹|hsinchu/i, query: 'Hsinchu Taiwan', wikiTitle: 'Hsinchu', label: 'HSINCHU' },
  { pattern: /東京|tokyo|big sight|幕張|千葉/i, query: 'Tokyo skyline', wikiTitle: 'Tokyo', label: 'TOKYO' },
  { pattern: /大阪|osaka/i, query: 'Osaka skyline', wikiTitle: 'Osaka', label: 'OSAKA' },
  { pattern: /名古屋|nagoya/i, query: 'Nagoya skyline', wikiTitle: 'Nagoya', label: 'NAGOYA' },
  { pattern: /福岡|fukuoka/i, query: 'Fukuoka skyline', wikiTitle: 'Fukuoka', label: 'FUKUOKA' },
  { pattern: /首爾|韓國|seoul|coex/i, query: 'Seoul skyline', wikiTitle: 'Seoul', label: 'SEOUL' },
  { pattern: /香港|hong kong|hkcec/i, query: 'Hong Kong skyline', wikiTitle: 'Hong_Kong', label: 'HONG KONG' },
  { pattern: /澳門|macau/i, query: 'Macau skyline', wikiTitle: 'Macau', label: 'MACAU' },
  { pattern: /新加坡|singapore/i, query: 'Singapore skyline', wikiTitle: 'Singapore', label: 'SINGAPORE' },
  { pattern: /上海|shanghai/i, query: 'Shanghai skyline', wikiTitle: 'Shanghai', label: 'SHANGHAI' },
  { pattern: /北京|beijing/i, query: 'Beijing skyline', wikiTitle: 'Beijing', label: 'BEIJING' },
  { pattern: /深圳|shenzhen/i, query: 'Shenzhen skyline', wikiTitle: 'Shenzhen', label: 'SHENZHEN' },
  { pattern: /廣州|guangzhou/i, query: 'Guangzhou skyline', wikiTitle: 'Guangzhou', label: 'GUANGZHOU' },
  { pattern: /杭州|hangzhou/i, query: 'Hangzhou skyline', wikiTitle: 'Hangzhou', label: 'HANGZHOU' },
  { pattern: /成都|chengdu/i, query: 'Chengdu skyline', wikiTitle: 'Chengdu', label: 'CHENGDU' },
  { pattern: /曼谷|bangkok/i, query: 'Bangkok skyline', wikiTitle: 'Bangkok', label: 'BANGKOK' },
  { pattern: /馬尼拉|manila/i, query: 'Manila skyline', wikiTitle: 'Manila', label: 'MANILA' },
  { pattern: /芝加哥|chicago|rosemont/i, query: 'Chicago skyline', wikiTitle: 'Chicago', label: 'CHICAGO' },
  { pattern: /紐約|new york|manhattan|nj/i, query: 'Manhattan skyline', wikiTitle: 'New_York_City', label: 'NEW YORK' },
  { pattern: /洛杉磯|los angeles|burbank|anaheim|california|加州/i, query: 'Los Angeles skyline', wikiTitle: 'Los_Angeles', label: 'LOS ANGELES' },
  { pattern: /拉斯維加斯|las vegas/i, query: 'Las Vegas Strip', wikiTitle: 'Las_Vegas', label: 'LAS VEGAS' },
  { pattern: /達拉斯|dallas|texas/i, query: 'Dallas skyline', wikiTitle: 'Dallas', label: 'DALLAS' },
  { pattern: /休士頓|houston/i, query: 'Houston skyline', wikiTitle: 'Houston', label: 'HOUSTON' },
  { pattern: /奧蘭多|orlando|miami|florida/i, query: 'Miami skyline', wikiTitle: 'Miami', label: 'FLORIDA' },
  { pattern: /亞特蘭大|atlanta/i, query: 'Atlanta skyline', wikiTitle: 'Atlanta', label: 'ATLANTA' },
  { pattern: /波士頓|boston/i, query: 'Boston skyline', wikiTitle: 'Boston', label: 'BOSTON' },
  { pattern: /舊金山|san francisco/i, query: 'San Francisco skyline', wikiTitle: 'San_Francisco', label: 'SAN FRANCISCO' },
  { pattern: /西雅圖|seattle/i, query: 'Seattle skyline', wikiTitle: 'Seattle', label: 'SEATTLE' },
];

function resolveCitySpec(city: string, region: string): CitySearchSpec {
  const raw = `${city || ''} ${region || ''}`.trim();
  for (const rule of CITY_QUERY_RULES) {
    if (rule.pattern.test(raw)) return rule;
  }
  if (region === 'usa') {
    return { pattern: /.*/, query: 'Chicago skyline', wikiTitle: 'Chicago', label: 'USA' };
  }
  if (region === 'asia') {
    return { pattern: /.*/, query: 'Tokyo skyline', wikiTitle: 'Tokyo', label: 'ASIA' };
  }
  return { pattern: /.*/, query: 'Taipei 101 skyline', wikiTitle: 'Taipei', label: 'TAIWAN' };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface CacheEntry {
  urls: string[];
  expiresAt: number;
}

const cityPhotoCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

async function fetchWikimediaCityPhotos(query: string): Promise<string[]> {
  const cached = cityPhotoCache.get(query);
  if (cached && cached.expiresAt > Date.now() && cached.urls.length > 0) {
    return cached.urls;
  }

  const endpoint = new URL('https://commons.wikimedia.org/w/api.php');
  endpoint.searchParams.set('action', 'query');
  endpoint.searchParams.set('format', 'json');
  endpoint.searchParams.set('generator', 'search');
  endpoint.searchParams.set('gsrnamespace', '6');
  endpoint.searchParams.set('gsrlimit', '15');
  endpoint.searchParams.set('gsrsearch', query);
  endpoint.searchParams.set('prop', 'imageinfo');
  endpoint.searchParams.set('iiprop', 'url|size|mime');
  endpoint.searchParams.set('iiurlwidth', '960');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(endpoint.toString(), {
      headers: {
        'User-Agent': 'PCarderWeb/1.0 (https://p-carder.com; contact@p-carder.com)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const pages = data?.query?.pages ? Object.values<any>(data.query.pages) : [];

    const validUrls: string[] = [];
    for (const page of pages) {
      const title = String(page?.title || '').toLowerCase();
      if (/map|flag|logo|icon|seal|coat|emblem|chart|diagram|metro|route|subway|plan/.test(title)) {
        continue;
      }
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info.mime || '').toLowerCase();
      if (mime !== 'image/jpeg' && mime !== 'image/webp' && mime !== 'image/png') continue;
      const w = Number(info.width || 0);
      const h = Number(info.height || 0);
      if (w < 600 || h < 320) continue;
      const ratio = w / h;
      if (ratio < 1.2 || ratio > 2.8) continue;
      const thumb = String(info.thumburl || info.url || '').trim();
      if (thumb.startsWith('https://')) {
        validUrls.push(thumb);
      }
    }

    if (validUrls.length > 0) {
      cityPhotoCache.set(query, { urls: validUrls, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return validUrls;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaSummaryPhoto(wikiTitle: string): Promise<string | null> {
  const cacheKey = `wiki:${wikiTitle}`;
  const cached = cityPhotoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && cached.urls.length > 0) {
    return cached.urls[0];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`,
      {
        headers: {
          'User-Agent': 'PCarderWeb/1.0 (https://p-carder.com; contact@p-carder.com)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const url = String(data?.originalimage?.source || data?.thumbnail?.source || '').trim();
    if (url.startsWith('https://') && !url.toLowerCase().endsWith('.svg')) {
      cityPhotoCache.set(cacheKey, { urls: [url], expiresAt: Date.now() + CACHE_TTL_MS });
      return url;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 離線或連線逾時專用：暗黑曜石 × 香檳金城市天際線剪影 SVG（絕不使用站內人物照） */
function buildObsidianSkylineSvg(label: string): string {
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 18) || 'CARD SHOW';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" fill="none">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0d172c"/>
        <stop offset="60%" stop-color="#0a0f1c"/>
        <stop offset="100%" stop-color="#050811"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="62%" r="55%">
        <stop offset="0%" stop-color="#FDE68A" stop-opacity="0.22"/>
        <stop offset="65%" stop-color="#F59E0B" stop-opacity="0.04"/>
        <stop offset="100%" stop-color="#050811" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="960" height="540" fill="url(#sky)"/>
    <rect width="960" height="540" fill="url(#glow)"/>
    <g fill="#0c1426" stroke="#FDE68A" stroke-opacity="0.18" stroke-width="1.2">
      <rect x="40" y="290" width="76" height="250"/>
      <rect x="130" y="230" width="90" height="310"/>
      <rect x="235" y="185" width="70" height="355"/>
      <polygon points="365,120 405,120 425,540 345,540"/>
      <rect x="445" y="210" width="95" height="330"/>
      <rect x="558" y="155" width="84" height="385"/>
      <rect x="660" y="240" width="88" height="300"/>
      <rect x="765" y="195" width="76" height="345"/>
      <rect x="855" y="275" width="70" height="265"/>
    </g>
    <g fill="#FDE68A" fill-opacity="0.45">
      <circle cx="180" cy="95" r="2"/>
      <circle cx="310" cy="72" r="1.5"/>
      <circle cx="520" cy="88" r="2.2"/>
      <circle cx="740" cy="110" r="1.8"/>
      <circle cx="845" cy="76" r="1.5"/>
    </g>
    <text x="480" y="455" text-anchor="middle" font-family="system-ui, sans-serif" font-size="24" font-weight="900" letter-spacing="8" fill="#FDE68A" fill-opacity="0.72">${safeLabel}</text>
  </svg>`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const city = (searchParams.get('city') || '').trim();
  const region = (searchParams.get('region') || 'taiwan').trim();
  const seed = (searchParams.get('seed') || '').trim();

  const spec = resolveCitySpec(city, region);
  const urls = await fetchWikimediaCityPhotos(spec.query);

  if (urls.length > 0) {
    const idx = seed ? hashSeed(`${spec.query}:${seed}`) % urls.length : Math.floor(Math.random() * urls.length);
    return NextResponse.redirect(urls[idx], {
      status: 302,
      headers: {
        'Cache-Control': 'public, max-age=43200, s-maxage=43200, stale-while-revalidate=86400',
      },
    });
  }

  // 第二備援：Wikipedia 該城市代表風景照
  const wikiUrl = await fetchWikipediaSummaryPhoto(spec.wikiTitle);
  if (wikiUrl) {
    return NextResponse.redirect(wikiUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'public, max-age=43200, s-maxage=43200, stale-while-revalidate=86400',
      },
    });
  }

  // 最終安全備援：純粹暗金城市天際線 SVG（絕不退回人物照片）
  return new NextResponse(buildObsidianSkylineSvg(spec.label), {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
