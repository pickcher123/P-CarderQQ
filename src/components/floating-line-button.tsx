'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import { X, MessageCircleCode, Radio, Users, Bell, Headphones, Gift, Sparkles } from 'lucide-react';
import type { SystemConfig } from '@/types/system';
import { useUser, useFirestore } from '@/firebase';
import { useUserProfile } from '@/components/providers/user-profile-provider';
import { useToast } from '@/hooks/use-toast';
import { claimCommunityFreeDraw } from '@/lib/promo-draw-service';
import { useSiteAnnouncements } from '@/components/site-announcements';

const AiSupportWidget = dynamic(
  () => import('@/components/ai-support-widget').then((m) => m.AiSupportWidget),
  { ssr: false }
);

/**
 * 精簡收合式右下浮動快捷鈕（暗黑曜石 × 香檳金）
 * 將「AI 一線客服 / 站內公告 / LIVE 直播 / LINE 客服 / 官方社群」統一收進單一按鈕，避免多個浮動圓球遮擋畫面。
 */
export function FloatingLineButton({ systemConfig }: { systemConfig: SystemConfig | null }) {
  const pathname = usePathname();
  const isWishPackPage = Boolean(pathname?.startsWith('/wish-pack'));
  const [isExpanded, setIsExpanded] = useState(false);
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);

  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { unreadCount, openCenterModal } = useSiteAnnouncements();
  const { userProfile } = useUserProfile();

  const isCommunityClaimed = Boolean(
    userProfile?.claimedCommunityTicket ||
      userProfile?.claimedPromoCodes?.includes('COMMUNITY_JOIN')
  );

  const hasLive = Boolean(systemConfig?.isLiveEnabled && systemConfig.liveYoutubeUrl);
  const supportLineUrl = systemConfig?.supportLineUrl?.trim() || 'https://line.me/R/ti/p/@288qqsyq';
  const communityLineUrl = systemConfig?.communityUrl?.trim() || 'https://line.me/ti/g2/';

  const handleCommunityClick = async () => {
    setIsExpanded(false);
    if (!user || !firestore) {
      toast({
        title: '歡迎加入官方社群！',
        description: '登入會員後點擊即可自動領取「免費抽卡券 1 張」！',
      });
      return;
    }

    if (isCommunityClaimed) {
      toast({
        title: '歡迎前往官方社群！',
        description: '您已領取過社群專屬免費抽卡券，每位會員限領 1 次，歡迎在社群與卡友交流！',
      });
      return;
    }

    if (isClaiming) return;
    setIsClaiming(true);

    try {
      const res = await claimCommunityFreeDraw(firestore, user.uid, '官方社群');
      if (res.success && !res.alreadyClaimed) {
        import('canvas-confetti')
          .then(({ default: confetti }) => {
            confetti({
              particleCount: 60,
              spread: 70,
              origin: { y: 0.7 },
            });
          })
          .catch(() => {});
        toast({
          title: '🎉 加入社群成功領取！',
          description: '感謝加入社群！已為您發送免費抽卡券 1 張，快去抽卡吧！',
        });
      } else if (res.alreadyClaimed) {
        toast({
          title: '歡迎前往官方社群！',
          description: '您已領取過社群專屬免費抽卡券，歡迎在社群與卡友交流！',
        });
      }
    } catch (err: any) {
      console.error('Error claiming community reward:', err);
    } finally {
      setIsClaiming(false);
    }
  };

  return (
    <>
      {isAiChatOpen && (
        <AiSupportWidget
          open={isAiChatOpen}
          onClose={() => setIsAiChatOpen(false)}
          supportLineUrl={supportLineUrl}
        />
      )}
      <div
        className={cn(
          'fixed z-40 flex flex-col items-end gap-2 pointer-events-auto select-none',
          isWishPackPage
            ? 'right-[calc(0.75rem+env(safe-area-inset-right))] sm:right-4 lg:right-3 bottom-[calc(9.75rem+env(safe-area-inset-bottom))] lg:bottom-3'
            : 'right-[calc(0.75rem+env(safe-area-inset-right))] sm:right-5 md:right-7 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-7'
        )}
      >
        {/* 展開後的快捷選單 */}
        {isExpanded && (
          <div className="flex flex-col items-stretch gap-1.5 p-2 rounded-2xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/35 shadow-[0_18px_48px_rgba(0,0,0,0.85)] animate-in fade-in-0 slide-in-from-bottom-2 duration-150 min-w-[172px]">
            {/* AI 一線客服快捷機器人（24H 規則・出貨日・買回・即時查單） */}
            <button
              type="button"
              onClick={() => {
                setIsExpanded(false);
                setIsAiChatOpen(true);
              }}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black transition-opacity hover:opacity-95 cursor-pointer whitespace-nowrap shadow-[0_6px_18px_rgba(251,191,36,0.22)]"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="flex flex-col items-start leading-tight">
                  <span>AI 客服助理</span>
                  <span className="text-[9.5px] font-bold text-[#120d02]/75">24H 規則・出貨・查單</span>
                </span>
              </span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#120d02]/15 text-[9px] font-black leading-none shrink-0">
                秒答
              </span>
            </button>

            {hasLive && (
            <Link
              href={systemConfig!.liveYoutubeUrl!}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setIsExpanded(false)}
              className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/35 text-xs font-bold text-rose-200 transition-colors whitespace-nowrap"
            >
              <span className="flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-rose-400" />
                <span>LIVE 直播</span>
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
            </Link>
          )}

          {/* 官方客服 */}
          <Link
            href={supportLineUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setIsExpanded(false)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] hover:border-emerald-400/40 text-xs font-bold text-slate-100 transition-colors whitespace-nowrap"
          >
            <MessageCircleCode className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="flex flex-col leading-tight">
              <span>官方客服</span>
              <span className="text-[9.5px] font-medium text-slate-400 tabular-nums">每日 11:00–18:00 回覆</span>
            </span>
          </Link>

          {/* LINE 社群（未領券時以香檳金提示「加入領免費抽卡券」） */}
          <Link
            href={communityLineUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleCommunityClick}
            className={cn(
              'w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap',
              !isCommunityClaimed
                ? 'bg-gradient-to-r from-amber-400/[0.12] via-amber-400/[0.06] to-white/[0.03] hover:from-amber-400/[0.18] hover:to-amber-400/[0.08] border-amber-300/45 text-white'
                : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.08] hover:border-amber-300/40 text-slate-100'
            )}
          >
            <span className="flex items-center gap-2.5">
              <Users className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
              <span className="flex flex-col leading-tight">
                <span>LINE 社群</span>
                <span
                  className={cn(
                    'text-[9.5px] font-medium',
                    !isCommunityClaimed ? 'text-amber-200/90' : 'text-slate-400'
                  )}
                >
                  {!isCommunityClaimed ? '加入送 1 張抽卡券' : '卡友交流・已領券'}
                </span>
              </span>
            </span>
            {!isCommunityClaimed && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[9.5px] font-black leading-none shrink-0 shadow-[0_2px_8px_rgba(251,191,36,0.3)]">
                <Gift className="w-2.5 h-2.5 stroke-[2.5]" />
                <span>領券</span>
              </span>
            )}
          </Link>

          {/* 站內公告 */}
          <button
            type="button"
            onClick={() => {
              setIsExpanded(false);
              openCenterModal();
            }}
            className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] hover:border-amber-300/40 text-xs font-bold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="flex items-center gap-2.5">
              <Bell className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
              <span>站內信</span>
            </span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[10px] font-black tabular-nums leading-none">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      )}

        {/* 單一收合主按鈕 */}
        <button
          type="button"
          onClick={() => {
            if (isAiChatOpen) {
              setIsAiChatOpen(false);
              return;
            }
            setIsExpanded((prev) => !prev);
          }}
          aria-label={isExpanded || isAiChatOpen ? '關閉快捷服務選單' : '開啟快捷服務選單'}
          title="AI 客服・公告・社群"
          className={cn(
            'relative flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full transition-[transform,border-color,box-shadow,background-color] duration-200 ease-out-expo cursor-pointer active:scale-[0.94]',
            'bg-[#0a0f1c]/95 backdrop-blur-2xl border shadow-[inset_0_1px_0_rgba(255,251,235,0.22),0_12px_32px_rgba(0,0,0,0.78)]',
            isExpanded || isAiChatOpen
              ? 'border-amber-300/75 text-[#FDE68A] shadow-[inset_0_1px_0_rgba(255,251,235,0.28),0_0_20px_rgba(253,230,138,0.18),0_12px_32px_rgba(0,0,0,0.82)]'
              : 'border-amber-300/40 [@media(hover:hover)]:hover:border-amber-300/75 [@media(hover:hover)]:hover:bg-[#11182c]/95 text-[#FDE68A]'
          )}
        >
          {isExpanded || isAiChatOpen ? (
            <X className="w-4.5 h-4.5" />
          ) : (
            <Headphones className="w-4.5 h-4.5" />
          )}

          {/* 未讀公告或直播狀態小圓點 */}
          {!isExpanded && !isAiChatOpen && (unreadCount > 0 || hasLive) && (
            <span
              className={cn(
                'absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center tabular-nums ring-2 ring-[#0a0f1c]',
                hasLive
                  ? 'bg-rose-500 text-white'
                  : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
              )}
            >
              {unreadCount > 0 ? (unreadCount > 9 ? '9+' : unreadCount) : 'LIVE'}
            </span>
          )}
        </button>
      </div>
    </>
  );
}
