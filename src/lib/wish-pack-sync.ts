import type { Firestore } from 'firebase-admin/firestore';
import { getServerCache, setServerCache } from '@/lib/server-cache';
import {
  normalizeWishOtherSubCategory,
  normalizeWishSportCategory,
  type WishOtherSubCategory,
  type WishSportCategory,
} from '@/types/wish-pack';

export function mapAllCardSport(rawCategory: unknown, fallback: WishSportCategory = 'other'): WishSportCategory {
  return normalizeWishSportCategory(rawCategory, fallback);
}

export interface LiveAllCardFields {
  exists: boolean;
  title: string;
  value: number;
  imageUrl: string;
  backImageUrl: string;
  sport: WishSportCategory;
  subCategory?: WishOtherSubCategory;
  isSold: boolean;
}

export function extractAllCardFields(
  data: Record<string, any> | undefined,
  fallbackSport: WishSportCategory = 'other'
): LiveAllCardFields {
  if (!data) {
    return {
      exists: false,
      title: '',
      value: 0,
      imageUrl: '',
      backImageUrl: '',
      sport: fallbackSport,
      subCategory: fallbackSport === 'other' ? 'misc' : undefined,
      isSold: true,
    };
  }
  const rawVal = Number(data.sellPrice ?? data.price ?? data.value ?? 0);
  const isSold =
    Boolean(data.isSold) ||
    String(data.status || '').toLowerCase() === 'sold';
  const rawCat = data.category || data.sport;
  const sport = mapAllCardSport(rawCat, fallbackSport);
  const subFromCat = sport === 'other' ? normalizeWishOtherSubCategory(rawCat, 'misc') : undefined;
  const subCategory =
    sport === 'other'
      ? subFromCat && subFromCat !== 'misc'
        ? subFromCat
        : normalizeWishOtherSubCategory(`${data.inventoryCode || ''} ${data.name || ''} ${data.title || ''}`, 'misc')
      : undefined;

  return {
    exists: true,
    title: String(data.name || data.title || '未命名卡片').trim(),
    value: Number.isFinite(rawVal) ? Math.round(rawVal) : 0,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl.trim() : '',
    backImageUrl: typeof data.backImageUrl === 'string' ? data.backImageUrl.trim() : '',
    sport,
    subCategory,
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

/**
 * 查詢所有「目前上架中且尚未售罄／過期」之抽卡卡池（cardPools）所佔用的卡片 ID（含一般卡與未領最後賞）。
 * 凡已在活躍一番賞卡池中的卡片，嚴禁同時在許願池顯示、抽中、鎖定或兌換，徹底防堵一卡兩賣！
 */
export async function fetchActiveDrawPoolCardIds(db: Firestore): Promise<Set<string>> {
  const occupied = new Set<string>();
  const snap = await db
    .collection('cardPools')
    .where('isActive', '==', true)
    .select('status', 'remainingPacks', 'cards', 'lastPrizeCardId', 'lastPrizeClaimed', 'expiresAt')
    .get();

  const nowSec = Math.floor(Date.now() / 1000);
  for (const doc of snap.docs) {
    const d = (doc.data() || {}) as Record<string, any>;
    const st = String(d.status || '').toLowerCase();
    if (st === 'draft' || st === 'ended' || st === 'sold_out' || st === 'archived') continue;
    const expSec =
      typeof d.expiresAt?.seconds === 'number'
        ? d.expiresAt.seconds
        : typeof d.expiresAt?.toMillis === 'function'
        ? Math.floor(d.expiresAt.toMillis() / 1000)
        : null;
    if (expSec !== null && expSec <= nowSec) continue;

    const remaining =
      typeof d.remainingPacks === 'number' && Number.isFinite(d.remainingPacks)
        ? d.remainingPacks
        : Array.isArray(d.cards)
        ? d.cards.reduce((s: number, c: any) => s + Math.max(0, Number(c?.quantity || 0)), 0)
        : 0;
    if (remaining <= 0) continue;

    if (Array.isArray(d.cards)) {
      for (const entry of d.cards) {
        const cid = String(entry?.cardId || '').trim();
        // 只要卡片列在進行中卡池賞單內（無論是否剛被抽出），完售前一律排除於許願池外：
        // 1) 杜絕一卡兩賣；2) 防止透過許願池出現與否反推該卡是否已從進行中一番賞被抽走
        if (cid) {
          occupied.add(cid);
        }
      }
    }
    const lastId = String(d.lastPrizeCardId || '').trim();
    if (lastId && !d.lastPrizeClaimed) {
      occupied.add(lastId);
    }
  }
  return occupied;
}

const HIDDEN_SP_CACHE_KEY = 'active-pools:unrevealed-hidden-sp-ids';
const HIDDEN_SP_CACHE_TTL_MS = 20 * 1000;

/**
 * 查詢所有進行中卡池內「尚未解封之隱藏 SP 卡」cardId 集合（短期記憶體快取 20 秒）。
 * 供 /api/draw/pool-cards 與 /api/wish-pack/card-image 阻斷直接猜 ID 偷看隱藏卡。
 */
export async function fetchUnrevealedHiddenSpCardIds(db: Firestore): Promise<Set<string>> {
  const cached = getServerCache<string[]>(HIDDEN_SP_CACHE_KEY);
  if (cached) {
    return new Set(cached.value);
  }

  const hidden = new Set<string>();
  const snap = await db
    .collection('cardPools')
    .where('isActive', '==', true)
    .select('status', 'remainingPacks', 'spRevealed', 'cards', 'cardTiers')
    .get();

  for (const doc of snap.docs) {
    const d = (doc.data() || {}) as Record<string, any>;
    const rawStatus = String(d.status || '').toLowerCase();
    const isEndedStatus = rawStatus === 'ended' || rawStatus === 'sold_out' || rawStatus === 'archived';
    const remaining =
      typeof d.remainingPacks === 'number' && Number.isFinite(d.remainingPacks) ? d.remainingPacks : 0;
    const isSealedPool = !isEndedStatus && remaining > 0;
    const spRevealed = Boolean(d.spRevealed);
    const cardTiers = (d.cardTiers || {}) as Record<string, string>;
    const rawCards = Array.isArray(d.cards) ? d.cards : [];

    for (const entry of rawCards) {
      const cid = String(entry?.cardId || '').trim();
      if (!cid) continue;
      const tier = cardTiers[cid] || entry?.tierCode;
      const realQty = Math.max(0, Number(entry?.quantity ?? 0));
      if (tier === 'SP' && (!spRevealed || (isSealedPool && realQty > 0))) {
        hidden.add(cid);
      }
    }
  }

  setServerCache(HIDDEN_SP_CACHE_KEY, Array.from(hidden), HIDDEN_SP_CACHE_TTL_MS);
  return hidden;
}
