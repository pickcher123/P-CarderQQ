'use client';

import { useState,useEffect,useMemo } from 'react';
import Link from 'next/link';
import {
  Gift,CheckCircle2,
  KeyRound,Ticket,Users,
  ExternalLink,
  Loader2,
  CalendarCheck,
  Coins,
  ChevronRight,Crown
} from 'lucide-react';
import { DailyBingoPanel } from './DailyBingoPanel';
import { VipDailyChestCard } from '@/components/vip-daily-chest-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useUser,useFirestore } from '@/firebase';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { useUserProfile } from '@/components/providers/user-profile-provider';
import { claimCommunityFreeDraw,claimWelcomeFreeDraw,redeemPromoDrawCode,syncLocalPromoClaimsToFirestore } from '@/lib/promo-draw-service';

const fireConfetti = (opts: Record<string, any>) => {
    import('canvas-confetti')
        .then(({ default: confetti }) => confetti(opts))
        .catch(() => {});
};

// 預設可兌換的活動代碼庫
export interface PromoCodeConfig {
    code: string;
    label: string;
    targetEvent: 'wheel' | 'kuji' | 'price-guess' | 'punch-grid' | 'all';
    freePlays: number;
    description: string;
    source: 'LINE' | 'DISCORD' | 'IG' | 'STAFF' | 'VIP';
    expiresAt: string;
}

// 所有兌換碼統一由後台 `/admin/coupons`（Firestore `coupons` 集合）管理，不再於前台硬編碼固定代碼。
export const OFFICIAL_PROMO_CODES: PromoCodeConfig[] = [];

export interface ClaimHistoryItem {
    id: string;
    code: string;
    label: string;
    targetEvent: string;
    freePlays: number;
    rewardSummary?: string;
    claimedAt: string;
    status: 'ACTIVE' | 'USED';
}

interface PromoRedeemModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onApplyReward?: (targetEvent: string, freePlays: number) => void;
    initialTab?: 'wheel' | 'vip' | 'redeem' | 'referral' | 'history';
}

