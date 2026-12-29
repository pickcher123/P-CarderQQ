'use client';

import { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { useUser } from '@/firebase';
import { useUserProfile } from '@/components/providers/user-profile-provider';
import { extractMemberCode, extractMemberNumber, formatMemberHash } from '@/lib/member-number';

interface WelcomeMeteor {
  id: string;
  top: string;
  left: string;
  angle: string;
  dist: string;
  label?: string;
}

/** 優先取「會員名稱」(username，絕不顯示 Google 本名)；若無則取永久統一會員編號 (PC-0001 / #0001) */
function resolvePlayerMeteorLabel(data?: Record<string, any> | null): string | undefined {
  if (!data) return undefined;
  const rawUsername = String(data.username || data.nickname || '').trim();
  if (rawUsername && !rawUsername.includes('@') && rawUsername.length <= 20) {
    return rawUsername;
  }
  const unifiedCode = extractMemberCode(data);
  if (unifiedCode && unifiedCode.length <= 16) {
    return unifiedCode;
  }
  const memberNum = extractMemberNumber(data);
  if (memberNum) {
    return formatMemberHash(memberNum);
  }
  const rawMemberNo = String(data.memberId || '').trim();
  if (rawMemberNo && rawMemberNo.length <= 16) {
    return rawMemberNo.startsWith('#') ? rawMemberNo : `#${rawMemberNo}`;
  }
  return undefined;
}

export function StarrySky() {
  const { user, isUserLoading } = useUser();
  const { userProfile } = useUserProfile();
  const userProfileRef = useRef(userProfile);
  userProfileRef.current = userProfile;
  const [welcomeMeteors, setWelcomeMeteors] = useState<WelcomeMeteor[]>([]);
  const [isMobileScreen, setIsMobileScreen] = useState(false);
  const presetCursorRef = useRef(0);
  const recentPlayersRef = useRef<Array<{ key: string; label: string; loggedInAtMs: number }>>([]);
  const knownKeysRef = useRef<Set<string>>(new Set());
  const priorityQueueRef = useRef<string[]>([]);
  const cycleIndexRef = useRef(0);
  const meteorCleanupTimersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = meteorCleanupTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const check = () => setIsMobileScreen(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check, { passive: true });
    return () => window.removeEventListener('resize', check);
  }, []);

  const spawnWelcomeMeteor = useCallback((label?: string) => {
    const presets = [
      { top: '6%', left: '96%', angle: '-24deg', dist: '-1150px' },
      { top: '16%', left: '104%', angle: '-18deg', dist: '-1200px' },
      { top: '8%', left: '78%', angle: '-30deg', dist: '-1050px' },
      { top: '24%', left: '102%', angle: '-21deg', dist: '-1180px' },
      { top: '12%', left: '88%', angle: '-27deg', dist: '-1100px' },
    ];
    const idx = presetCursorRef.current % presets.length;
    presetCursorRef.current += 1;
    const pick = presets[idx];
    const id = `wm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setWelcomeMeteors((prev) => [...prev.slice(-3), { id, ...pick, label }]);
    const cleanupTimer = window.setTimeout(() => {
      meteorCleanupTimersRef.current.delete(cleanupTimer);
      setWelcomeMeteors((prev) => prev.filter((m) => m.id !== id));
    }, 9200);
    meteorCleanupTimersRef.current.add(cleanupTimer);
  }, []);

  // 近 30 分鐘登入玩家輪流化為背景香檳金流星落下（45 秒伺服器共用快取）
  useEffect(() => {
    let cancelled = false;
    let spawnTimer: number | null = null;
    let pollTimer: number | null = null;

    const onCustomJoin = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, any>>)?.detail;
      const label =
        typeof detail?.label === 'string' && detail.label.trim()
          ? detail.label.trim()
          : resolvePlayerMeteorLabel(detail);
      spawnWelcomeMeteor(label);
    };
    window.addEventListener('pcarder:player-joined', onCustomJoin);

    const fetchRecentLogins = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/home/recent-logins', { cache: 'default' });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        const list = Array.isArray(json?.players) ? json.players : [];
        if (cancelled) return;

        const isFirstLoad = recentPlayersRef.current.length === 0 && knownKeysRef.current.size === 0;
        const newLabels: string[] = [];
        for (const item of list) {
          if (!item?.label) continue;
          const k = String(item.key || item.label);
          if (!knownKeysRef.current.has(k)) {
            knownKeysRef.current.add(k);
            if (!isFirstLoad) newLabels.push(String(item.label));
          }
        }
        recentPlayersRef.current = list;
        if (newLabels.length > 0) priorityQueueRef.current.push(...newLabels);
      } catch {
        // ignore
      }
    };

    const scheduleNextMeteor = (delayMs: number) => {
      if (cancelled) return;
      spawnTimer = window.setTimeout(() => {
        if (cancelled) return;
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          const priorityLabel = priorityQueueRef.current.shift();
          if (priorityLabel) {
            spawnWelcomeMeteor(priorityLabel);
          } else {
            const pool = recentPlayersRef.current;
            if (pool.length > 0) {
              const player = pool[cycleIndexRef.current % pool.length];
              cycleIndexRef.current += 1;
              if (player?.label) spawnWelcomeMeteor(player.label);
            }
          }
        }
        const baseInterval = isMobileScreen ? 6200 : 4800;
        const jitter = Math.floor(Math.random() * 1800);
        scheduleNextMeteor(baseInterval + jitter);
      }, delayMs);
    };

    void fetchRecentLogins().then(() => {
      if (!cancelled) scheduleNextMeteor(1800);
    });

    pollTimer = window.setInterval(() => { void fetchRecentLogins(); }, 60 * 1000);

    return () => {
      cancelled = true;
      window.removeEventListener('pcarder:player-joined', onCustomJoin);
      if (spawnTimer !== null) window.clearTimeout(spawnTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [spawnWelcomeMeteor, isMobileScreen]);

  // 自己登入後也觸發專屬歡迎流星
  useEffect(() => {
    if (isUserLoading) return;
    if (!user?.uid) {
      try { sessionStorage.removeItem('pcarder_welcome_meteor_uid'); } catch { /* ignore */ }
      return;
    }

    const storageKey = 'pcarder_welcome_meteor_uid';
    try {
      if (sessionStorage.getItem(storageKey) === user.uid) return;
      sessionStorage.setItem(storageKey, user.uid);
    } catch { /* ignore */ }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const label = resolvePlayerMeteorLabel(userProfileRef.current as Record<string, any> | null);
      if (!cancelled) spawnWelcomeMeteor(label);
    }, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isUserLoading, user?.uid, spawnWelcomeMeteor]);
  // 基礎星點與進階亮星點綴（手機端精簡為 22 顆星點大幅降低老手機 GPU 合成負載，桌機維持 65 顆）
  const stars = useMemo(() => {
    const starCount = isMobileScreen ? 22 : 65;
    return Array.from({ length: starCount }).map((_, i) => {
      const isBrightAccent = i % 9 === 0;
      const isMedium = i % 3 === 0;
      return {
        id: i,
        x: ((i * 17 + 13) % 97) + (i % 4) * 0.35,
        y: ((i * 23 + 19) % 95) + (i % 5) * 0.35,
        size: isBrightAccent ? 2.8 : isMedium ? 1.8 : 1.15,
        opacity: isBrightAccent ? 0.92 : 0.32 + (i % 5) * 0.13,
        delay: (i % 7) * 0.65,
        duration: 2.8 + (i % 4) * 1.1,
        color:
          i % 7 === 0
            ? 'rgba(253, 230, 138, 0.95)' // 香檳金亮星
            : i % 5 === 0
            ? 'rgba(125, 211, 252, 0.95)' // 冰藍亮星
            : 'rgba(255, 255, 255, 0.95)',
        isBrightAccent,
      };
    });
  }, [isMobileScreen]);

  // 特別亮眼的恆星（帶有四芒星芒光暈）
  const luminousStars = useMemo(() => {
    return [
      { id: 'ls-1', top: '14%', left: '16%', size: 18, color: '#FDE68A', glow: 'rgba(253, 230, 138, 0.55)', delay: '0s', duration: '4.2s' },
      { id: 'ls-2', top: '24%', left: '82%', size: 22, color: '#BAE6FD', glow: 'rgba(125, 211, 252, 0.55)', delay: '1.1s', duration: '5s' },
      { id: 'ls-3', top: '58%', left: '11%', size: 16, color: '#FFFFFF', glow: 'rgba(255, 255, 255, 0.5)', delay: '2.2s', duration: '4.6s' },
      { id: 'ls-4', top: '42%', left: '68%', size: 14, color: '#FDE68A', glow: 'rgba(251, 191, 36, 0.45)', delay: '0.7s', duration: '3.8s' },
      { id: 'ls-5', top: '76%', left: '84%', size: 20, color: '#FDE68A', glow: 'rgba(253, 230, 138, 0.5)', delay: '1.8s', duration: '4.8s' },
      { id: 'ls-6', top: '82%', left: '28%', size: 15, color: '#BAE6FD', glow: 'rgba(56, 189, 248, 0.45)', delay: '2.9s', duration: '5.4s' },
    ];
  }, []);

  // 遠方星系點綴（柔和漩渦／橢圓星系剪影，低透明度不搶前景視覺）
  const galaxies = useMemo(() => {
    return [
      {
        id: 'gal-1',
        top: '12%',
        left: '62%',
        width: 170,
        height: 76,
        rotate: '-18deg',
        coreColor: 'rgba(253, 230, 138, 0.42)',
        armColor: 'rgba(125, 211, 252, 0.16)',
        outerColor: 'rgba(99, 102, 241, 0.08)',
      },
      {
        id: 'gal-2',
        top: '66%',
        left: '14%',
        width: 145,
        height: 62,
        rotate: '24deg',
        coreColor: 'rgba(253, 230, 138, 0.36)',
        armColor: 'rgba(251, 191, 36, 0.14)',
        outerColor: 'rgba(56, 189, 248, 0.07)',
      },
      {
        id: 'gal-3',
        top: '36%',
        left: '34%',
        width: 110,
        height: 46,
        rotate: '-32deg',
        coreColor: 'rgba(186, 230, 253, 0.32)',
        armColor: 'rgba(165, 180, 252, 0.12)',
        outerColor: 'rgba(253, 230, 138, 0.05)',
      },
    ];
  }, []);

  // 外圍隨機劃入的輕盈流星（進畫面時先隱藏，延遲後從四週外圍隨機飛入）
  const shootingStars = useMemo(() => {
    return [
      { id: 1, top: '-5%', left: '92%', delay: '2.6s', duration: '9.5s', angle: '-36deg', length: 125, dist: '-620px', tone: 'gold' },
      { id: 2, top: '14%', left: '-6%', delay: '5.4s', duration: '11s', angle: '-152deg', length: 115, dist: '-600px', tone: 'white' },
      { id: 3, top: '32%', left: '105%', delay: '8.1s', duration: '10s', angle: '-22deg', length: 110, dist: '-640px', tone: 'gold' },
      { id: 4, top: '-6%', left: '34%', delay: '11.2s', duration: '12s', angle: '-135deg', length: 105, dist: '-580px', tone: 'gold' },
      { id: 5, top: '62%', left: '104%', delay: '6.8s', duration: '11.5s', angle: '-48deg', length: 120, dist: '-560px', tone: 'white' },
      { id: 6, top: '76%', left: '-5%', delay: '13.5s', duration: '12.5s', angle: '148deg', length: 100, dist: '-560px', tone: 'gold' },
    ];
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0" style={{ transform: 'translateZ(0)' }}>
      {/* 深空星雲層（純徑向漸層，避免大面積 blur 造成的 GPU 負擔） */}
      <div
        className="absolute top-0 left-1/4 w-[560px] h-[440px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(30,27,75,0.34) 0%, rgba(30,27,75,0) 70%)' }}
      />
      <div
        className="absolute top-1/3 right-1/4 w-[500px] h-[500px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(8,47,73,0.28) 0%, rgba(8,47,73,0) 70%)' }}
      />
      <div
        className="absolute bottom-0 left-1/3 w-[520px] h-[400px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(69,26,3,0.18) 0%, rgba(69,26,3,0) 70%)' }}
      />

      {/* 遠方星系點綴 */}
      {galaxies.map((gal) => (
        <div
          key={gal.id}
          className="absolute pointer-events-none"
          style={{
            top: gal.top,
            left: gal.left,
            width: `${gal.width}px`,
            height: `${gal.height}px`,
            transform: `rotate(${gal.rotate})`,
          }}
        >
          {/* 外圍星系盤面光暈 */}
          <div
            className="absolute inset-0 rounded-full blur-[10px]"
            style={{
              background: `radial-gradient(ellipse at center, ${gal.armColor} 0%, ${gal.outerColor} 55%, transparent 78%)`,
            }}
          />
          {/* 漩渦旋臂紋理 */}
          <div
            className="absolute inset-[18%] rounded-full blur-[3px] opacity-80"
            style={{
              background: `conic-gradient(from 30deg at 50% 50%, transparent 0deg, ${gal.armColor} 55deg, transparent 130deg, ${gal.armColor} 220deg, transparent 310deg)`,
            }}
          />
          {/* 明亮星系核心 */}
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-2 rounded-full blur-[2px]"
            style={{
              backgroundColor: gal.coreColor,
              boxShadow: `0 0 14px ${gal.coreColor}`,
            }}
          />
        </div>
      ))}

      {/* 閃爍星海 */}
      {stars.map((star) => (
        <div
          key={star.id}
          className="absolute rounded-full animate-pulse motion-reduce:animate-none"
          style={{
            left: `${star.x}%`,
            top: `${star.y}%`,
            width: `${star.size}px`,
            height: `${star.size}px`,
            backgroundColor: star.color,
            boxShadow: star.isBrightAccent
              ? `0 0 10px ${star.color}, 0 0 3px #ffffff`
              : star.size > 1.5
              ? `0 0 4px ${star.color}`
              : 'none',
            opacity: star.opacity,
            animationDuration: `${star.duration}s`,
            animationDelay: `${star.delay}s`,
          }}
        />
      ))}

      {/* 特別亮眼的恆星（四芒星芒 + 柔和光暈） */}
      {luminousStars.map((star) => (
        <div
          key={star.id}
          className="absolute -translate-x-1/2 -translate-y-1/2 animate-pulse motion-reduce:animate-none pointer-events-none"
          style={{
            top: star.top,
            left: star.left,
            width: `${star.size}px`,
            height: `${star.size}px`,
            animationDuration: star.duration,
            animationDelay: star.delay,
          }}
        >
          {/* 外圈柔光暈 */}
          <div
            className="absolute inset-0 rounded-full blur-[4px] opacity-65"
            style={{ backgroundColor: star.glow }}
          />
          {/* 垂直星芒 */}
          <div
            className="absolute left-1/2 top-0 bottom-0 w-[1.5px] -translate-x-1/2 rounded-full"
            style={{
              background: `linear-gradient(to bottom, transparent, ${star.color}, transparent)`,
            }}
          />
          {/* 水平星芒 */}
          <div
            className="absolute top-1/2 left-0 right-0 h-[1.5px] -translate-y-1/2 rounded-full"
            style={{
              background: `linear-gradient(to right, transparent, ${star.color}, transparent)`,
            }}
          />
          {/* 恆星核心亮點 */}
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[3.5px] h-[3.5px] rounded-full bg-white"
            style={{
              boxShadow: `0 0 8px 1px ${star.color}`,
            }}
          />
        </div>
      ))}

      {/* 外圍隨機劃入的流星（opacity: 0 + animationFillMode: both 確保進畫面時不出現） */}
      {shootingStars.map((meteor) => (
        <div
          key={meteor.id}
          className="absolute h-[1.5px] rounded-full motion-reduce:hidden animate-[meteor_linear_infinite]"
          style={{
            top: meteor.top,
            left: meteor.left,
            width: `${meteor.length}px`,
            opacity: 0,
            background:
              meteor.tone === 'gold'
                ? 'linear-gradient(90deg, rgba(254,243,199,0.95) 0%, rgba(253,230,138,0.65) 28%, rgba(253,230,138,0) 100%)'
                : 'linear-gradient(90deg, rgba(255,255,255,0.92) 0%, rgba(186,230,253,0.55) 28%, rgba(186,230,253,0) 100%)',
            boxShadow:
              meteor.tone === 'gold'
                ? '0 0 8px rgba(253,230,138,0.35)'
                : '0 0 8px rgba(186,230,253,0.3)',
            animationDelay: meteor.delay,
            animationDuration: meteor.duration,
            animationFillMode: 'both',
            willChange: 'transform, opacity',
            ['--meteor-angle' as any]: meteor.angle,
            ['--meteor-dist' as any]: meteor.dist,
          }}
        />
      ))}

      {/* 新玩家加入專屬：細緻香檳金彗星（微芒四芒星頭 + 漸細流光尾跡 + 無框星光字） */}
      {welcomeMeteors.map((wm) => (
        <div
          key={wm.id}
          className="absolute motion-reduce:hidden animate-[welcome-meteor_8.5s_linear_1_forwards]"
          style={{
            top: wm.top,
            left: wm.left,
            width: '260px',
            height: '2px',
            willChange: 'transform, opacity',
            ['--meteor-angle' as any]: wm.angle,
            ['--meteor-dist' as any]: wm.dist,
          }}
        >
          {/* 外層柔光尾暈 */}
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[6px] rounded-full blur-[3px] opacity-45"
            style={{
              background:
                'linear-gradient(90deg, rgba(254,243,199,0.9) 0%, rgba(253,230,138,0.45) 30%, rgba(251,191,36,0) 100%)',
            }}
          />
          {/* 核心極細彗尾 */}
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1.5px] rounded-full"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,1) 0%, rgba(254,243,199,0.9) 14%, rgba(253,230,138,0.45) 45%, rgba(253,230,138,0) 100%)',
            }}
          />
          {/* 精緻四芒星頭 */}
          <div className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none">
            <span
              className="absolute left-1/2 top-0 bottom-0 w-[1px] -translate-x-1/2"
              style={{ background: 'linear-gradient(to bottom, transparent, #FFFBEB, transparent)' }}
            />
            <span
              className="absolute top-1/2 left-0 right-0 h-[1px] -translate-y-1/2"
              style={{ background: 'linear-gradient(to right, transparent, #FFFBEB, transparent)' }}
            />
            <span
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[3.5px] h-[3.5px] rounded-full bg-white"
              style={{ boxShadow: '0 0 8px 2px rgba(253,230,138,0.9)' }}
            />
          </div>
          {/* 無框星光暱稱／編號（輕盈漂浮在星頭旁，反向旋轉維持水平） */}
          {wm.label && (
            <span
              className="absolute left-3 -top-3 whitespace-nowrap text-[11px] font-semibold tracking-[0.12em] text-[#FEF3C7]/95 select-none"
              style={{
                transform: `rotate(calc(${wm.angle} * -1))`,
                transformOrigin: 'left center',
                textShadow: '0 0 10px rgba(253,230,138,0.75), 0 1px 4px rgba(0,0,0,0.95)',
              }}
            >
              {wm.label}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
