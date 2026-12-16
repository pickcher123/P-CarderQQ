import type { Firestore } from 'firebase-admin/firestore';
import type { WishSportCategory } from '@/types/wish-pack';

export function mapAllCardSport(rawCategory: unknown, fallback: WishSportCategory = 'basketball'): WishSportCategory {
  const s = String(rawCategory || '').toLowerCase();
  if (!s) return fallback;
  if (s.includes('籃') || s.includes('basket') || s.includes('nba')) return 'basketball';
  if (s.includes('棒') || s.includes('base') || s.includes('mlb')) return 'baseball';
  if (s.includes('足') || s.includes('soc') || s.includes('foot')) return 'soccer';
  if (s.includes('寶') || s.includes('poke') || s.includes('ptcg')) return 'pokemon';
  if (s.includes('其') || s.includes('other')) return 'other';
  return fallback;
}

export interface LiveAllCardFields {
  exists: boolean;
  title: string;
  value: number;
  imageUrl: string;
  backImageUrl: string;
  sport: WishSportCategory;
  isSold: boolean;
}

export function extractAllCardFields(
  data: Record<string, any> | undefined,
  fallbackSport: WishSportCategory = 'basketball'
): LiveAllCardFields {
  if (!data) {
    return {
      exists: false,
      title: '',
      value: 0,
      imageUrl: '',
      backImageUrl: '',
      sport: fallbackSport,
      isSold: true,
    };
  }
  const rawVal = Number(data.sellPrice ?? data.price ?? data.value ?? 0);
  const isSold =
    Boolean(data.isSold) ||
    String(data.status || '').toLowerCase() === 'sold';

  return {
    exists: true,
    title: String(data.name || data.title || '未命名卡片').trim(),
    value: Number.isFinite(rawVal) ? Math.round(rawVal) : 0,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl.trim() : '',
    backImageUrl: typeof data.backImageUrl === 'string' ? data.backImageUrl.trim() : '',
    sport: mapAllCardSport(data.category || data.sport, fallbackSport),
    isSold,
  };
}

/**
 * 批次從 allCards 讀取即時卡片資訊（名稱、價格、圖片、售出狀態）
 * 以單次 db.getAll 批處理避免 N+1 查詢
 */
export async function fetchLiveAllCardsMap(
  db: Firestore,
  sourceCardIds: string[]
): Promise<Map<string, LiveAllCardFields>> {
  const map = new Map<string, LiveAllCardFields>();
  const uniqueIds = Array.from(new Set(sourceCardIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  // Firestore getAll 單次上限 500 筆；使用 fieldMask 僅讀取文字與價格欄位，避免拉取大量 Base64 圖片拖慢速度
  const CHUNK_SIZE = 400;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const refs = chunk.map((id) => db.collection('allCards').doc(id));
    const snaps = await db.getAll(...refs, {
      fieldMask: ['name', 'title', 'sellPrice', 'price', 'value', 'category', 'sport', 'isSold', 'status'],
    });
    snaps.forEach((snap) => {
      map.set(
        snap.id,
        extractAllCardFields(snap.exists ? (snap.data() as Record<string, any>) : undefined)
      );
    });
  }

  return map;
}
