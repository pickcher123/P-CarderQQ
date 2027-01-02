'use client';

import { useState,useMemo,useEffect } from "react";
import { useSystemConfig } from "@/components/providers/system-config-provider";
import { useUserProfile } from "@/components/providers/user-profile-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CheckCircle2,
  Loader2,
  Lock,
  Crown,
  Sparkles,
  Truck,
  ListOrdered,
  Ticket,
  User as UserIcon,
  History,
  AlertCircle,
  Copy,
  Check,
  Mail,
  RotateCcw
} from 'lucide-react';
import { PPlusIcon,DiamondIcon } from "@/components/icons";
import dynamic from "next/dynamic";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useUser,useFirestore,useMemoFirebase,useRequest } from "@/firebase";
import { doc,collection,query,where,limit,updateDoc } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { MemberLevelCrown } from "@/components/member-level-crown";
import type { UserProfile } from "@/types/user-profile";
import { cn,toSafeDate } from "@/lib/utils";
import { extractMemberCode } from "@/lib/member-number";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Tabs,TabsContent,TabsList,TabsTrigger } from "@/components/ui/tabs";
import type { ProfileTransaction as Transaction } from '@/components/profile/TransactionsTab';

const PromoRedeemModal = dynamic(
    () => import('@/components/events/PromoRedeemModal').then((m) => m.PromoRedeemModal),
    { ssr: false }
);
const InteractiveHonorAtlas = dynamic(
    () => import("@/components/interactive-honor-atlas").then((m) => m.InteractiveHonorAtlas),
    { ssr: false }
);
const LeaderboardDialog = dynamic(
    () => import('@/components/profile/LeaderboardDialog').then((m) => m.LeaderboardDialog),
    { ssr: false }
);
const ShippingOrdersTab = dynamic(
    () => import('@/components/profile/ShippingOrdersTab').then((m) => m.ShippingOrdersTab),
    { ssr: false }
);
const TransactionsTab = dynamic(
    () => import('@/components/profile/TransactionsTab').then((m) => m.TransactionsTab),
    { ssr: false }
);


// 依 UID 隔離的模組級記憶體快取：切換分頁回到會員中心時 0ms 秒開，不顯示整頁轉圈
const cachedProfileByUid = new Map<string, UserProfile>();
const cachedProfileTransactionsByUid = new Map<string, Transaction[]>();

