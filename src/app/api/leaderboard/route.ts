import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export interface PublicLeaderboardEntry {
  id: string;
  username: string;
  userLevel: string;
  totalSpent: number;
  achievementPoints: number;
  claimedAchievementsCount: number;
  photoURL?: string;
}

interface LeaderboardCache {
  ts: number;
  spendingRanking: PublicLeaderboardEntry[];
  achievementRanking: PublicLeaderboardEntry[];
  totalPlayers: number;
}

let cachedData: LeaderboardCache | null = null;
const CACHE_TTL_MS = 60 * 1000;
const FORCE_REFRESH_COOLDOWN_MS = 5 * 1000;

/**
 * 伺服器端公開榮耀排行榜 API
 * 僅回傳安全公開欄位（不暴露 Email / 電話 / 地址），提供「消費實力榜」與「成就榮譽榜」雙榜 Top 20
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const uid = (searchParams.get('uid') || '').trim();
    const forceRefresh = searchParams.get('refresh') === '1';

    const cacheAge = cachedData ? Date.now() - cachedData.ts : Infinity;
    const canServeCache = cachedData && (
      forceRefresh ? cacheAge < FORCE_REFRESH_COOLDOWN_MS : cacheAge < CACHE_TTL_MS
    );

    if (canServeCache && cachedData) {
      const mySpendingRank = uid ? cachedData.spendingRanking.findIndex((u) => u.id === uid) + 1 : 0;
      const myAchievementRank = uid ? cachedData.achievementRanking.findIndex((u) => u.id === uid) + 1 : 0;
      return NextResponse.json({
        success: true,
        source: 'admin',
        cached: true,
        users: cachedData.spendingRanking,
        spendingRanking: cachedData.spendingRanking,
        achievementRanking: cachedData.achievementRanking,
        totalPlayers: cachedData.totalPlayers,
        myRanks: {
          spending: mySpendingRank || null,
          achievement: myAchievementRank || null,
        },
      });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({
        success: true,
        source: 'unavailable',
        users: [],
        spendingRanking: [],
        achievementRanking: [],
        totalPlayers: 0,
        myRanks: { spending: null, achievement: null },
      });
    }

    const mapDoc = (doc: FirebaseFirestore.QueryDocumentSnapshot): PublicLeaderboardEntry => {
      const d = doc.data() || {};
      const claimedArr = Array.isArray(d.claimedAchievements) ? d.claimedAchievements : [];
      return {
        id: doc.id,
        username: String(d.username || d.displayName || '匿名收藏家').trim() || '匿名收藏家',
        userLevel: String(d.userLevel || '新手收藏家'),
        totalSpent: Math.max(0, Number(d.totalSpent) || 0),
        achievementPoints: Math.max(0, Number(d.achievementPoints) || 0),
        claimedAchievementsCount: claimedArr.length,
        photoURL: typeof d.photoURL === 'string' ? d.photoURL : undefined,
      };
    };

    // 使用索引排序取 Top 25，避免超過 300 位會員後被無序 limit(300) 截斷
    const [spendingSnap, achievementSnap, countSnap] = await Promise.all([
      db.collection('users').orderBy('totalSpent', 'desc').limit(25).get(),
      db.collection('users').orderBy('achievementPoints', 'desc').limit(25).get(),
      db.collection('users').count().get().catch(() => null),
    ]);

    const spendingRanking = spendingSnap.docs
      .map(mapDoc)
      .filter((u) => Boolean(u.username))
      .sort((a, b) => {
        if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
        return b.achievementPoints - a.achievementPoints;
      })
      .slice(0, 20);

    const achievementRanking = achievementSnap.docs
      .map(mapDoc)
      .filter((u) => Boolean(u.username))
      .sort((a, b) => {
        if (b.achievementPoints !== a.achievementPoints) return b.achievementPoints - a.achievementPoints;
        if (b.claimedAchievementsCount !== a.claimedAchievementsCount) {
          return b.claimedAchievementsCount - a.claimedAchievementsCount;
        }
        return b.totalSpent - a.totalSpent;
      })
      .slice(0, 20);

    const totalPlayers = countSnap ? countSnap.data().count : Math.max(spendingRanking.length, achievementRanking.length);

    if (spendingRanking.length > 0 || achievementRanking.length > 0) {
      cachedData = {
        ts: Date.now(),
        spendingRanking,
        achievementRanking,
        totalPlayers,
      };
    }

    const mySpendingRank = uid ? spendingRanking.findIndex((u) => u.id === uid) + 1 : 0;
    const myAchievementRank = uid ? achievementRanking.findIndex((u) => u.id === uid) + 1 : 0;

    return NextResponse.json({
      success: true,
      source: 'admin',
      users: spendingRanking,
      spendingRanking,
      achievementRanking,
      totalPlayers,
      myRanks: {
        spending: mySpendingRank || null,
        achievement: myAchievementRank || null,
      },
    });
  } catch (err) {
    console.error('[leaderboard] error:', err);
    return NextResponse.json(
      {
        success: false,
        source: 'error',
        users: [],
        spendingRanking: [],
        achievementRanking: [],
        totalPlayers: 0,
        myRanks: { spending: null, achievement: null },
      },
      { status: 500 }
    );
  }
}
