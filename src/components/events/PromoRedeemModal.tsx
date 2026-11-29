'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import confetti from 'canvas-confetti';
import Link from 'next/link';
import { 
    Gift, 
    Sparkles, 
    CheckCircle2, 
    KeyRound, 
    Copy, 
    Ticket, 
    Clock,
    ArrowRight,
    Users,
    ExternalLink,
    Loader2,
    CalendarCheck,
    Coins,
    Calendar,
    ChevronRight,
    Share2,
    Check,
    Trophy,
    HeartHandshake,
    UserPlus,
    ShieldCheck
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useUser, useFirestore, useDoc, useCollection, useMemoFirebase } from '@/firebase';
import { doc, collection, query, where, orderBy, limit, runTransaction, increment } from 'firebase/firestore';
import { format } from 'date-fns';
import { DailyMission, UserMissionProgress } from '@/types/missions';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { UserProfile } from '@/types/user-profile';
import { claimCommunityFreeDraw, redeemPromoDrawCode, syncLocalPromoClaimsToFirestore } from '@/lib/promo-draw-service';
import { generateReferralCodeClient, applyReferralCodeClient } from '@/lib/referral-service';
import { getBonusMultiplier, isBonusEventActive } from '@/lib/bonus-event';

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

export const OFFICIAL_PROMO_CODES: PromoCodeConfig[] = [
    {
        code: 'OPEN2024',
        label: '開幕專屬・免費首抽',
        targetEvent: 'all',
        freePlays: 1,
        description: '全場活動免費 1 次試手氣機會',
        source: 'LINE',
        expiresAt: '2026-12-31'
    },
    {
        code: 'LUCKYCARD',
        label: '轉盤專屬・加碼券',
        targetEvent: 'wheel',
        freePlays: 2,
        description: '轉盤大福袋專屬 2 次抽獎加碼',
        source: 'DISCORD',
        expiresAt: '2026-12-31'
    },
    {
        code: 'KUJI888',
        label: '一番賞・首抽特典',
        targetEvent: 'kuji',
        freePlays: 1,
        description: '活動套一番賞免費撕籤 1 次',
        source: 'IG',
        expiresAt: '2026-12-31'
    },
    {
        code: 'VIPGIFT',
        label: '貴賓專屬・九宮格券',
        targetEvent: 'punch-grid',
        freePlays: 3,
        description: '九宮格盲盒 3 次破箱連線挑戰',
        source: 'VIP',
        expiresAt: '2026-12-31'
    }
];

export interface ClaimHistoryItem {
    id: string;
    code: string;
    label: string;
    targetEvent: string;
    freePlays: number;
    claimedAt: string;
    status: 'ACTIVE' | 'USED';
}

interface PromoRedeemModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onApplyReward?: (targetEvent: string, freePlays: number) => void;
    initialTab?: 'redeem' | 'referral' | 'history';
}