export function PromoRedeemModal({ open, onOpenChange, onApplyReward, initialTab }: PromoRedeemModalProps) {
    const { toast } = useToast();
    const { user } = useUser();
    const firestore = useFirestore();

    const { systemConfig } = useSystemConfig();
    const showPromoCodeHints = Boolean(systemConfig?.showPromoCodeHints || systemConfig?.featureFlags?.showPromoHints);

    const { userProfile } = useUserProfile();

    const [inputCode, setInputCode] = useState('');
    const [isRedeemingCode, setIsRedeemingCode] = useState(false);
    const [isClaimingWelcome, setIsClaimingWelcome] = useState(false);
    const [publicCodeHints, setPublicCodeHints] = useState<Array<{
        code: string;
        label: string;
        rewardType: 'bonus' | 'diamonds' | 'ticket';
        amount: number;
    }>>([]);

    useEffect(() => {
        if (!open || !showPromoCodeHints) {
            setPublicCodeHints([]);
            return;
        }
        let cancelled = false;
        fetch('/api/promo/redeem', { cache: 'no-store' })
            .then((r) => r.json())
            .then((data) => {
                if (!cancelled && data?.success && Array.isArray(data.hints)) {
                    setPublicCodeHints(data.hints);
                }
            })
            .catch(() => {
                if (!cancelled) setPublicCodeHints([]);
            });
        return () => {
            cancelled = true;
        };
    }, [open, showPromoCodeHints]);
    const resolveSafeTab = (tab?: string): 'wheel' | 'vip' | 'redeem' | 'history' => {
        if (tab === 'redeem' || tab === 'history' || tab === 'vip') return tab;
        return 'wheel';
    };
    const [selectedTab, setSelectedTab] = useState<'wheel' | 'vip' | 'redeem' | 'referral' | 'history'>(
        resolveSafeTab(initialTab)
    );
    const [dailySection, setDailySection] = useState<'bingo' | 'vip-chest'>(
        initialTab === 'vip' ? 'vip-chest' : 'bingo'
    );

    useEffect(() => {
        if (open) {
            if (initialTab) {
                setSelectedTab(resolveSafeTab(initialTab));
                setDailySection(initialTab === 'vip' ? 'vip-chest' : 'bingo');
            } else {
                setSelectedTab('wheel');
                setDailySection('bingo');
            }
        }
    }, [open, initialTab]);
    const [claimedHistory, setClaimedHistory] = useState<ClaimHistoryItem[]>([]);
    const [isSuccessDialogOpen, setIsSuccessDialogOpen] = useState(false);
    const [lastClaimedReward, setLastClaimedReward] = useState<ClaimHistoryItem | null>(null);
    const [isClaimingCommunity, setIsClaimingCommunity] = useState(false);

    // 載入本地兌換歷史並在開啟時自動同步至 Firestore
    useEffect(() => {
        try {
            const saved = localStorage.getItem('card_exhibition_promo_claims');
            if (saved) {
                setClaimedHistory(JSON.parse(saved));
            }
        } catch (e) {
            console.error('Failed to load claim history', e);
        }

        if (open && user && firestore) {
            syncLocalPromoClaimsToFirestore(firestore, user.uid).catch(e => {
                console.warn('Sync promo claims error:', e);
            });
        }
    }, [open, user, firestore]);

    // 儲存兌換紀錄
    const saveClaimHistory = (newHistory: ClaimHistoryItem[]) => {
        setClaimedHistory(newHistory);
        try {
            localStorage.setItem('card_exhibition_promo_claims', JSON.stringify(newHistory));
            localStorage.setItem('promo_claim_history', JSON.stringify(newHistory));
        } catch (e) {
            console.error('Failed to save claim history', e);
        }
    };

    // 執行兌換碼兌換
    const handleRedeem = async (codeToRedeem?: string) => {
        const targetCode = (codeToRedeem || inputCode).trim().toUpperCase();

        if (!user) {
            toast({
                title: '請先登入會員',
                description: '登入會員後即可輸入兌換碼兌換專屬抽卡券！',
                variant: 'destructive'
            });
            return;
        }

        if (!targetCode) {
            toast({
                title: '請輸入兌換碼',
                description: '請輸入活動或社群取得之專屬代碼。',
                variant: 'destructive'
            });
            return;
        }

        // 檢查是否已兌換過 (同時檢查 Firestore 會員紀錄與本機紀錄)
        const isAlreadyClaimed = 
            userProfile?.claimedPromoCodes?.includes(targetCode) || 
            claimedHistory.some(item => item.code.toUpperCase() === targetCode);

        if (isAlreadyClaimed) {
            toast({
                title: '此代碼已領取過',
                description: '每個代碼限兌換乙次，您已成功領取該福利。',
                variant: 'destructive'
            });
            return;
        }

        if (isRedeemingCode) return;
        setIsRedeemingCode(true);

        try {
            if (!firestore) return;
            const res = await redeemPromoDrawCode(firestore, user.uid, targetCode);

            const rewardSummary = res.diamondsAdded
                ? `+${Number(res.diamondsAdded).toLocaleString()} 鑽石`
                : res.bonusPointsAdded
                ? `+${Number(res.bonusPointsAdded).toLocaleString()} P+ 紅利`
                : `+${Number(res.ticketsAdded || 1)} 次 免費抽卡券`;

            const newClaimItem: ClaimHistoryItem = {
                id: 'claim-' + Date.now(),
                code: targetCode,
                label: res.label || `優惠碼【${targetCode}】`,
                targetEvent: 'all',
                freePlays: Number(res.ticketsAdded || 0),
                rewardSummary,
                claimedAt: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
                status: 'ACTIVE'
            };

            const updatedHistory = [newClaimItem, ...claimedHistory.filter(i => i.code !== targetCode)];
            saveClaimHistory(updatedHistory);
            setLastClaimedReward(newClaimItem);
            setInputCode('');
            setIsSuccessDialogOpen(true);

            fireConfetti({
                particleCount: 50,
                spread: 60,
                origin: { y: 0.7 }
            });

            if (onApplyReward && res.ticketsAdded) {
                onApplyReward('all', res.ticketsAdded);
            }

            toast({
                title: '🎉 兌換成功！',
                description: res.message
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: '兌換失敗',
                description: err?.message || '此兌換碼無效或已過期，請確認代碼是否輸入正確。'
            });
        } finally {
            setIsRedeemingCode(false);
        }
    };

    const handleOneClickLoginClaim = async () => {
        if (!user) {
            toast({
                title: '請先登入會員',
                description: '登入會員並完成基本資料後，即可領取新手首抽禮！',
                variant: 'destructive',
            });
            return;
        }
        if (!firestore || isClaimingWelcome) return;
        setIsClaimingWelcome(true);
        try {
            const res = await claimWelcomeFreeDraw(firestore, user.uid);
            const newClaimItem: ClaimHistoryItem = {
                id: 'claim-welcome-' + Date.now(),
                code: 'WELCOME_PACK',
                label: '新手首抽禮・免費首抽',
                targetEvent: 'all',
                freePlays: Number(res.ticketsAdded || 1),
                rewardSummary: `+${Number(res.ticketsAdded || 1)} 次 免費抽卡券`,
                claimedAt: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
                status: 'ACTIVE',
            };
            const updatedHistory = [newClaimItem, ...claimedHistory.filter((i) => i.code !== 'WELCOME_PACK')];
            saveClaimHistory(updatedHistory);
            setLastClaimedReward(newClaimItem);
            setIsSuccessDialogOpen(true);
            fireConfetti({ particleCount: 50, spread: 60, origin: { y: 0.7 } });
            if (onApplyReward) onApplyReward('all', Number(res.ticketsAdded || 1));
            toast({ title: '🎉 領取成功！', description: res.message });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: '無法領取新手首抽禮',
                description: err?.message || '請先至個人中心完成基本資料後再試',
            });
        } finally {
            setIsClaimingWelcome(false);
        }
    };

    const handleClaimCommunityReward = async () => {
        const targetUrl = systemConfig?.communityUrl || 'https://line.me/ti/g2/';

        if (!user) {
            toast({
                title: '請先登入會員',
                description: '登入會員後加入官方社群，即可將免費首抽券 1 張存入您的帳號！',
                variant: 'destructive'
            });
            window.open(targetUrl, '_blank', 'noopener,noreferrer');
            return;
        }

        if (isCommunityClaimed) {
            toast({
                title: '您已領取過社群首抽券',
                description: '每位會員限領 1 次，歡迎前往社群與卡友交流分享戰績！'
            });
            window.open(targetUrl, '_blank', 'noopener,noreferrer');
            return;
        }

        if (isClaimingCommunity) return;
        setIsClaimingCommunity(true);

        try {
            if (!firestore) throw new Error('連線中，請稍後重試');

            const res = await claimCommunityFreeDraw(firestore, user.uid, '官方社群');

            if (res.alreadyClaimed) {
                toast({
                    title: '您已領取過社群首抽券',
                    description: '每位會員限領 1 次，歡迎前往社群與卡友交流分享戰績！'
                });
                window.open(targetUrl, '_blank', 'noopener,noreferrer');
                return;
            }

            if (res.success) {
                const newClaimItem: ClaimHistoryItem = {
                    id: 'claim-community-' + Date.now(),
                    code: 'COMMUNITY_JOIN',
                    label: '官方社群專屬・免費首抽',
                    targetEvent: 'all',
                    freePlays: 1,
                    claimedAt: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
                    status: 'ACTIVE'
                };

                const updatedHistory = [newClaimItem, ...claimedHistory.filter(i => i.code !== 'COMMUNITY_JOIN')];
                saveClaimHistory(updatedHistory);
                setLastClaimedReward(newClaimItem);
                setIsSuccessDialogOpen(true);

                fireConfetti({
                    particleCount: 60,
                    spread: 70,
                    origin: { y: 0.7 }
                });

                if (onApplyReward) {
                    onApplyReward('all', 1);
                }

                toast({
                    title: '🎉 成功領取社群專屬免費首抽券！',
                    description: '已為您的帳號存入 1 張免費抽卡券，即將開啟官方社群！'
                });

                window.open(targetUrl, '_blank', 'noopener,noreferrer');
            }
        } catch (err: any) {
            console.error('Error claiming community reward:', err);
            toast({
                variant: 'destructive',
                title: '領取失敗',
                description: err.message || '請稍候重試'
            });
        } finally {
            setIsClaimingCommunity(false);
        }
    };

    const isStarterClaimed = Boolean(
        userProfile?.claimedWelcomeTicket ||
        userProfile?.claimedPromoCodes?.includes('WELCOME_PACK') ||
        userProfile?.claimedPromoCodes?.includes('OPEN2024') ||
        claimedHistory.some(item => item.code === 'WELCOME_PACK' || item.code === 'OPEN2024')
    );
    const isCommunityClaimed = Boolean(
        userProfile?.claimedCommunityTicket || 
        userProfile?.claimedPromoCodes?.includes('COMMUNITY_JOIN') ||
        claimedHistory.some(item => item.code === 'COMMUNITY_JOIN')
    );

    // 整合所有已領取項目（包含今日簽到、新手禮、社群禮及兌換碼）
    const allClaimedRecords = useMemo(() => {
        const records: Array<{
            id: string;
            type: 'checkin' | 'starter' | 'community' | 'code';
            title: string;
            subtitle: string;
            code?: string;
            rewardText: string;
            rewardType: 'points' | 'ticket';
            claimedAt: string;
            statusBadge: string;
        }> = [];

        // 1. 新手首抽禮
        if (isStarterClaimed) {
            const historyItem = claimedHistory.find(item => item.code === 'WELCOME_PACK' || item.code === 'OPEN2024');
            records.push({
                id: 'claim-starter',
                type: 'starter',
                title: '新手首抽禮',
                subtitle: '完成基本資料即可領取新手首抽福利',
                code: 'WELCOME_PACK',
                rewardText: '+1 次 免費抽卡券',
                rewardType: 'ticket',
                claimedAt: historyItem?.claimedAt || '已存入帳號',
                statusBadge: '已兌換'
            });
        }

        // 3. 官方社群禮
        if (isCommunityClaimed) {
            const historyItem = claimedHistory.find(item => item.code === 'COMMUNITY_JOIN');
            records.push({
                id: 'claim-community',
                type: 'community',
                title: '官方社群禮',
                subtitle: '加入官方卡友交流群加碼送抽卡券',
                code: 'COMMUNITY_JOIN',
                rewardText: '+1 次 免費抽卡券',
                rewardType: 'ticket',
                claimedAt: historyItem?.claimedAt || '已存入帳號',
                statusBadge: '已兌換'
            });
        }

        // 3. 其他兌換紀錄 (來自 local history 與 userProfile)
        claimedHistory.forEach(item => {
            if (item.code !== 'WELCOME_PACK' && item.code !== 'OPEN2024' && item.code !== 'COMMUNITY_JOIN') {
                records.push({
                    id: item.id || `claim-code-${item.code}`,
                    type: 'code',
                    title: item.label || item.code,
                    subtitle: `專屬活動代碼：${item.code}`,
                    code: item.code,
                    rewardText: item.rewardSummary || `+${item.freePlays || 1} 次 免費抽卡券`,
                    rewardType: item.rewardSummary && !item.rewardSummary.includes('抽卡券') ? 'points' : 'ticket',
                    claimedAt: item.claimedAt || '已兌換',
                    statusBadge: '已兌換'
                });
            }
        });

        // 5. 若 userProfile.claimedPromoCodes 裡有但 claimedHistory 沒記錄的代碼
        if (userProfile?.claimedPromoCodes) {
            userProfile.claimedPromoCodes.forEach(code => {
                if (code !== 'WELCOME_PACK' && code !== 'OPEN2024' && code !== 'COMMUNITY_JOIN') {
                    const alreadyIn = records.some(r => r.code === code);
                    if (!alreadyIn) {
                        records.push({
                            id: `claim-profile-${code}`,
                            type: 'code',
                            title: `活動兌換碼 ${code}`,
                            subtitle: `專屬活動代碼：${code}`,
                            code: code,
                            rewardText: '已兌換入帳',
                            rewardType: 'points',
                            claimedAt: '已兌換',
                            statusBadge: '已兌換'
                        });
                    }
                }
            });
        }

        return records;
    }, [isStarterClaimed, isCommunityClaimed, claimedHistory, userProfile?.claimedPromoCodes]);

    const showStarterCard = !isStarterClaimed;
    const showCommunityCard = !isCommunityClaimed;
    const areAllRegularRewardsClaimed = !showStarterCard && !showCommunityCard;

    const isRedeemMode = initialTab === 'redeem' || initialTab === 'history';

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent
                    className={cn(
                        "w-[calc(100vw-16px)] sm:w-full h-auto max-h-[92vh] flex flex-col p-0 gap-0 overflow-hidden bg-gradient-to-b from-[#0d1425] via-[#0a0f1c] to-[#070b14] border border-white/[0.1] rounded-2xl shadow-[0_28px_80px_rgba(0,0,0,0.92)] text-slate-100",
                        isRedeemMode ? "sm:max-w-lg" : "sm:max-w-[740px]"
                    )}
                >
                    {/* 頂部香檳金光線邊條 */}
                    <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/85 to-transparent pointer-events-none z-30" />

                    {/* 1. 一體化頂部標題艙（桌機版直接整合 每日 Bingo / VIP 寶箱 切換，保留右側關閉鈕安全間距） */}
                    <DialogHeader className="relative pl-4 sm:pl-5 pr-12 sm:pr-14 py-3.5 border-b border-white/[0.08] shrink-0 text-left overflow-hidden">
                        <div className="absolute -top-14 left-1/4 w-72 h-28 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600 shrink-0 shadow-[0_0_10px_rgba(253,230,138,0.45)]" />
                                <div className="w-8 h-8 rounded-xl bg-white/[0.04] border border-white/[0.1] flex items-center justify-center shrink-0">
                                    {isRedeemMode ? (
                                        <KeyRound className="w-4 h-4 text-[#FDE68A]" />
                                    ) : (
                                        <Gift className="w-4 h-4 text-[#FDE68A]" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <DialogTitle className="text-base sm:text-lg font-black tracking-[-0.02em] leading-tight flex items-center gap-2 text-white">
                                        {isRedeemMode ? (
                                            <>
                                                <span>兌換碼</span>
                                                <span className="text-[#FDE68A] -ml-1.5">中心</span>
                                            </>
                                        ) : (
                                            <>
                                                <span>每日</span>
                                                <span className="text-[#FDE68A] -ml-1.5">抽獎</span>
                                            </>
                                        )}
                                    </DialogTitle>
                                    <DialogDescription className="sr-only">
                                        {isRedeemMode ? '活動優惠代碼兌換中心' : '每日抽獎中心，包含每日 Bingo 免費搶號與 VIP 每日專屬寶箱'}
                                    </DialogDescription>
                                </div>
                            </div>

                            {!isRedeemMode && (
                                <div className="relative grid grid-cols-2 sm:inline-grid sm:grid-cols-2 p-1 rounded-full bg-[#060912] border border-white/[0.09] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.06)] shrink-0">
                                    {/* 滑動式髮絲紋香檳金指示塊 */}
                                    <div
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#E0A326] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(146,64,14,0.38),0_4px_14px_rgba(251,191,36,0.32)] transition-transform duration-200 ease-[var(--ease-out)]"
                                        style={{ transform: dailySection === 'vip-chest' ? 'translateX(100%)' : 'translateX(0%)' }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setDailySection('bingo')}
                                        className={cn(
                                            'relative z-10 h-8 px-3.5 rounded-full text-xs font-black transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none',
                                            dailySection === 'bingo'
                                                ? 'text-[#120d02]'
                                                : 'text-slate-300 [@media(hover:hover)]:hover:text-white'
                                        )}
                                    >
                                        <Ticket className="w-3.5 h-3.5 shrink-0" />
                                        <span>每日 Bingo</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDailySection('vip-chest')}
                                        className={cn(
                                            'relative z-10 h-8 px-3.5 rounded-full text-xs font-black transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none',
                                            dailySection === 'vip-chest'
                                                ? 'text-[#120d02]'
                                                : 'text-slate-300 [@media(hover:hover)]:hover:text-white'
                                        )}
                                    >
                                        <Crown className="w-3.5 h-3.5 shrink-0" />
                                        <span>VIP 寶箱</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </DialogHeader>

                    {/* 2. 內容展艙 */}
                    <div className="flex-1 px-3.5 sm:px-5 py-3.5 sm:py-4 space-y-3.5 overflow-y-auto overscroll-contain bg-[radial-gradient(ellipse_75%_30%_at_50%_0%,rgba(253,230,138,0.045),transparent_70%)]">
                        {/* 1. 每日抽獎雙區塊：每日 Bingo / VIP 寶箱 */}
                        {!isRedeemMode && dailySection === 'bingo' && <DailyBingoPanel />}
                        {!isRedeemMode && dailySection === 'vip-chest' && (
                            <VipDailyChestCard embedded onNavigate={() => onOpenChange(false)} />
                        )}

                        {/* 2. 兌換碼（已移至會員中心開啟） */}
                        {isRedeemMode && selectedTab === 'redeem' && (
                            <div className="space-y-4">
                                {/* 一體化福利清單盒 */}
                                {areAllRegularRewardsClaimed ? (
                                    <div className="p-3.5 sm:p-4 rounded-xl bg-black/35 border border-emerald-400/25 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 shrink-0">
                                                <CheckCircle2 className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs sm:text-sm font-semibold text-white">
                                                    常態福利皆已領取完畢
                                                </p>
                                                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                                    新手與社群專屬禮皆已領取，可於「領取紀錄」查看明細
                                                </p>
                                            </div>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setSelectedTab('history')}
                                            className="h-8 px-2.5 sm:px-3 text-xs font-medium border-amber-300/30 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 shrink-0 flex items-center gap-1 cursor-pointer"
                                        >
                                            <span>領取紀錄</span>
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="rounded-xl bg-black/35 border border-amber-300/20 divide-y divide-white/[0.07] overflow-hidden shadow-[inset_0_1px_0_rgba(253,230,138,0.08)]">
                                        {/* 新手首抽福利 */}
                                        {showStarterCard && (
                                            <div className="p-3.5 hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-2.5">
                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <Gift className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                                                        <span className="text-xs font-bold text-white whitespace-nowrap">新手首抽禮</span>
                                                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/12 text-[#FDE68A] border border-amber-300/25 whitespace-nowrap">
                                                            免費 1 次
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-400 leading-tight">
                                                        所有會員皆可直接領取開幕首抽福利
                                                    </p>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    disabled={isClaimingWelcome}
                                                    onClick={handleOneClickLoginClaim}
                                                    className="h-8 px-3 rounded-lg text-xs font-bold shrink-0 transition-colors whitespace-nowrap bg-amber-400/15 hover:bg-amber-400/25 text-[#FDE68A] border border-amber-300/35 cursor-pointer active:scale-95"
                                                >
                                                    {isClaimingWelcome ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '立即領取'}
                                                </Button>
                                            </div>
                                        )}

                                        {/* 加入社群首抽福利 */}
                                        {showCommunityCard && (
                                            <div className="p-3.5 hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-2.5">
                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <Users className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                                                        <span className="text-xs font-bold text-white whitespace-nowrap">官方社群禮</span>
                                                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/12 text-[#FDE68A] border border-amber-300/25 whitespace-nowrap">
                                                            免費 1 次
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-400 leading-tight">
                                                        加入官方卡友交流群，立即加碼送抽卡券
                                                    </p>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    disabled={isClaimingCommunity}
                                                    onClick={handleClaimCommunityReward}
                                                    className="h-8 px-2.5 sm:px-3 rounded-lg text-xs font-bold shrink-0 transition-colors flex items-center gap-1 whitespace-nowrap bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 border border-white/[0.12] cursor-pointer active:scale-95"
                                                >
                                                    {isClaimingCommunity ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <>
                                                            <span className="hidden xs:inline">加入領取</span>
                                                            <span className="xs:hidden">領取</span>
                                                            <ExternalLink className="w-3 h-3 shrink-0 text-[#FDE68A]" />
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* 代碼輸入艙 */}
                                <div className="p-3.5 sm:p-4 rounded-xl bg-black/35 border border-white/[0.08] space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                                            <KeyRound className="w-3.5 h-3.5 text-[#FDE68A]" />
                                            <span>輸入活動兌換碼</span>
                                        </Label>
                                    </div>
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="請輸入官方活動兌換碼"
                                            value={inputCode}
                                            onChange={(e) => setInputCode(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && handleRedeem()}
                                            className="h-10 bg-black/45 border-white/[0.1] text-white font-mono uppercase tracking-wider text-xs sm:text-sm rounded-xl focus-visible:ring-1 focus-visible:ring-amber-300/40 focus-visible:border-amber-300/50 flex-1 min-w-0"
                                        />
                                        <Button
                                            disabled={isRedeemingCode}
                                            onClick={() => handleRedeem()}
                                            className="h-10 px-4 sm:px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shrink-0 whitespace-nowrap active:scale-95 transition-all cursor-pointer"
                                        >
                                            {isRedeemingCode ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '兌換'}
                                        </Button>
                                    </div>
                                </div>

                                {/* 後台公開推薦代碼快捷填入 (僅於後台開啟提示且有有效代碼時顯示) */}
                                {showPromoCodeHints && publicCodeHints.length > 0 && (
                                    <div className="pt-2 border-t border-white/[0.08] space-y-2">
                                        <span className="text-[11px] text-slate-400">
                                            官方限時活動代碼快捷兌換：
                                        </span>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {publicCodeHints.map((item) => {
                                                const isClaimed =
                                                    userProfile?.claimedPromoCodes?.includes(item.code) ||
                                                    claimedHistory.some(c => c.code === item.code);
                                                const badgeText =
                                                    item.rewardType === 'diamonds'
                                                        ? `+${item.amount.toLocaleString()} 鑽`
                                                        : item.rewardType === 'ticket'
                                                        ? `+${item.amount} 券`
                                                        : `+${item.amount.toLocaleString()} 紅利`;
                                                return (
                                                    <div
                                                        key={item.code}
                                                        onClick={() => !isClaimed && !isRedeemingCode && handleRedeem(item.code)}
                                                        className={cn(
                                                            "p-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2",
                                                            isClaimed
                                                                ? "bg-white/[0.02] border-white/[0.05] opacity-50 cursor-not-allowed"
                                                                : "bg-white/[0.03] border-white/[0.08] hover:border-amber-300/40 hover:bg-white/[0.05] cursor-pointer"
                                                        )}
                                                    >
                                                        <div className="min-w-0 flex-1 pr-1">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-mono text-xs font-bold text-[#FDE68A]">{item.code}</span>
                                                                <span className="text-[10px] text-slate-300 tabular-nums">({badgeText})</span>
                                                            </div>
                                                            <p className="text-[11px] text-slate-400 truncate">{item.label}</p>
                                                        </div>
                                                        <span className="text-[10px] text-amber-200 shrink-0 font-bold">
                                                            {isClaimed ? '已領' : '領取'}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 3. 領取紀錄 */}
                        {isRedeemMode && selectedTab === 'history' && (
                            <div className="space-y-3">
                                {isRedeemMode && (
                                    <div className="flex items-center justify-between">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setSelectedTab('redeem')}
                                            className="h-8 px-2.5 text-xs font-bold text-amber-200 hover:text-[#FDE68A] hover:bg-amber-400/10 rounded-lg cursor-pointer"
                                        >
                                            ← 返回兌換碼中心
                                        </Button>
                                    </div>
                                )}
                                {/* 一體化領取紀錄清單 */}
                                {allClaimedRecords.length === 0 ? (
                                    <div className="py-12 rounded-xl bg-black/30 border border-white/[0.06] text-center text-slate-400 space-y-2">
                                        <Ticket className="w-9 h-9 mx-auto text-amber-300/40 stroke-[1.5]" />
                                        <p className="text-xs font-medium text-slate-300">尚無已領取之福利或票券</p>
                                        <p className="text-[11px] text-slate-500">完成簽到或兌換活動代碼後將在此呈現</p>
                                    </div>
                                ) : (
                                    <div className="rounded-xl bg-black/35 border border-white/[0.08] divide-y divide-white/[0.06] overflow-hidden">
                                        {allClaimedRecords.map((item) => (
                                            <div
                                                key={item.id}
                                                className="p-3 sm:p-3.5 hover:bg-white/[0.03] flex items-center justify-between gap-3 text-xs transition-colors"
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                    <div className={cn(
                                                        "p-2 rounded-lg shrink-0 border",
                                                        item.type === 'checkin'
                                                            ? "bg-amber-400/12 text-amber-300 border-amber-300/30"
                                                            : "bg-white/[0.05] text-amber-200 border-white/[0.1]"
                                                    )}>
                                                        {item.type === 'checkin' ? <CalendarCheck className="w-4 h-4" /> :
                                                         item.type === 'community' ? <Users className="w-4 h-4" /> :
                                                         item.type === 'starter' ? <Gift className="w-4 h-4" /> :
                                                         <Ticket className="w-4 h-4" />}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="font-semibold text-white text-xs truncate">{item.title}</span>
                                                            {item.code && (
                                                                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-white/[0.06] text-slate-300 border border-white/[0.08]">
                                                                    {item.code}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    <span className={cn(
                                                        "text-[11px] font-semibold font-mono tabular-nums px-2 py-0.5 rounded-md inline-block border",
                                                        item.rewardType === 'points' 
                                                            ? "bg-amber-400/12 text-amber-200 border-amber-300/30" 
                                                            : "bg-emerald-500/12 text-emerald-300 border-emerald-400/30"
                                                    )}>
                                                        {item.rewardText}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* 帳戶當前資產總覽小卡 */}
                                {user && allClaimedRecords.length > 0 && (
                                    <div className="p-3 rounded-xl bg-black/35 border border-white/[0.08] flex items-center justify-between text-xs text-slate-300 mt-2">
                                        <div className="flex items-center gap-1.5">
                                            <Coins className="w-3.5 h-3.5 text-amber-300" />
                                            <span>累積紅利：<span className="font-mono font-bold tabular-nums text-amber-300">{(userProfile?.bonusPoints ?? 0).toLocaleString()}</span> 點</span>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            asChild
                                            className="h-7 px-2.5 text-xs font-bold text-amber-400 hover:text-amber-300 hover:bg-slate-800"
                                        >
                                            <Link href="/draw" onClick={() => onOpenChange(false)}>
                                                <span>前往抽卡 ➜</span>
                                            </Link>
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {isRedeemMode && (
                        <DialogFooter className="p-3 sm:p-3.5 border-t border-white/[0.08] shrink-0 bg-[#070b14] !flex-row flex-row items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400 truncate">每個代碼限領取乙次</span>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onOpenChange(false)}
                                className="text-xs text-slate-400 hover:text-white h-8 px-3 rounded-lg"
                            >
                                關閉
                            </Button>
                        </DialogFooter>
                    )}
                </DialogContent>
            </Dialog>

            {/* 極簡兌換成功彈窗 */}
            <Dialog open={isSuccessDialogOpen} onOpenChange={setIsSuccessDialogOpen}>
                <DialogContent className="w-[calc(100vw-32px)] sm:w-full sm:max-w-sm bg-[#0c101a] border border-slate-800 rounded-2xl p-6 text-center text-slate-100 shadow-2xl">
                    <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-3">
                        <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <DialogTitle className="text-base font-bold text-white">
                        兌換成功
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-400 mt-1">
                        獎勵已自動入帳至您的會員帳戶
                    </DialogDescription>

                    {lastClaimedReward && (
                        <div className="p-3 my-4 rounded-xl bg-white/[0.04] border border-amber-300/25 space-y-1 text-left">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-white truncate">{lastClaimedReward.label}</span>
                                <span className="text-xs font-bold text-[#FDE68A] shrink-0 tabular-nums">
                                    {lastClaimedReward.rewardSummary || `+${lastClaimedReward.freePlays} 次`}
                                </span>
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono">代碼：{lastClaimedReward.code}</span>
                        </div>
                    )}

                    <DialogFooter className="sm:justify-center">
                        <Button
                            onClick={() => {
                                setIsSuccessDialogOpen(false);
                                onOpenChange(false);
                            }}
                            className="w-full h-10 rounded-xl bg-slate-100 hover:bg-white text-slate-950 font-bold text-xs"
                        >
                            確定
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