export default function UnifiedMemberCenterPage() {
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
    const router = useRouter();
    const { toast } = useToast();
    const [isMounted, setIsMounted] = useState(false);
    const [redeemModalTab, setRedeemModalTab] = useState<'redeem' | 'vip' | null>(null);
    const [activeTab, setActiveTab] = useState<string>('vip');
    
    useEffect(() => {
        setIsMounted(true);
        if (typeof window !== 'undefined') {
            const tabParam = new URLSearchParams(window.location.search).get('tab');
            if (tabParam && ['vip', 'profile', 'transactions', 'shipping'].includes(tabParam)) {
                setActiveTab(tabParam);
            }
        }
    }, []);

    // 複用全站唯一 UserProfileProvider，零額外重複 onSnapshot
    const { userProfile: liveUserProfile, isProfileLoading: isProfileLoadingRaw, profileError } = useUserProfile();
    const userProfileRef = useMemoFirebase(() => (firestore && user?.uid) ? doc(firestore, "users", user.uid) : null, [firestore, user?.uid]);
    const userProfile = useMemo(() => {
        if (!user?.uid) return null;
        if (liveUserProfile) {
            cachedProfileByUid.set(user.uid, liveUserProfile);
            return liveUserProfile;
        }
        return cachedProfileByUid.get(user.uid) ?? null;
    }, [liveUserProfile, user?.uid]);
    const isProfileLoading = isProfileLoadingRaw && userProfile === null;

    const { isAdmin: isHookAdmin, isSuperAdmin } = useIsAdmin();
    const isUserAdmin = Boolean(isHookAdmin || isSuperAdmin || userProfile?.role?.toLowerCase() === 'admin' || userProfile?.isAdmin === true);

    const { systemConfig } = useSystemConfig();

    // 交易紀錄改為「切換到交易分頁時才進行單次讀取 useRequest」，不預先開啟長駐監聽，且徹底移除未使用的 userCards 整庫監聽
    const txQuery = useMemoFirebase(
        () => (firestore && user?.uid && isMounted && activeTab === 'transactions')
            ? query(collection(firestore, 'transactions'), where('userId', '==', user.uid), limit(200))
            : null,
        [firestore, user?.uid, isMounted, activeTab]
    );
    const { data: liveTransactions, isLoading: isTxLoadingRaw } = useRequest<Transaction[]>(txQuery);
    const allTransactions = useMemo(() => {
        if (!user?.uid) return null;
        if (liveTransactions) {
            cachedProfileTransactionsByUid.set(user.uid, liveTransactions);
            return liveTransactions;
        }
        return cachedProfileTransactionsByUid.get(user.uid) ?? null;
    }, [liveTransactions, user?.uid]);
    const isTxLoading = isTxLoadingRaw && allTransactions === null;
    
    const [username, setUsername] = useState('');
    const [realName, setRealName] = useState('');
    const [phone, setPhone] = useState('');
    const [address, setAddress] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [isCopiedMemberNo, setIsCopiedMemberNo] = useState(false);

    useEffect(() => {
        if (userProfile) {
            setUsername(userProfile.username || '');
            setRealName(userProfile.realName || '');
            setPhone(userProfile.phone || '');
            setAddress(userProfile.address || ''); 
        }
    }, [userProfile]);

    useEffect(() => {
        if (isMounted && !isUserLoading && !user) router.push('/login');
    }, [isMounted, isUserLoading, user, router]);

    const daysJoined = useMemo(() => {
        if (!userProfile?.createdAt) return 0;
        const createdDate = toSafeDate(userProfile.createdAt);
        if (!createdDate) return 0;
        const diffTime = Math.abs(Date.now() - createdDate.getTime());
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }, [userProfile?.createdAt]);

    const leaderboardCurrentUser = useMemo(() => {
        if (!userProfile) return undefined;
        return {
            id: userProfile.id,
            username: userProfile.username || '收藏家',
            userLevel: userProfile.userLevel || '新手收藏家',
            totalSpent: Number(userProfile.totalSpent || 0),
            claimedCount: 0,
        };
    }, [userProfile]);

    const handleSaveChanges = async () => {
        if (!userProfileRef || !userProfile || !firestore || !user || isSaving) return;
        
        const trimmedUsername = username.trim();
        if (trimmedUsername.length < 2 || trimmedUsername.length > 12) {
            toast({ variant: "destructive", title: "修改失敗", description: "會員名稱長度限定為 2 ~ 12 個字。" });
            return;
        }

        setIsSaving(true);
        try {
            const updates: any = { realName, phone, address };
            
            if (trimmedUsername !== userProfile.username) {
                if (userProfile.hasChangedUsername) {
                    toast({ variant: "destructive", title: "修改失敗", description: "會員名稱僅限修改一次。" });
                    return;
                }
                
                // 透過後端 API 檢查名稱是否重複（避免一般會員直讀 users 集合觸發 permission-denied）
                const checkRes = await fetch(
                    `/api/auth/check-username?username=${encodeURIComponent(trimmedUsername)}&excludeUid=${encodeURIComponent(user.uid)}`
                );
                const checkData = await checkRes.json().catch(() => ({ available: true }));
                if (checkData && checkData.available === false) {
                    toast({ variant: "destructive", title: "修改失敗", description: "此會員名稱已被使用。" });
                    return;
                }

                updates.username = trimmedUsername;
                updates.hasChangedUsername = true;
            }

            await updateDoc(userProfileRef, updates);
            toast({ title: "成功", description: "個人資料已更新。" });
        } catch (e) {
            toast({ variant: "destructive", title: "錯誤", description: "儲存失敗，請稍後再試。" });
        } finally {
            setIsSaving(false);
        }
    };

    const memberCodeDisplay = useMemo(() => extractMemberCode(userProfile), [userProfile]);

    const handleCopyMemberNo = () => {
        if (!memberCodeDisplay) return;
        navigator.clipboard.writeText(memberCodeDisplay);
        setIsCopiedMemberNo(true);
        toast({ title: "已複製會員編號", description: memberCodeDisplay });
        setTimeout(() => setIsCopiedMemberNo(false), 2000);
    };

    if (!isMounted || isUserLoading || isProfileLoading) {
        return (
            <div className="container py-32 text-center flex flex-col items-center gap-4">
                <Loader2 className="animate-spin h-10 w-10 text-[#FDE68A]" />
                <p className="font-headline tracking-widest text-xs text-slate-400 animate-pulse">正在載入會員中心...</p>
            </div>
        );
    }

    if (profileError) return <div className="container py-32 text-center text-white">載入資料失敗，請稍後再試。</div>;
    if (!user || !userProfile) return (
        <div className="container py-32 text-center space-y-6 text-white">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center">
                <Lock className="w-7 h-7 text-[#FDE68A]" />
            </div>
            <h2 className="text-2xl font-black font-headline tracking-wide">會員中心</h2>
            <Button size="lg" asChild className="h-11 px-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black">
                <Link href="/login">前往登入</Link>
            </Button>
        </div>
    );

    return (
        <div className="container px-3 sm:px-6 pt-6 sm:pt-9 pb-28 lg:pb-14 max-w-7xl relative text-white space-y-4 sm:space-y-6">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[360px] bg-amber-400/[0.05] blur-[120px] pointer-events-none" />

            {/* 獨立主題標題（與卡展行事曆上下間距一致） */}
            <div className="relative z-10 flex items-center justify-center w-full text-center !mt-0 pt-1 pb-3 sm:pt-1 sm:pb-4">
                <h1 className="font-headline text-[28px] sm:text-4xl font-black tracking-wide leading-tight flex items-center justify-center gap-2">
                    <span className="text-white">會員</span>
                    <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(253,230,138,0.2)]">
                        中心
                    </span>
                </h1>
            </div>

            {/* === 主體版面：手機上下堆疊 / 電腦版左右分欄（左側固定會員側欄 + 右側主控台） === */}
            <div className="relative z-10 flex flex-col gap-4 sm:gap-6 lg:grid lg:grid-cols-[268px_minmax(0,1fr)] lg:gap-6 lg:items-start">
                {/* 左欄：半透曜石星空會員名片 + 電腦版垂直導覽 */}
                <aside className="lg:sticky lg:top-20 rounded-2xl border border-white/[0.1] bg-[#0a0f1c]/75 backdrop-blur-xl shadow-[0_20px_54px_rgba(0,0,0,0.6)] overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/75 to-transparent pointer-events-none z-20" />

                    {/* 1A. 會員身分區 */}
                    <div className="relative p-3.5 sm:p-5 overflow-hidden">
                        <div className="absolute -top-20 -left-12 w-72 h-40 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />

                        <div className="relative z-10 flex flex-col gap-3 sm:gap-4">
                            <div className="flex items-center lg:flex-col lg:items-center lg:text-center gap-3 sm:gap-3.5 min-w-0">
                                <div className="relative shrink-0 scale-95 sm:scale-100 origin-left lg:origin-center">
                                    <MemberLevelCrown level={userProfile.userLevel} size="sm" />
                                </div>
                                <div className="min-w-0 space-y-1.5 lg:w-full">
                                    <div className="flex items-center lg:flex-col gap-2 lg:gap-1.5 flex-wrap lg:justify-center">
                                        <h2 className="text-lg sm:text-xl font-black text-white tracking-tight truncate max-w-full">
                                            {userProfile.username}
                                        </h2>
                                        {memberCodeDisplay && (
                                            <button
                                                type="button"
                                                onClick={handleCopyMemberNo}
                                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/10 [@media(hover:hover)]:hover:bg-amber-400/20 border border-amber-300/35 text-[10.5px] font-bold text-[#FDE68A] transition-colors cursor-pointer shrink-0"
                                                title="點擊複製永久會員編號"
                                            >
                                                <span className="text-amber-200/75 font-semibold">會員編號</span>
                                                <span className="font-mono tabular-nums">{memberCodeDisplay}</span>
                                                {isCopiedMemberNo ? (
                                                    <Check className="w-3 h-3 text-emerald-400" />
                                                ) : (
                                                    <Copy className="w-2.5 h-2.5 opacity-75" />
                                                )}
                                            </button>
                                        )}
                                    </div>
                                    {daysJoined > 0 && (
                                        <div className="flex items-center lg:justify-center text-[11px] text-slate-400">
                                            <span className="tabular-nums">加入第 {daysJoined} 天</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 手機／平板端快捷操作列（電腦版移至下方分欄按鈕區） */}
                            <div className="grid grid-cols-3 gap-1.5 w-full md:flex md:items-center md:gap-2 lg:hidden shrink-0">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setRedeemModalTab('redeem')}
                                    className="w-full md:w-auto h-8 sm:h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-[#FDE68A] hover:text-amber-200 bg-amber-400/[0.08] hover:bg-amber-400/[0.15] border border-amber-300/35 hover:border-amber-300/60 rounded-xl transition-colors cursor-pointer whitespace-nowrap justify-center"
                                    title="兌換活動代碼"
                                >
                                    <Ticket className="w-3.5 h-3.5 text-[#FDE68A] mr-1 shrink-0" />
                                    <span>兌換碼</span>
                                </Button>

                                <LeaderboardDialog
                                    currentUser={leaderboardCurrentUser}
                                    isUserAdmin={isUserAdmin}
                                >
                                    <Button size="sm" variant="ghost" className="w-full md:w-auto h-8 sm:h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-slate-200 hover:text-[#FDE68A] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] hover:border-amber-300/40 rounded-xl transition-colors cursor-pointer whitespace-nowrap justify-center" title="消費實力排行榜">
                                        <ListOrdered className="w-3.5 h-3.5 text-[#FDE68A] mr-1 shrink-0" />
                                        <span>排行榜</span>
                                    </Button>
                                </LeaderboardDialog>

                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setActiveTab('vip')}
                                    className={cn(
                                        "md:hidden w-full h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-bold rounded-xl border transition-all cursor-pointer whitespace-nowrap justify-center",
                                        activeTab === 'vip'
                                            ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent font-black shadow-sm"
                                            : "text-slate-200 hover:text-[#FDE68A] bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.09]"
                                    )}
                                >
                                    <Crown className={cn("w-3.5 h-3.5 mr-1 shrink-0", activeTab === 'vip' ? "text-[#120d02]" : "text-[#FDE68A]")} />
                                    <span>VIP 階級</span>
                                </Button>
                            </div>
                        </div>
                    </div>

                    {/* 1B. 電腦版垂直分頁選單 */}
                    <nav aria-label="會員中心分頁" className="hidden lg:flex flex-col gap-1 p-3 border-t border-white/[0.07]">
                        {[
                            { value: 'vip', label: 'VIP 階級', icon: Crown },
                            { value: 'profile', label: '基本資料', icon: UserIcon },
                            { value: 'transactions', label: '帳務紀錄', icon: History },
                            { value: 'shipping', label: '出貨管理', icon: Truck },
                        ].map((item) => {
                            const Icon = item.icon;
                            const isActive = activeTab === item.value;
                            return (
                                <button
                                    key={item.value}
                                    type="button"
                                    onClick={() => setActiveTab(item.value)}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={cn(
                                        'group w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm transition-[transform,background-color,color,box-shadow] duration-150 ease-out-expo active:scale-[0.98] cursor-pointer select-none',
                                        isActive
                                            ? 'bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] font-black shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_6px_18px_rgba(245,158,11,0.22)]'
                                            : 'text-slate-300 font-semibold [@media(hover:hover)]:hover:bg-white/[0.05] [@media(hover:hover)]:hover:text-white'
                                    )}
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Icon
                                            className={cn(
                                                'w-4 h-4 shrink-0 transition-colors',
                                                isActive ? 'text-[#120d02]' : 'text-amber-300/80 [@media(hover:hover)]:group-hover:text-[#FDE68A]'
                                            )}
                                        />
                                        <span>{item.label}</span>
                                    </span>
                                    {isActive && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#120d02]/70 shrink-0" />
                                    )}
                                </button>
                            );
                        })}
                    </nav>

                    {/* 1C. 電腦版快捷操作（兌換碼＋排行榜） */}
                    <div className="hidden lg:grid grid-cols-2 gap-2 p-3 border-t border-white/[0.07] bg-black/25">
                        <Button
                            type="button"
                            size="sm"
                            variant="glass"
                            onClick={() => setRedeemModalTab('redeem')}
                            className="h-9 px-2.5 text-xs font-bold text-[#FDE68A] border-amber-300/30 bg-amber-400/[0.07] justify-center"
                            title="兌換活動代碼"
                        >
                            <Ticket className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                            <span>兌換碼</span>
                        </Button>

                        <LeaderboardDialog
                            currentUser={leaderboardCurrentUser}
                            isUserAdmin={isUserAdmin}
                        >
                            <Button
                                size="sm"
                                variant="glass"
                                className="w-full h-9 px-2.5 text-xs font-bold text-slate-200 justify-center"
                                title="消費實力排行榜"
                            >
                                <ListOrdered className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                                <span>排行榜</span>
                            </Button>
                        </LeaderboardDialog>
                    </div>
                </aside>

                {/* 右欄：半透曜石會員功能主控台 */}
                <div className="relative min-w-0 rounded-2xl border border-white/[0.1] bg-[#0a0f1c]/70 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/75 to-transparent pointer-events-none z-20" />

                    <Tabs value={activeTab} onValueChange={setActiveTab} className="relative z-10">
                        {/* 手機／平板端內嵌分頁控制列（電腦版由左側導覽接管，釋放上方垂直空間） */}
                        <div className="lg:hidden bg-black/40 border-b border-amber-300/15 p-2 sm:p-3">
                            <TabsList className="grid w-full grid-cols-3 md:grid-cols-4 bg-black/40 p-1 rounded-xl h-11 sm:h-12 border border-white/[0.07]">
                                <TabsTrigger value="vip" className="hidden md:flex rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all items-center justify-center gap-1.5 cursor-pointer">
                                    <Crown className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                    <span className="truncate">VIP 階級</span>
                                </TabsTrigger>
                                <TabsTrigger value="profile" className="rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                    <UserIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                    <span className="truncate">基本資料</span>
                                </TabsTrigger>
                                <TabsTrigger value="transactions" className="rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                    <History className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                    <span className="truncate">帳務紀錄</span>
                                </TabsTrigger>
                                <TabsTrigger value="shipping" className="rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                    <Truck className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                    <span className="truncate">出貨管理</span>
                                </TabsTrigger>
                            </TabsList>
                        </div>

                    {/* 分頁 1: VIP 榮耀階級圖譜 */}
                    <TabsContent value="vip" className="mt-0 p-4 sm:p-7 animate-in fade-in duration-300">
                        <InteractiveHonorAtlas
                            currentLevel={userProfile.userLevel || '新手收藏家'}
                            totalSpent={userProfile.totalSpent || 0}
                            bonusPoints={userProfile.bonusPoints || 0}
                            diamondBalance={userProfile.points ?? userProfile.diamondBalance ?? 0}
                            username={userProfile.username || '收藏家'}
                            levelBenefits={systemConfig?.levelBenefits}
                            onOpenVipChest={() => setRedeemModalTab('vip')}
                        />
                    </TabsContent>

                    {/* 分頁 2: 個人資料修改 */}
                    <TabsContent value="profile" className="mt-0 animate-in fade-in duration-300">
                        {(() => {
                            const isShippingReady = Boolean(realName.trim() && phone.trim() && address.trim());
                            const isDirty =
                                username !== (userProfile.username || '') ||
                                realName !== (userProfile.realName || '') ||
                                phone !== (userProfile.phone || '') ||
                                address !== (userProfile.address || '');

                            return (
                                <>
                                    <div className="bg-black/25 border-b border-white/[0.07] py-4 px-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-3">
                                            <div className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                                            <div>
                                                <h2 className="text-base sm:text-lg font-bold flex items-center gap-2 text-white">
                                                    <UserIcon className="h-4 w-4 sm:h-5 sm:w-5 text-[#FDE68A]" /> 個人資料與收件設定
                                                </h2>
                                                <p className="text-slate-400 text-xs mt-0.5">
                                                    填妥真實姓名與手機即可直接參加「每日抽獎（每日 Bingo）」免費搶號，於我的卡庫申請實體出貨時也會自動帶入收件資訊。
                                                </p>
                                            </div>
                                        </div>
                                        <span
                                            className={cn(
                                                'inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border self-start sm:self-auto',
                                                isShippingReady
                                                    ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-400'
                                                    : 'bg-amber-400/10 border-amber-300/35 text-[#FDE68A]'
                                            )}
                                        >
                                            {isShippingReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                                            <span>{isShippingReady ? '收件資料已完整' : '尚有收件欄位待補齊'}</span>
                                        </span>
                                    </div>

                                    <div className="p-5 sm:p-7 space-y-6">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between">
                                                    <Label htmlFor="username" className="text-xs font-bold text-slate-300 tracking-wider">會員名稱</Label>
                                                    {userProfile.hasChangedUsername && (
                                                        <span className="text-[10px] text-rose-400 font-bold flex items-center gap-1">
                                                            <AlertCircle className="w-3 h-3" /> 已修改
                                                        </span>
                                                    )}
                                                </div>
                                                <Input 
                                                    id="username" 
                                                    value={username} 
                                                    onChange={(e) => setUsername(e.target.value)} 
                                                    disabled={userProfile.hasChangedUsername}
                                                    className={cn(
                                                        "h-11 bg-black/40 border-white/[0.1] rounded-xl transition-colors font-bold text-white",
                                                        userProfile.hasChangedUsername ? "opacity-50 cursor-not-allowed" : "focus:border-amber-300/60"
                                                    )} 
                                                    placeholder="請輸入 2-12 位會員名稱"
                                                />
                                                {!userProfile.hasChangedUsername ? (
                                                    <p className="text-[11px] text-amber-200/90 font-medium bg-amber-400/[0.08] p-2.5 rounded-xl border border-amber-300/25">
                                                        <Sparkles className="w-3.5 h-3.5 inline mr-1 text-[#FDE68A]" /> 
                                                        注意：會員名稱限修改 <span className="text-[#FDE68A] font-bold">一次</span>，長度限定為 <span className="text-[#FDE68A] font-bold">2 ~ 12</span> 個字。
                                                    </p>
                                                ) : (
                                                    <p className="text-[11px] text-slate-400">您已使用過更名機會。</p>
                                                )}
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="realName" className="text-xs font-bold text-slate-300 tracking-wider">收件姓名 (真實姓名)</Label>
                                                <Input id="realName" value={realName} onChange={(e) => setRealName(e.target.value)} placeholder="用於超商取貨與物流核對身份" className="h-11 bg-black/40 border-white/[0.1] rounded-xl focus:border-amber-300/60 transition-colors text-white" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="phone" className="text-xs font-bold text-slate-300 tracking-wider">聯絡電話</Label>
                                                <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="例如：0912345678" className="h-11 bg-black/40 border-white/[0.1] rounded-xl focus:border-amber-300/60 transition-colors text-white font-mono tabular-nums" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="address" className="text-xs font-bold text-slate-300 tracking-wider">預設收件地址 / 7-11 門市</Label>
                                                <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="例如：7-11 台北門市 或完整寄送地址" className="h-11 bg-black/40 border-white/[0.1] rounded-xl focus:border-amber-300/60 transition-colors text-white" />
                                            </div>
                                        </div>

                                        {/* 綁定登入信箱 */}
                                        <div className="pt-4 border-t border-white/[0.06]">
                                            <div className="p-3.5 bg-black/40 rounded-xl border border-white/[0.08] flex items-center justify-between gap-3 flex-wrap">
                                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                                    <Mail className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                    <span>綁定登入信箱</span>
                                                </div>
                                                <p className="text-xs font-mono text-slate-200 truncate">{user?.email || userProfile.email || '未綁定'}</p>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-3 pt-1">
                                            <Button
                                                onClick={handleSaveChanges}
                                                disabled={isSaving || !isDirty}
                                                className="w-full sm:w-auto h-11 px-8 font-black text-sm rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] active:scale-[0.98] transition-[transform,filter] cursor-pointer disabled:opacity-45"
                                            >
                                                {isSaving ? (
                                                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> 儲存中...</>
                                                ) : (
                                                    <><CheckCircle2 className="mr-2 h-4 w-4" /> 儲存變更內容</>
                                                )}
                                            </Button>

                                            {isDirty && !isSaving && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setUsername(userProfile.username || '');
                                                        setRealName(userProfile.realName || '');
                                                        setPhone(userProfile.phone || '');
                                                        setAddress(userProfile.address || '');
                                                    }}
                                                    className="h-11 px-4 rounded-xl border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-slate-300 cursor-pointer"
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> 還原修改
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </>
                            );
                        })()}
                    </TabsContent>

                    {/* 分頁 4: 交易帳務明細 */}
                    <TabsContent value="transactions" className="mt-0 animate-in fade-in duration-300">
                        <TransactionsTab transactions={allTransactions} isLoading={isTxLoading} />
                    </TabsContent>
                    
                    {/* 分頁 5: 出貨管理查詢 */}
                    <TabsContent value="shipping" className="mt-0 animate-in fade-in duration-300">
                        <ShippingOrdersTab userId={user.uid} />
                    </TabsContent>
                </Tabs>
                </div>
            </div>

            {redeemModalTab && (
                <PromoRedeemModal
                    open={Boolean(redeemModalTab)}
                    onOpenChange={(open) => !open && setRedeemModalTab(null)}
                    initialTab={redeemModalTab}
                />
            )}
        </div>
    );
}
