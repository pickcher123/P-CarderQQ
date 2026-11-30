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

/**
 * 伺服器端公開榮耀排行榜 API
 * 僅回傳安全公開欄位（不暴露 Email / 電話 / 地址），提供「消費實力榜」與「成就榮譽榜」雙榜 Top 20
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const uid = (searchParams.get('uid') || '').trim();
    const forceRefresh = searchParams.get('refresh') === '1';

    if (!forceRefresh && cachedData && Date.now() - cachedData.ts < CACHE_TTL_MS) {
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

    const snap = await db.collection('users').limit(300).get();
    const allEntries: PublicLeaderboardEntry[] = snap.docs
      .map((doc) => {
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
      })
      .filter((u) => Boolean(u.username));

    const spendingAll = [...allEntries].sort((a, b) => {
      if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
      return b.achievementPoints - a.achievementPoints;
    });

    const achievementAll = [...allEntries].sort((a, b) => {
      if (b.achievementPoints !== a.achievementPoints) return b.achievementPoints - a.achievementPoints;
      if (b.claimedAchievementsCount !== a.claimedAchievementsCount) {
        return b.claimedAchievementsCount - a.claimedAchievementsCount;
      }
      return b.totalSpent - a.totalSpent;
    });

    const spendingRanking = spendingAll.slice(0, 20);
    const achievementRanking = achievementAll.slice(0, 20);

    if (allEntries.length > 0) {
      cachedData = {
        ts: Date.now(),
        spendingRanking,
        achievementRanking,
        totalPlayers: allEntries.length,
      };
    }

    const mySpendingRank = uid ? spendingAll.findIndex((u) => u.id === uid) + 1 : 0;
    const myAchievementRank = uid ? achievementAll.findIndex((u) => u.id === uid) + 1 : 0;

    return NextResponse.json({
      success: true,
      source: 'admin',
      users: spendingRanking,
      spendingRanking,
      achievementRanking,
      totalPlayers: allEntries.length,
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
