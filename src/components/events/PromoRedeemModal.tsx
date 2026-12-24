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
    ShieldCheck,
    Disc3,
    Crown
} from 'lucide-react';
import { DailyBingoPanel } from './DailyBingoPanel';
import { VipDailyChestCard } from '@/components/vip-daily-chest-card';
import { DEFAULT_DAILY_BINGO_CONFIG, resolveDailyBingoSchedule } from '@/lib/daily-bingo';
import { getTaiwanDateString } from '@/lib/daily-wheel';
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
import { claimCommunityFreeDraw, claimWelcomeFreeDraw, redeemPromoDrawCode, syncLocalPromoClaimsToFirestore } from '@/lib/promo-draw-service';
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

    const userDocRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'users', user.uid) : null, [firestore, user]);
    const { data: userProfile } = useDoc<UserProfile>(userDocRef);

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

    // 推薦碼已停用，不再訂閱 Firestore referralConfig 與 referralLogs
    const referralConfigRef = useMemoFirebase(() => null, []);
    const { data: referralConfig } = useDoc<any>(referralConfigRef);
    const bonusForReferrer = 0;
    const bonusForReferee = 0;
    const ticketsForReferee = 0;

    const logsQuery = useMemoFirebase(() => null, []);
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

    // 每日簽到狀態與查詢（僅於開啟彈窗且登入時查詢，避免未登入全站觸發 permission-denied）
    const missionsQuery = useMemoFirebase(() => (firestore && user && open) ? query(collection(firestore, 'dailyMissions'), where('type', '==', 'login'), limit(1)) : null, [firestore, user, open]);
    const progressQuery = useMemoFirebase(() => (firestore && user && open) ? collection(firestore, `users/${user.uid}/missionProgress`) : null, [firestore, user, open]);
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

    const todayStr = getTaiwanDateString();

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
            const idToken = await user.getIdToken();
            const res = await fetch('/api/checkin', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
            });
            const data = await res.json().catch(() => ({}));

            if (res.status === 409 || data?.alreadyClaimed) {
                setLocalCheckInDone(true);
                toast({ title: '今日已簽到', description: '您今天已經領取過簽到獎勵囉！' });
                return;
            }
            if (!res.ok) {
                throw new Error(data?.error || '簽到失敗，請稍後再試');
            }

            const grantedPoints = Number(data?.rewardPoints || rewardPoints);
            const appliedMultiplier = Number(data?.bonusMultiplier || bonusMultiplier);

            setLocalCheckInDone(true);
            confetti({
                particleCount: 70,
                spread: 80,
                origin: { y: 0.6 }
            });

            toast({
                title: '🎉 簽到成功！',
                description: `恭喜獲得 +${grantedPoints} 紅利 P+ 點數！${appliedMultiplier > 1 ? `（含 ${appliedMultiplier}X 活動加倍）` : ''}`,
            });

            if (refetchProgress) refetchProgress();
        } catch (e: any) {
            toast({ variant: 'destructive', title: '簽到失敗', description: e.message || '請稍後再試' });
        } finally {
            setIsCheckingIn(false);
        }
    }, [user, firestore, hasClaimedCheckInToday, rewardPoints, bonusMultiplier, refetchProgress, toast]);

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

            confetti({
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
            // 若後台無此優惠碼（404），自動嘗試識別是否為好友會員推薦碼
            if (err?.notFound && !userProfile?.referredBy && !userProfile?.invitedBy) {
                const applied = await handleApplyFriendReferral(targetCode);
                if (applied) {
                    setInputCode('');
                    return;
                }
            }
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
            confetti({ particleCount: 50, spread: 60, origin: { y: 0.7 } });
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
    }, [hasClaimedCheckInToday, todayStr, rewardPoints, isStarterClaimed, isCommunityClaimed, claimedHistory, userProfile?.claimedPromoCodes, userProfile?.referredBy, bonusForReferee]);

    const showCheckInCard = !hasClaimedCheckInToday;
    const showStarterCard = !isStarterClaimed;
    const showCommunityCard = !isCommunityClaimed;
    const areAllRegularRewardsClaimed = !showStarterCard && !showCommunityCard;

    const isRedeemMode = initialTab === 'redeem' || initialTab === 'history';

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent
                    className={cn(
                        "w-[calc(100vw-16px)] sm:w-full h-auto max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 rounded-2xl shadow-[0_28px_80px_rgba(0,0,0,0.9)] text-slate-100",
                        isRedeemMode ? "sm:max-w-lg" : "sm:max-w-3xl"
                    )}
                >
                    {/* 頂部香檳金光線邊條與四角精雕角標 */}
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-30" />
                    <div className="absolute inset-x-8 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-30" />
                    <span className="absolute top-2 left-2 w-3 h-3 border-t border-l border-amber-300/50 rounded-tl-[3px] pointer-events-none z-30" aria-hidden="true" />
                    <span className="absolute top-2 right-2 w-3 h-3 border-t border-r border-amber-300/50 rounded-tr-[3px] pointer-events-none z-30" aria-hidden="true" />
                    <span className="absolute bottom-2 left-2 w-3 h-3 border-b border-l border-amber-300/35 rounded-bl-[3px] pointer-events-none z-30" aria-hidden="true" />
                    <span className="absolute bottom-2 right-2 w-3 h-3 border-b border-r border-amber-300/35 rounded-br-[3px] pointer-events-none z-30" aria-hidden="true" />

                    {/* 1. 頂部標題艙 */}
                    <DialogHeader className="relative px-4 sm:px-5 pt-4 pb-3 border-b border-amber-300/15 shrink-0 pr-12 text-left overflow-hidden">
                        <div className="absolute -top-12 -left-8 w-64 h-28 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
                        <div className="relative z-10 flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/40 shadow-[inset_0_1px_0_rgba(253,230,138,0.3)] flex items-center justify-center shrink-0">
                                {isRedeemMode ? (
                                    <KeyRound className="w-5 h-5 text-[#FDE68A]" />
                                ) : (
                                    <Gift className="w-5 h-5 text-[#FDE68A]" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <DialogTitle className="text-base sm:text-lg font-black tracking-wide flex items-center gap-2">
                                    <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                        {isRedeemMode ? '兌換碼中心' : '每日抽獎'}
                                    </span>
                                    {!isRedeemMode && (
                                        <span className="rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                                            Bingo · VIP 寶箱
                                        </span>
                                    )}
                                </DialogTitle>
                                <DialogDescription className="sr-only">
                                    {isRedeemMode ? '活動優惠代碼兌換中心' : '每日抽獎中心，包含每日 Bingo 免費搶號與 VIP 每日專屬寶箱'}
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    {/* 1.5 每日抽獎雙區塊切換列（每日 Bingo / VIP 寶箱） */}
                    {!isRedeemMode && (
                        <div className="px-3.5 sm:px-5 pt-3 pb-2.5 border-b border-white/[0.07] bg-black/35 shrink-0">
                            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/50 border border-white/[0.08]">
                                <button
                                    type="button"
                                    onClick={() => setDailySection('bingo')}
                                    className={cn(
                                        'h-10 rounded-lg text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 cursor-pointer',
                                        dailySection === 'bingo'
                                            ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_14px_rgba(251,191,36,0.28)]'
                                            : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                                    )}
                                >
                                    <Ticket className="w-4 h-4 shrink-0" />
                                    <span>每日 Bingo</span>
                                    <span
                                        className={cn(
                                            'hidden sm:inline-flex text-[10px] font-bold px-1.5 py-0.5 rounded-full',
                                            dailySection === 'bingo'
                                                ? 'bg-black/15 text-[#120d02]'
                                                : 'bg-amber-400/15 text-[#FDE68A]'
                                        )}
                                    >
                                        免費抽鑽
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDailySection('vip-chest')}
                                    className={cn(
                                        'h-10 rounded-lg text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 cursor-pointer',
                                        dailySection === 'vip-chest'
                                            ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_14px_rgba(251,191,36,0.28)]'
                                            : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                                    )}
                                >
                                    <Crown className="w-4 h-4 shrink-0" />
                                    <span>VIP 寶箱</span>
                                    <span
                                        className={cn(
                                            'hidden sm:inline-flex text-[10px] font-bold px-1.5 py-0.5 rounded-full',
                                            dailySection === 'vip-chest'
                                                ? 'bg-black/15 text-[#120d02]'
                                                : 'bg-amber-400/15 text-[#FDE68A]'
                                        )}
                                    >
                                        每日開箱
                                    </span>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* 2. 內容展艙 */}
                    <div className="flex-1 p-3.5 sm:p-5 space-y-4 overflow-y-auto overscroll-contain bg-[radial-gradient(ellipse_75%_35%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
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
                                        {/* 每日簽到已由「每日轉盤」取代 */}
                                        {false && showCheckInCard && (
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
                                                            <span>今日尚未簽到</span>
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
                                            placeholder="請輸入活動兌換碼或好友推薦碼"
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

                    <DialogFooter className="p-3 sm:p-4 border-t border-slate-800/80 shrink-0 bg-[#0c101a] !flex-row flex-row items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] text-slate-400 truncate">
                                {isRedeemMode
                                    ? '每個代碼限領取乙次'
                                    : dailySection === 'vip-chest'
                                    ? '每日 00:00 重置・近 5 天累計儲值達標免費開箱'
                                    : '每晚 22:00 開放搶號・每晚 21:00 開獎'}
                            </span>
                            {!isRedeemMode && dailySection === 'bingo' && (() => {
                                const activeBingoRound = resolveDailyBingoSchedule(DEFAULT_DAILY_BINGO_CONFIG).roundDateStr;
                                const pickedToday = (userProfile as any)?.lastDailyBingoDate === activeBingoRound;
                                const myNum = (userProfile as any)?.lastDailyBingoNumber;
                                return (
                                    <span
                                        className={cn(
                                            'text-[10px] font-black px-2 py-0.5 rounded-full border shrink-0 tabular-nums',
                                            pickedToday
                                                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                                : 'bg-amber-400/15 border-amber-300/40 text-[#FDE68A]'
                                        )}
                                    >
                                        {pickedToday ? (myNum ? `已選 #${myNum}` : '今日已選號') : '今日可選號'}
                                    </span>
                                );
                            })()}
                        </div>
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