export function PromoRedeemModal({ open, onOpenChange, onApplyReward, initialTab }: PromoRedeemModalProps) {
    const { toast } = useToast();
    const { user } = useUser();
    const firestore = useFirestore();

    const { systemConfig } = useSystemConfig();
    const showPromoCodeHints = Boolean(systemConfig?.showPromoCodeHints || systemConfig?.featureFlags?.showPromoHints);

    const userDocRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'users', user.uid) : null, [firestore, user]);
    const { data: userProfile } = useDoc<UserProfile>(userDocRef);

    const [inputCode, setInputCode] = useState('');
    const [selectedTab, setSelectedTab] = useState<'redeem' | 'referral' | 'history'>(initialTab || 'redeem');

    useEffect(() => {
        if (open && initialTab) {
            setSelectedTab(initialTab);
        }
    }, [open, initialTab]);
    const [claimedHistory, setClaimedHistory] = useState<ClaimHistoryItem[]>([]);
    const [isSuccessDialogOpen, setIsSuccessDialogOpen] = useState(false);
    const [lastClaimedReward, setLastClaimedReward] = useState<ClaimHistoryItem | null>(null);
    const [isClaimingCommunity, setIsClaimingCommunity] = useState(false);

    // 推薦系統獎勵配置與使用者推薦紀錄
    const referralConfigRef = useMemoFirebase(() => firestore ? doc(firestore, 'systemConfig', 'referral') : null, [firestore]);
    const { data: referralConfig } = useDoc<any>(referralConfigRef);
    const bonusForReferrer = referralConfig?.referrerBonusPoints ?? 100;
    const bonusForReferee = referralConfig?.refereeBonusPoints ?? 50;
    const ticketsForReferee = referralConfig?.freeDrawTickets ?? 1;

    // 查詢我的成功推薦名單 (referralLogs) - 避免 Firestore composite index 要求
    const logsQuery = useMemoFirebase(() => {
        if (!firestore || !user?.uid) return null;
        return query(
            collection(firestore, 'referralLogs'),
            where('referrerId', '==', user.uid),
            limit(50)
        );
    }, [firestore, user?.uid]);
    const { data: rawReferralLogs, isLoading: isLoadingLogs } = useCollection<any>(logsQuery);

    const myReferralLogs = useMemo(() => {
        if (!rawReferralLogs) return [];
        return [...rawReferralLogs].sort((a, b) => {
            const timeA = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : (new Date(a.createdAt || 0).getTime() || 0);
            const timeB = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : (new Date(b.createdAt || 0).getTime() || 0);
            return timeB - timeA;
        });
    }, [rawReferralLogs]);

    // 推薦碼狀態
    const [copiedReferralCode, setCopiedReferralCode] = useState(false);
    const [copiedReferralLink, setCopiedReferralLink] = useState(false);
    const [isGeneratingReferralCode, setIsGeneratingReferralCode] = useState(false);
    const [customReferralInput, setCustomReferralInput] = useState('');
    const [isSavingCustomReferral, setIsSavingCustomReferral] = useState(false);
    const [showCustomReferralInput, setShowCustomReferralInput] = useState(false);
    const [friendReferralInput, setFriendReferralInput] = useState('');
    const [isApplyingReferral, setIsApplyingReferral] = useState(false);

    const currentInviteCode = userProfile?.inviteCode || '';

    // 生成完整邀請連結
    const inviteLink = useMemo(() => {
        if (typeof window === 'undefined') return '';
        const origin = window.location.origin;
        if (!currentInviteCode) return `${origin}/login`;
        return `${origin}/login?ref=${encodeURIComponent(currentInviteCode)}`;
    }, [currentInviteCode]);

    // 一鍵啟用 / 自訂專屬推薦碼
    const handleGenerateReferralCode = async (customCodeToSet?: string) => {
        if (!user) {
            toast({
                title: '請先登入會員',
                description: '登入後即可免費啟用個人專屬推薦碼！',
                variant: 'destructive',
            });
            return;
        }
        setIsGeneratingReferralCode(true);
        try {
            const data = await generateReferralCodeClient(firestore, user.uid, customCodeToSet);
            if (data.success && data.inviteCode) {
                confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
                toast({
                    title: '🎉 專屬推薦碼已啟用！',
                    description: `您的專屬推薦碼為：${data.inviteCode}，分享好友註冊立享點數與抽卡券！`,
                });
                setShowCustomReferralInput(false);
                setCustomReferralInput('');
            } else {
                toast({
                    variant: 'destructive',
                    title: '啟用失敗',
                    description: data.error || '無法生成推薦碼',
                });
            }
        } catch (e: any) {
            toast({
                variant: 'destructive',
                title: '網路錯誤',
                description: e.message || '請稍候再試',
            });
        } finally {
            setIsGeneratingReferralCode(false);
            setIsSavingCustomReferral(false);
        }
    };

    // 複製推薦碼
    const handleCopyReferralCode = () => {
        if (!currentInviteCode) return;
        navigator.clipboard.writeText(currentInviteCode);
        setCopiedReferralCode(true);
        toast({ title: '已複製推薦碼', description: currentInviteCode });
        setTimeout(() => setCopiedReferralCode(false), 2000);
    };

    // 複製推薦連結
    const handleCopyReferralLink = () => {
        if (!inviteLink) return;
        navigator.clipboard.writeText(inviteLink);
        setCopiedReferralLink(true);
        toast({ title: '已複製專屬推薦連結', description: '傳送給好友即可自動套用優惠代碼！' });
        setTimeout(() => setCopiedReferralLink(false), 2000);
    };

    // 綁定好友推薦碼
    const handleApplyFriendReferral = async (codeToApply?: string): Promise<boolean> => {
        const code = (codeToApply || friendReferralInput).trim().toUpperCase();
        if (!code) {
            toast({ title: '請輸入好友推薦碼', description: '請輸入好友提供的 4-12 位推薦代碼。', variant: 'destructive' });
            return false;
        }
        if (!user) {
            toast({ title: '請先登入會員', description: '登入會員後即可綁定推薦碼並領取迎新加碼禮！', variant: 'destructive' });
            return false;
        }
        const existingReferred = userProfile?.invitedBy || userProfile?.referredBy;
        if (existingReferred) {
            toast({ title: '已綁定過推薦人', description: `您已綁定過推薦碼：${existingReferred}` });
            return false;
        }

        setIsApplyingReferral(true);
        try {
            const data = await applyReferralCodeClient(firestore, user.uid, code);
            if (data.success) {
                confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
                toast({
                    title: '🎉 推薦碼綁定成功！',
                    description: data.message || `恭喜獲得 +${bonusForReferee} 紅利 P+ 及 ${ticketsForReferee} 張免費抽卡券！`,
                });
                setFriendReferralInput('');

                const newClaimItem: ClaimHistoryItem = {
                    id: 'claim-referral-' + Date.now(),
                    code: code,
                    label: '好友推薦禮・新人迎新加碼',
                    targetEvent: 'all',
                    freePlays: ticketsForReferee,
                    claimedAt: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
                    status: 'ACTIVE'
                };
                const updatedHistory = [newClaimItem, ...claimedHistory];
                saveClaimHistory(updatedHistory);
                setLastClaimedReward(newClaimItem);
                setIsSuccessDialogOpen(true);

                if (onApplyReward) {
                    onApplyReward('all', ticketsForReferee);
                }
                return true;
            } else {
                toast({
                    variant: 'destructive',
                    title: '推薦碼無效或失敗',
                    description: data.error || '無法綁定此推薦碼',
                });
                return false;
            }
        } catch (e: any) {
            toast({
                variant: 'destructive',
                title: '網路錯誤',
                description: e.message || '連線逾時，請稍後重試',
            });
            return false;
        } finally {
            setIsApplyingReferral(false);
        }
    };

    // 每日簽到狀態與查詢
    const missionsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'dailyMissions'), where('type', '==', 'login'), limit(1)) : null, [firestore]);
    const progressQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, `users/${user.uid}/missionProgress`) : null, [firestore, user]);
    const { data: missions } = useCollection<DailyMission>(missionsQuery);
    const { data: missionProgressList, forceRefetch: refetchProgress } = useCollection<UserMissionProgress>(progressQuery);
    
    const [isCheckingIn, setIsCheckingIn] = useState(false);
    const [localCheckInDone, setLocalCheckInDone] = useState(false);

    const loginMission = useMemo(() => missions?.[0] || null, [missions]);
    const missionId = loginMission?.id || 'daily-login';
    const baseRewardPoints = loginMission?.rewardPoints ?? 10;

    // 🔥 活動期間紅利加倍
    const bonusMultiplier = useMemo(() => {
        return getBonusMultiplier(systemConfig?.bonusEvent, 'checkIn');
    }, [systemConfig]);

    const rewardPoints = useMemo(() => {
        return Math.max(1, Math.round(baseRewardPoints * bonusMultiplier));
    }, [baseRewardPoints, bonusMultiplier]);

    const userLoginProgress = useMemo(() => {
        return missionProgressList?.find(p => p.id === missionId || p.id === loginMission?.id);
    }, [missionProgressList, missionId, loginMission]);

    const todayStr = format(new Date(), 'yyyy-MM-dd');

    const hasClaimedCheckInToday = useMemo(() => {
        if (localCheckInDone) return true;
        if (userProfile?.lastCheckInDate === todayStr) return true;
        if (userLoginProgress?.lastCompleted === todayStr) return true;
        return false;
    }, [localCheckInDone, userProfile?.lastCheckInDate, userLoginProgress?.lastCompleted, todayStr]);

    const handleCheckIn = useCallback(async () => {
        if (!user) {
            toast({
                title: '請先登入',
                description: '登入會員即可每日簽到領取紅利點數！',
                variant: 'destructive',
            });
            return;
        }
        if (!firestore) return;
        if (hasClaimedCheckInToday) {
            toast({
                title: '今日已完成簽到',
                description: '明天再來領取簽到好禮吧！',
            });
            return;
        }

        setIsCheckingIn(true);
        try {
            const currentToday = format(new Date(), 'yyyy-MM-dd');
            await runTransaction(firestore, async (transaction) => {
                const userRef = doc(firestore, 'users', user.uid);
                const progressRef = doc(firestore, `users/${user.uid}/missionProgress`, missionId);
                const [userDoc, existingProgress] = await Promise.all([
                    transaction.get(userRef), 
                    transaction.get(progressRef)
                ]);

                const userData = userDoc.data();
                const progressData = existingProgress.data();

                if (userData?.lastCheckInDate === currentToday || (existingProgress.exists() && progressData?.lastCompleted === currentToday)) {
                    throw new Error("今日已領取");
                }

                transaction.update(userRef, { 
                    bonusPoints: increment(rewardPoints),
                    lastCheckInDate: currentToday
                });

                if (!existingProgress.exists()) {
                    transaction.set(progressRef, { 
                        progress: 1, 
                        lastCompleted: currentToday, 
                        userId: user.uid,
                        updatedAt: new Date().toISOString()
                    });
                } else {
                    transaction.update(progressRef, { 
                        progress: increment(1), 
                        lastCompleted: currentToday,
                        updatedAt: new Date().toISOString()
                    });
                }
            });

            setLocalCheckInDone(true);
            confetti({
                particleCount: 70,
                spread: 80,
                origin: { y: 0.6 }
            });

            toast({
                title: '🎉 簽到成功！',
                description: `恭喜獲得 +${rewardPoints} 紅利 P+ 點數！${bonusMultiplier > 1 ? `（含 ${bonusMultiplier}X 活動加倍）` : ''}`,
            });

            if (refetchProgress) refetchProgress();
        } catch (e: any) {
            if (e.message === "今日已領取") {
                setLocalCheckInDone(true);
                toast({ title: '今日已簽到', description: '您今天已經領取過簽到獎勵囉！' });
            } else {
                toast({ variant: 'destructive', title: '簽到失敗', description: e.message || '請稍後再試' });
            }
        } finally {
            setIsCheckingIn(false);
        }
    }, [user, firestore, hasClaimedCheckInToday, missionId, rewardPoints, bonusMultiplier, refetchProgress, toast]);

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

        // 匹配兌換碼
        const matched = OFFICIAL_PROMO_CODES.find(p => p.code.toUpperCase() === targetCode);

        if (!matched) {
            // 若非官方活動代碼，自動嘗試識別是否為好友會員推薦碼
            if (!userProfile?.referredBy) {
                const applied = await handleApplyFriendReferral(targetCode);
                if (applied) {
                    setInputCode('');
                    return;
                }
            } else {
                toast({
                    title: '代碼無效',
                    description: '請確認代碼是否輸入正確，或該活動已結束。',
                    variant: 'destructive'
                });
            }
            return;
        }

        try {
            if (!firestore) return;
            const res = await redeemPromoDrawCode(firestore, user.uid, targetCode);

            const newClaimItem: ClaimHistoryItem = {
                id: 'claim-' + Date.now(),
                code: matched.code,
                label: matched.label,
                targetEvent: matched.targetEvent,
                freePlays: res.ticketsAdded || matched.freePlays,
                claimedAt: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
                status: 'ACTIVE'
            };

            const updatedHistory = [newClaimItem, ...claimedHistory.filter(i => i.code !== targetCode)];
            saveClaimHistory(updatedHistory);
            setLastClaimedReward(newClaimItem);
            setInputCode('');
            setIsSuccessDialogOpen(true);

            confetti({
                particleCount: 50,
                spread: 60,
                origin: { y: 0.7 }
            });

            if (onApplyReward) {
                onApplyReward(matched.targetEvent, res.ticketsAdded || matched.freePlays);
            }

            toast({
                title: '🎉 兌換成功！',
                description: res.message
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: '兌換失敗',
                description: err.message || '兌換失敗，請稍後再試'
            });
        }
    };

    const handleOneClickLoginClaim = () => {
        handleRedeem('OPEN2024');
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

                confetti({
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
        userProfile?.claimedPromoCodes?.includes('OPEN2024') ||
        claimedHistory.some(item => item.code === 'OPEN2024')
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

        // 1. 每日簽到 (若今日已簽到)
        if (hasClaimedCheckInToday) {
            records.push({
                id: 'claim-checkin-' + todayStr,
                type: 'checkin',
                title: '每日簽到福利',
                subtitle: '天天登入簽到，累積紅利點數',
                code: '每日簽到',
                rewardText: `+${rewardPoints} 紅利 P+ 點`,
                rewardType: 'points',
                claimedAt: '今日已完成 · 明日 00:00 重置',
                statusBadge: '已領取'
            });
        }

        // 2. 新手首抽禮
        if (isStarterClaimed) {
            const historyItem = claimedHistory.find(item => item.code === 'OPEN2024');
            records.push({
                id: 'claim-starter',
                type: 'starter',
                title: '新手首抽禮',
                subtitle: '所有會員皆可直接領取開幕首抽福利',
                code: 'OPEN2024',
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

        // 4. 好友推薦迎新禮 (若已綁定推薦人)
        if (userProfile?.referredBy) {
            records.push({
                id: 'claim-referral-bound',
                type: 'code',
                title: '好友推薦迎新禮',
                subtitle: `已綁定推薦人代碼：${userProfile.referredBy}`,
                code: userProfile.referredBy,
                rewardText: `+${bonusForReferee} P+ 及免費抽卡券`,
                rewardType: 'points',
                claimedAt: '已成功綁定發放',
                statusBadge: '已綁定'
            });
        }

        // 4. 其他兌換紀錄 (來自 local history 與 userProfile)
        claimedHistory.forEach(item => {
            if (item.code !== 'OPEN2024' && item.code !== 'COMMUNITY_JOIN') {
                records.push({
                    id: item.id || `claim-code-${item.code}`,
                    type: 'code',
                    title: item.label || item.code,
                    subtitle: `專屬活動代碼：${item.code}`,
                    code: item.code,
                    rewardText: `+${item.freePlays} 次 免費抽卡券`,
                    rewardType: 'ticket',
                    claimedAt: item.claimedAt || '已兌換',
                    statusBadge: '已兌換'
                });
            }
        });

        // 5. 若 userProfile.claimedPromoCodes 裡有但 claimedHistory 沒記錄的代碼
        if (userProfile?.claimedPromoCodes) {
            userProfile.claimedPromoCodes.forEach(code => {
                if (code !== 'OPEN2024' && code !== 'COMMUNITY_JOIN') {
                    const alreadyIn = records.some(r => r.code === code);
                    if (!alreadyIn) {
                        const matched = OFFICIAL_PROMO_CODES.find(p => p.code === code);
                        records.push({
                            id: `claim-profile-${code}`,
                            type: 'code',
                            title: matched?.label || code,
                            subtitle: `專屬活動代碼：${code}`,
                            code: code,
                            rewardText: `+${matched?.freePlays ?? 1} 次 免費抽卡券`,
                            rewardType: 'ticket',
                            claimedAt: '已兌換',
                            statusBadge: '已兌換'
                        });
                    }
                }
            });
        }

        return records;
    }, [hasClaimedCheckInToday, todayStr, rewardPoints, isStarterClaimed, isCommunityClaimed, claimedHistory, userProfile?.claimedPromoCodes, userProfile?.referredBy, bonusForReferee]);

    const showCheckInCard = !hasClaimedCheckInToday;
    const showStarterCard = !isStarterClaimed;
    const showCommunityCard = !isCommunityClaimed;
    const areAllRegularRewardsClaimed = !showCheckInCard && !showStarterCard && !showCommunityCard;

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="w-[calc(100vw-20px)] sm:w-full sm:max-w-lg h-auto max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 rounded-2xl shadow-[0_28px_80px_rgba(0,0,0,0.9)] text-slate-100">
                    {/* 頂部香檳金光線邊條與四角精雕角標 */}
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-30" />
                    <div className="absolute inset-x-8 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-30" />
                    <span className="absolute top-2 left-2 w-3 h-3 border-t border-l border-amber-300/50 rounded-tl-[3px] pointer-events-none z-30" aria-hidden="true" />
                    <span className="absolute top-2 right-2 w-3 h-3 border-t border-r border-amber-300/50 rounded-tr-[3px] pointer-events-none z-30" aria-hidden="true" />
                    <span className="absolute bottom-2 left-2 w-3 h-3 border-b border-l border-amber-300/35 rounded-bl-[3px] pointer-events-none z-30" aria-hidden="true" />
                    <span className="absolute bottom-2 right-2 w-3 h-3 border-b border-r border-amber-300/35 rounded-br-[3px] pointer-events-none z-30" aria-hidden="true" />

                    {/* 1. 頂部標題艙 */}
                    <DialogHeader className="relative px-4 sm:px-5 pt-4 sm:pt-5 pb-3.5 border-b border-amber-300/15 shrink-0 pr-12 text-left overflow-hidden">
                        <div className="absolute -top-12 -left-8 w-64 h-28 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
                        <div className="relative z-10 flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/40 shadow-[inset_0_1px_0_rgba(253,230,138,0.3)] flex items-center justify-center shrink-0">
                                <Ticket className="w-5 h-5 text-[#FDE68A]" />
                            </div>
                            <div className="space-y-0.5 min-w-0">
                                <span className="text-[9.5px] font-mono font-bold tracking-[0.22em] text-amber-200/70 uppercase block">
                                    VIP CHECK-IN & REWARDS
                                </span>
                                <DialogTitle className="text-base sm:text-lg font-black tracking-wide flex items-center gap-1.5">
                                    <span className="text-white">簽到 /</span>
                                    <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                        領券中心
                                    </span>
                                </DialogTitle>
                                <DialogDescription className="text-[11px] sm:text-xs text-slate-400 leading-tight">
                                    每日簽到領紅利 P+ 點，輸入兌換碼或加入社群享免費抽卡
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    {/* 2. 內嵌分頁導覽列 */}
                    <div className="relative z-10 shrink-0 bg-black/40 border-b border-white/[0.07] px-4 sm:px-5 py-2.5">
                        <div className="grid grid-cols-3 gap-1 bg-black/45 p-1 rounded-xl border border-white/[0.07]">
                            <button
                                type="button"
                                onClick={() => setSelectedTab('redeem')}
                                className={cn(
                                    "py-1.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                                    selectedTab === 'redeem'
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm"
                                        : "text-slate-400 hover:text-white"
                                )}
                            >
                                <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">簽到領券</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSelectedTab('referral')}
                                className={cn(
                                    "py-1.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                                    selectedTab === 'referral'
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm"
                                        : "text-slate-400 hover:text-white"
                                )}
                            >
                                <Share2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">會員推薦</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSelectedTab('history')}
                                className={cn(
                                    "py-1.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                                    selectedTab === 'history'
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm"
                                        : "text-slate-400 hover:text-white"
                                )}
                            >
                                <Ticket className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">領取紀錄</span>
                                {allClaimedRecords.length > 0 && (
                                    <span className={cn(
                                        "hidden xs:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black tabular-nums shrink-0",
                                        selectedTab === 'history' ? "bg-[#120d02]/15 text-[#120d02]" : "bg-white/[0.08] text-slate-300"
                                    )}>
                                        {allClaimedRecords.length}
                                    </span>
                                )}
                            </button>
                        </div>
                    </div>

                    {/* 3. 內容獨立滾動展艙 */}
                    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 overscroll-contain bg-[radial-gradient(ellipse_75%_35%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
                        {/* 1. 兌換區 */}
                        {selectedTab === 'redeem' && (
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
                                                    簽到與專屬禮已移至「領取紀錄」，明日 00:00 重置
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
                                        {/* 每日簽到福利 */}
                                        {showCheckInCard && (
                                            <div className="relative overflow-hidden p-3.5 sm:p-4 bg-gradient-to-r from-amber-400/[0.08] via-transparent to-transparent flex flex-col gap-2.5">
                                                <div className="flex items-center justify-between gap-2.5">
                                                    <div className="space-y-1 min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-[#FFF8E7] whitespace-nowrap">
                                                                <CalendarCheck className="w-4 h-4 text-[#FDE68A]" />
                                                                <span>每日簽到福利</span>
                                                            </div>
                                                            <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/35 text-[10px] font-mono tabular-nums px-1.5 py-0 h-4.5 whitespace-nowrap">
                                                                +{rewardPoints} P+
                                                            </Badge>
                                                            {bonusMultiplier > 1 && (
                                                                <Badge className="bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] font-black text-[9px] px-1.5 py-0 h-4.5 border-0">
                                                                    {bonusMultiplier}X 加倍
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <p className="text-[11px] text-slate-300/85 leading-tight">
                                                            天天登入免費簽到，累積紅利點數換專屬好禮
                                                        </p>
                                                    </div>

                                                    {!user ? (
                                                        <Button
                                                            size="sm"
                                                            asChild
                                                            className="h-8 px-3.5 rounded-lg text-xs font-black bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shrink-0 whitespace-nowrap"
                                                        >
                                                            <Link href="/login">
                                                                登入簽到
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            size="sm"
                                                            disabled={isCheckingIn}
                                                            onClick={handleCheckIn}
                                                            className="h-8 px-3.5 rounded-lg text-xs font-black shrink-0 transition-all whitespace-nowrap flex items-center gap-1.5 bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] active:scale-95 cursor-pointer"
                                                        >
                                                            {isCheckingIn ? (
                                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                            ) : (
                                                                <span>立即簽到</span>
                                                            )}
                                                        </Button>
                                                    )}
                                                </div>

                                                {user && (
                                                    <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
                                                        <span className="flex items-center gap-1.5">
                                                            <span className="w-1.5 h-1.5 rounded-full inline-block bg-amber-300" />
                                                            <span>今日尚未簽到，點擊立即領取獎勵</span>
                                                        </span>
                                                        <span className="font-mono text-[#FDE68A] font-semibold tabular-nums">
                                                            目前紅利：{(userProfile?.bonusPoints ?? 0).toLocaleString()} 點
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        )}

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
                                                    onClick={handleOneClickLoginClaim}
                                                    className="h-8 px-3 rounded-lg text-xs font-bold shrink-0 transition-colors whitespace-nowrap bg-amber-400/15 hover:bg-amber-400/25 text-[#FDE68A] border border-amber-300/35 cursor-pointer active:scale-95"
                                                >
                                                    立即領取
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
                                            <span>輸入兌換碼 / 推薦碼</span>
                                        </Label>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedTab('referral')}
                                            className="text-[11px] text-[#FDE68A] hover:text-amber-200 flex items-center gap-0.5 cursor-pointer font-medium"
                                        >
                                            <span>好友推薦碼專區</span>
                                            <ChevronRight className="w-3 h-3" />
                                        </button>
                                    </div>
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="請輸入代碼或好友推薦碼 (如 OPEN2024)"
                                            value={inputCode}
                                            onChange={(e) => setInputCode(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && handleRedeem()}
                                            className="h-10 bg-black/45 border-white/[0.1] text-white font-mono uppercase tracking-wider text-xs sm:text-sm rounded-xl focus-visible:ring-1 focus-visible:ring-amber-300/40 focus-visible:border-amber-300/50 flex-1 min-w-0"
                                        />
                                        <Button
                                            onClick={() => handleRedeem()}
                                            className="h-10 px-4 sm:px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shrink-0 whitespace-nowrap active:scale-95 transition-all cursor-pointer"
                                        >
                                            兌換
                                        </Button>
                                    </div>
                                </div>

                                {/* 官方可用代碼提示 (可選) */}
                                {showPromoCodeHints && (
                                    <div className="pt-2 border-t border-slate-800/60 space-y-2">
                                        <span className="text-[11px] text-slate-400">
                                            可用代碼快捷填入：
                                        </span>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {OFFICIAL_PROMO_CODES.map((item) => {
                                                const isClaimed = claimedHistory.some(c => c.code === item.code);
                                                return (
                                                    <div
                                                        key={item.code}
                                                        onClick={() => !isClaimed && handleRedeem(item.code)}
                                                        className={cn(
                                                            "p-2.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2",
                                                            isClaimed
                                                                ? "bg-slate-900/30 border-slate-800/40 opacity-50 cursor-not-allowed"
                                                                : "bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-850 cursor-pointer"
                                                        )}
                                                    >
                                                        <div className="min-w-0 flex-1 pr-1">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-mono text-xs font-bold text-slate-200">{item.code}</span>
                                                                <span className="text-[10px] text-slate-400">({item.freePlays}次)</span>
                                                            </div>
                                                            <p className="text-[11px] text-slate-400 truncate">{item.label}</p>
                                                        </div>
                                                        <span className="text-[10px] text-slate-400 shrink-0 font-medium">
                                                            {isClaimed ? '已領' : '填入'}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 2. 會員推薦碼專區 */}
                        {selectedTab === 'referral' && (() => {
                            const hasValidRealName = Boolean(userProfile?.realName && userProfile.realName.trim().length >= 2);
                            const hasValidPhone = Boolean(userProfile?.phone && userProfile.phone.replace(/\D/g, '').length >= 8);
                            const isProfileVerifiedForReferral = hasValidRealName && hasValidPhone;

                            return (
                            <div className="space-y-4">
                                {/* 防刷帳號提醒橫幅（未填寫姓名與電話時顯示） */}
                                {user && !isProfileVerifiedForReferral && (
                                    <div className="p-3.5 sm:p-4 rounded-xl bg-amber-400/[0.08] border border-amber-300/45 space-y-2.5">
                                        <div className="flex items-start justify-between gap-2.5">
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
                                                    <ShieldCheck className="w-4 h-4 shrink-0 text-[#FDE68A]" />
                                                    <span>完成基本資料即可啟用與領取推薦獎勵</span>
                                                </div>
                                                <p className="text-[11px] text-slate-300 leading-relaxed">
                                                    為防範重複刷帳號，須先至「會員中心」填寫<strong className="text-white">真實姓名</strong>與<strong className="text-white">聯絡電話</strong>，完成後方可生成專屬推薦碼或綁定好友推薦碼領獎。
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                            <div className="flex items-center gap-2 text-[11px]">
                                                <span className={cn(
                                                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold",
                                                    hasValidRealName
                                                        ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                                                        : "bg-rose-500/10 border-rose-400/30 text-rose-300"
                                                )}>
                                                    {hasValidRealName ? '✓ 真實姓名已填' : '✕ 真實姓名未填'}
                                                </span>
                                                <span className={cn(
                                                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold",
                                                    hasValidPhone
                                                        ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                                                        : "bg-rose-500/10 border-rose-400/30 text-rose-300"
                                                )}>
                                                    {hasValidPhone ? '✓ 聯絡電話已填' : '✕ 聯絡電話未填'}
                                                </span>
                                            </div>
                                            <Button
                                                size="sm"
                                                asChild
                                                onClick={() => onOpenChange(false)}
                                                className="h-8 px-3.5 rounded-lg text-xs font-bold bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02]"
                                            >
                                                <Link href="/profile" className="inline-flex items-center gap-1">
                                                    <span>前往填寫個人資料</span>
                                                    <ChevronRight className="w-3.5 h-3.5" />
                                                </Link>
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                {/* 頂部推薦計畫說明橫幅 (香檳金焦點卡) */}
                                <div className="relative overflow-hidden p-4 sm:p-5 rounded-xl bg-gradient-to-br from-[#1b1408] via-[#0e1320] to-[#0a0f1c] border border-amber-300/35">
                                    <div className="space-y-1.5">
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-300/30 text-amber-200 text-[11px] font-semibold">
                                            <Share2 className="w-3 h-3 text-amber-300" />
                                            <span>好友推廣分享計畫</span>
                                        </div>
                                        <h4 className="text-sm sm:text-base font-bold text-[#FFF8E7]">
                                            邀請好友加入，雙方皆享專屬贈禮
                                        </h4>
                                        <p className="text-xs text-slate-300 leading-relaxed">
                                            好友完成註冊並填寫<strong className="text-white">姓名與電話</strong>後綁定推薦碼，即可獲得 <span className="text-amber-300 font-semibold tabular-nums">+{bonusForReferee} 紅利 P+</span>{ticketsForReferee > 0 ? <> 及 <span className="text-amber-200 font-semibold tabular-nums">{ticketsForReferee} 張免費抽卡券</span></> : null}；每成功推薦一位好友，您亦立得 <span className="text-amber-300 font-semibold tabular-nums">+{bonusForReferrer} 紅利 P+</span>。
                                        </p>
                                    </div>

                                    {/* 推薦成效簡要統計 */}
                                    <div className="grid grid-cols-2 divide-x divide-white/[0.08] pt-3 mt-3 border-t border-white/[0.08] bg-black/30 rounded-lg py-2.5">
                                        <div className="text-center px-2">
                                            <p className="text-[10px] text-slate-400 font-medium">已成功推薦</p>
                                            <p className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                                                {userProfile?.inviteCount || 0} <span className="text-[10px] text-slate-400 font-normal">人</span>
                                            </p>
                                        </div>
                                        <div className="text-center px-2">
                                            <p className="text-[10px] text-slate-400 font-medium">累計推薦紅利</p>
                                            <p className="text-lg font-bold font-mono tabular-nums text-amber-300 mt-0.5">
                                                {((userProfile?.inviteCount || 0) * bonusForReferrer).toLocaleString()} <span className="text-[10px] text-amber-200/70 font-normal">P+</span>
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* 專屬推薦碼管理卡片 */}
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                                            <Gift className="w-4 h-4 text-amber-300" />
                                            <span>我的專屬推薦碼</span>
                                        </div>
                                        {currentInviteCode && !showCustomReferralInput && (
                                            <button
                                                type="button"
                                                onClick={() => setShowCustomReferralInput(true)}
                                                className="text-[11px] text-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
                                            >
                                                自訂好記代碼
                                            </button>
                                        )}
                                    </div>

                                    {!user ? (
                                        <div className="p-4 text-center space-y-2.5 bg-black/35 rounded-xl border border-white/[0.06]">
                                            <p className="text-xs text-slate-400">登入會員即可啟用您的專屬推薦碼與推廣網址</p>
                                            <Button size="sm" asChild className="h-8 px-4 text-xs font-bold bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 hover:brightness-105 text-slate-950">
                                                <Link href="/login">前往登入</Link>
                                            </Button>
                                        </div>
                                    ) : currentInviteCode ? (
                                        <div className="space-y-2.5">
                                            <div className="p-3 sm:p-3.5 rounded-xl bg-black/40 border border-amber-300/30 flex items-center justify-between gap-2">
                                                <div className="min-w-0">
                                                    <span className="text-[9px] text-slate-500 uppercase font-mono tracking-wider block">REFERRAL CODE</span>
                                                    <span className="text-xl sm:text-2xl font-bold font-mono tracking-wider text-amber-300 truncate block">
                                                        {currentInviteCode}
                                                    </span>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    onClick={handleCopyReferralCode}
                                                    className={cn(
                                                        "h-8 px-3 text-xs font-bold shrink-0 transition-all cursor-pointer",
                                                        copiedReferralCode
                                                            ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                                                            : "bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 hover:brightness-105 text-slate-950"
                                                    )}
                                                >
                                                    {copiedReferralCode ? (
                                                        <>
                                                            <Check className="w-3.5 h-3.5 mr-1" /> 已複製
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="w-3.5 h-3.5 mr-1" /> 複製代碼
                                                        </>
                                                    )}
                                                </Button>
                                            </div>

                                            {showCustomReferralInput && (
                                                <div className="p-3 rounded-xl bg-black/35 border border-white/[0.08] space-y-2 animate-in fade-in duration-200">
                                                    <label className="text-[11px] font-medium text-slate-300 block">自訂個人推薦碼 (4-12 位英數字)</label>
                                                    <div className="flex gap-2">
                                                        <Input
                                                            value={customReferralInput}
                                                            onChange={e => setCustomReferralInput(e.target.value.toUpperCase())}
                                                            placeholder="如：VIPCARD88"
                                                            className="h-8 bg-black/50 border-white/[0.1] font-mono text-white text-xs uppercase focus-visible:border-amber-300/50"
                                                            maxLength={12}
                                                        />
                                                        <Button
                                                            size="sm"
                                                            onClick={() => handleGenerateReferralCode(customReferralInput)}
                                                            disabled={isSavingCustomReferral || customReferralInput.length < 4}
                                                            className="h-8 px-3 bg-amber-300 hover:bg-amber-200 text-slate-950 font-bold text-xs cursor-pointer"
                                                        >
                                                            {isSavingCustomReferral ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '儲存'}
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => setShowCustomReferralInput(false)}
                                                            className="h-8 px-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                                                        >
                                                            取消
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}

                                            {/* 一鍵專屬推薦網址 */}
                                            <div className="space-y-1 pt-1">
                                                <label className="text-[11px] text-slate-400 block font-medium">專屬好友邀請連結（點擊自動帶入推薦碼）</label>
                                                <div className="flex items-center gap-1.5">
                                                    <Input
                                                        readOnly
                                                        value={inviteLink}
                                                        className="h-8 bg-black/40 border-white/[0.08] text-amber-200/90 font-mono text-xs select-all truncate"
                                                    />
                                                    <Button
                                                        size="sm"
                                                        onClick={handleCopyReferralLink}
                                                        className={cn(
                                                            "h-8 px-3 text-xs font-semibold shrink-0 transition-colors cursor-pointer",
                                                            copiedReferralLink
                                                                ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                                                                : "bg-white/[0.08] hover:bg-white/[0.14] text-slate-100 border border-white/[0.12]"
                                                        )}
                                                    >
                                                        {copiedReferralLink ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1 text-amber-300" />}
                                                        {copiedReferralLink ? '已複製' : '複製連結'}
                                                    </Button>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="text-center py-4 space-y-2.5 bg-black/35 rounded-xl border border-white/[0.06]">
                                            <p className="text-xs text-slate-300">
                                                {isProfileVerifiedForReferral
                                                    ? '您尚未啟用專屬會員推薦碼'
                                                    : '請先填寫真實姓名與聯絡電話，即可免費啟用專屬推薦碼'}
                                            </p>
                                            {isProfileVerifiedForReferral ? (
                                                <Button
                                                    size="sm"
                                                    onClick={() => handleGenerateReferralCode()}
                                                    disabled={isGeneratingReferralCode}
                                                    className="h-9 px-5 rounded-lg font-bold text-xs bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 hover:brightness-105 text-slate-950 cursor-pointer active:scale-95 transition-all"
                                                >
                                                    {isGeneratingReferralCode ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Sparkles className="w-3.5 h-3.5 mr-1.5" />}
                                                    立即免費啟用推薦碼
                                                </Button>
                                            ) : (
                                                <Button
                                                    size="sm"
                                                    asChild
                                                    onClick={() => onOpenChange(false)}
                                                    className="h-9 px-5 rounded-lg font-bold text-xs bg-white/[0.08] hover:bg-white/[0.14] text-[#FDE68A] border border-amber-300/35"
                                                >
                                                    <Link href="/profile">前往會員中心填寫資料 &rarr;</Link>
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* 綁定好友推薦碼卡片 */}
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                                            <UserPlus className="w-4 h-4 text-amber-300" />
                                            <span>綁定好友推薦碼（迎新加碼禮）</span>
                                        </div>
                                        {userProfile?.referredBy && (
                                            <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 text-[10px]">
                                                已完成綁定
                                            </Badge>
                                        )}
                                    </div>

                                    {userProfile?.referredBy ? (
                                        <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-400/25 flex items-center justify-between text-xs text-slate-300">
                                            <div className="flex items-center gap-2">
                                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                                <span>已綁定好友推薦碼：<strong className="font-mono text-emerald-300">{userProfile.referredBy}</strong></span>
                                            </div>
                                            <span className="text-[11px] text-slate-400">迎新禮已入帳</span>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            <p className="text-[11px] text-slate-400">
                                                輸入好友提供的專屬推薦碼，立即額外獲得 +{bonusForReferee} 紅利 P+ 及 {ticketsForReferee} 張免費抽卡券
                                            </p>
                                            <div className="flex gap-2">
                                                <Input
                                                    placeholder={isProfileVerifiedForReferral ? '輸入好友推薦碼 (4-12 碼)' : '請先至會員中心補齊姓名與電話'}
                                                    value={friendReferralInput}
                                                    disabled={!user || !isProfileVerifiedForReferral}
                                                    onChange={e => setFriendReferralInput(e.target.value.toUpperCase())}
                                                    onKeyDown={e => e.key === 'Enter' && isProfileVerifiedForReferral && handleApplyFriendReferral()}
                                                    className="h-9 bg-black/40 border-white/[0.1] text-white font-mono uppercase text-xs rounded-lg focus-visible:border-amber-300/50 disabled:opacity-50"
                                                />
                                                <Button
                                                    size="sm"
                                                    disabled={isApplyingReferral || !friendReferralInput.trim() || !user || !isProfileVerifiedForReferral}
                                                    onClick={() => handleApplyFriendReferral()}
                                                    className="h-9 px-4 rounded-lg text-xs font-bold bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 hover:brightness-105 text-slate-950 shrink-0 cursor-pointer active:scale-95 disabled:opacity-50"
                                                >
                                                    {isApplyingReferral ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '確認綁定'}
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* 推薦好友名單明細 */}
                                {user && (
                                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-white flex items-center gap-1.5">
                                                <Users className="w-3.5 h-3.5 text-amber-300" />
                                                <span>我推薦的好友 ({myReferralLogs?.length || 0} 位)</span>
                                            </span>
                                            <span className="text-[11px] text-slate-400">最新推薦明細</span>
                                        </div>

                                        {isLoadingLogs ? (
                                            <div className="py-4 text-center text-xs text-slate-400">
                                                <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1 text-amber-300" />
                                                載入推薦紀錄中...
                                            </div>
                                        ) : myReferralLogs && myReferralLogs.length > 0 ? (
                                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                                {myReferralLogs.map((log: any) => (
                                                    <div key={log.id} className="p-2.5 rounded-lg bg-black/35 border border-white/[0.06] flex items-center justify-between text-xs">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <div className="w-5 h-5 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 text-[10px] font-bold flex items-center justify-center shrink-0">
                                                                {(log.newUserName || '友').charAt(0)}
                                                            </div>
                                                            <span className="font-semibold text-white truncate text-[11px]">{log.newUserName || '新會員'}</span>
                                                        </div>
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <Badge className="bg-amber-400/15 text-amber-200 border border-amber-300/30 text-[9px] font-mono">
                                                                +{log.referrerBonusGiven || bonusForReferrer} P+
                                                            </Badge>
                                                            <span className="text-[10px] text-slate-500 font-mono">
                                                                {log.createdAt?.seconds 
                                                                    ? format(new Date(log.createdAt.seconds * 1000), 'MM/dd')
                                                                    : '剛剛'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="text-center py-3 text-[11px] text-slate-500">
                                                尚未有好友透過您的代碼註冊，快複製推薦碼邀請好友吧！
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* 邀請好友活動規則與注意事項 */}
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
                                        <ShieldCheck className="w-4 h-4 shrink-0 text-[#FDE68A]" />
                                        <span>邀請好友活動規則與注意事項</span>
                                    </div>
                                    <ol className="space-y-1.5 text-[11px] text-slate-300 leading-relaxed list-decimal pl-4 marker:text-amber-300/80 marker:font-mono">
                                        <li>
                                            <strong className="text-white">完成基本資料門檻：</strong>
                                            推薦人與受邀好友皆須先至「會員中心」填寫<strong className="text-amber-200">真實姓名</strong>與<strong className="text-amber-200">聯絡電話</strong>，方可啟用專屬推薦碼或綁定領取獎勵。
                                        </li>
                                        <li>
                                            <strong className="text-white">雙方獎勵即時發放：</strong>
                                            好友輸入並成功綁定您的推薦碼後，好友立得 <span className="text-[#FDE68A] font-semibold tabular-nums">+{bonusForReferee} 紅利 P+</span>{ticketsForReferee > 0 ? <> 與 <span className="text-[#FDE68A] font-semibold tabular-nums">{ticketsForReferee} 張免費抽卡券</span></> : null}，您同步獲得 <span className="text-[#FDE68A] font-semibold tabular-nums">+{bonusForReferrer} 紅利 P+</span>，邀請人數無上限。
                                        </li>
                                        <li>
                                            <strong className="text-white">限領乙次與防刷規範：</strong>
                                            每位會員僅限綁定乙組推薦碼，<strong className="text-white">每組手機號碼僅限領取乙次迎新獎勵</strong>，且不可填寫本人推薦碼。
                                        </li>
                                        <li>
                                            <strong className="text-white">公平稽核聲明：</strong>
                                            若經系統偵測以不實資料或異常多帳號重複套利，平台保留取消獎勵與停權之權利。
                                        </li>
                                    </ol>
                                </div>
                            </div>
                            );
                        })()}

                        {/* 3. 領取紀錄 */}
                        {selectedTab === 'history' && (
                            <div className="space-y-3">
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
                                                    <div className="space-y-0.5 min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="font-semibold text-white text-xs truncate">{item.title}</span>
                                                            {item.code && (
                                                                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-white/[0.06] text-slate-300 border border-white/[0.08]">
                                                                    {item.code}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                                                            <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                                                            <span className="truncate">{item.claimedAt}</span>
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

                    <DialogFooter className="p-3 sm:p-4 border-t border-slate-800/80 shrink-0 bg-[#0c101a] !flex-row flex-row items-center justify-between">
                        <span className="text-[11px] text-slate-500">每個代碼限領取乙次</span>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onOpenChange(false)}
                            className="text-xs text-slate-400 hover:text-white h-8 px-3 rounded-lg"
                        >
                            關閉
                        </Button>
                    </DialogFooter>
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
                        已成功為您增加免費體驗次數
                    </DialogDescription>

                    {lastClaimedReward && (
                        <div className="p-3 my-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1 text-left">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-white">{lastClaimedReward.label}</span>
                                <span className="text-xs font-bold text-amber-400">+{lastClaimedReward.freePlays} 次</span>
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
