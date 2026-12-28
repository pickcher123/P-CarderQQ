'use client';

import React, { useState, useEffect } from 'react';
import { useFirestore, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { doc } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { Gift, Truck, Loader2, Package, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SafeImage } from '@/components/safe-image';
import { useToast } from '@/hooks/use-toast';
import type { UserProfile } from '@/types/user-profile';

export interface WonPrizeClaim {
    id: string;
    userId: string;
    itemId: string;
    itemName: string;
    itemImageUrl: string;
    pointsValue: number;
    winningSpot: number;
    selectedNumbers: number[];
    status: 'unclaimed' | 'claimed';
    wonAt?: any;
}

const PRIZE_PICKUP_ADDRESS = '台北市中山區林森北路50號3樓之4';

export function ClaimWonPrizeDialog({
    claim,
    children,
    onClaimed,
}: {
    claim: WonPrizeClaim;
    children: React.ReactNode;
    onClaimed?: () => void;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const { user } = useUser();
    const firestore = useFirestore();
    const { toast } = useToast();

    const userProfileRef = useMemoFirebase(
        () => (firestore && user && isOpen) ? doc(firestore, 'users', user.uid) : null,
        [firestore, user, isOpen]
    );
    const { data: userProfile } = useDoc<UserProfile>(userProfileRef);

    const [shippingMethod, setShippingMethod] = useState<'7-11' | '郵寄' | '面交自取'>('7-11');
    const [realName, setRealName] = useState('');
    const [phone, setPhone] = useState('');
    const [address, setAddress] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (userProfile) {
            setRealName(prev => prev || userProfile.realName || userProfile.username || '');
            setPhone(prev => prev || userProfile.phone || '');
            setAddress(prev => prev || userProfile.address || '');
        }
    }, [userProfile]);

    const handleClaim = async () => {
        if (!user) return;
        const finalAddress = shippingMethod === '面交自取'
            ? `${PRIZE_PICKUP_ADDRESS} (自取)`
            : address.trim();

        if (!realName.trim() || !phone.trim() || !finalAddress) {
            toast({ variant: 'destructive', title: '請填寫完整收件資訊' });
            return;
        }
        setIsSubmitting(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/shipping/claim-prize', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    claimId: claim.id,
                    name: realName.trim(),
                    phone: phone.trim(),
                    address: finalAddress,
                    shippingMethod,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data?.error || '提交失敗，請稍後重試。');
            }

            toast({ title: '📦 兌換申請已送出！', description: `「${claim.itemName}」已建立免運出貨單，可至會員中心追蹤進度。` });
            setIsOpen(false);
            if (onClaimed) onClaimed();
        } catch (err: any) {
            toast({ variant: 'destructive', title: '提交失敗', description: err?.message });
        } finally {
            setIsSubmitting(false);
        }
    };

    const addressLabel =
        shippingMethod === '7-11'
            ? '7-11 門市名稱或店號'
            : shippingMethod === '郵寄'
                ? '詳細收件地址'
                : '自取門市資訊';

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-2xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-white/[0.1] border-t-amber-300/65 text-white p-4 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
                <div className="w-full min-w-0 space-y-4">
                    <div className="flex items-center gap-2.5 pr-8 min-w-0">
                        <div className="w-[3px] h-6 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                        <DialogTitle className="text-base sm:text-lg font-black text-white flex items-center gap-2 min-w-0 leading-snug">
                            <Gift className="w-5 h-5 text-[#FDE68A] shrink-0" />
                            <span className="truncate">兌換實體獎品（免運寄送）</span>
                        </DialogTitle>
                    </div>

                    <div className="w-full min-w-0 flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] overflow-hidden">
                        <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-black/50 border border-white/[0.08]">
                            <SafeImage src={claim.itemImageUrl} alt={claim.itemName} fill className="object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="font-bold text-sm text-white line-clamp-2 break-words leading-snug">{claim.itemName}</p>
                            <p className="text-xs text-emerald-400 font-bold mt-1 tabular-nums">
                                命運轉盤 #{claim.winningSpot} 中獎 · 免運兌換
                            </p>
                        </div>
                    </div>

                    {/* 配送方式選擇 */}
                    <div className="grid grid-cols-3 gap-2 w-full min-w-0">
                        <button
                            type="button"
                            onClick={() => setShippingMethod('7-11')}
                            className={cn(
                                'min-w-0 px-1.5 py-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-colors cursor-pointer',
                                shippingMethod === '7-11'
                                    ? 'bg-gradient-to-b from-amber-400/[0.14] to-amber-400/[0.04] border-amber-300/55 text-[#FDE68A]'
                                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.05] hover:text-white'
                            )}
                        >
                            <Package className={cn('w-4 h-4 shrink-0', shippingMethod === '7-11' ? 'text-[#FDE68A]' : 'text-slate-400')} />
                            <span className="text-[11px] font-bold truncate max-w-full">7-11 超商</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setShippingMethod('郵寄')}
                            className={cn(
                                'min-w-0 px-1.5 py-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-colors cursor-pointer',
                                shippingMethod === '郵寄'
                                    ? 'bg-gradient-to-b from-amber-400/[0.14] to-amber-400/[0.04] border-amber-300/55 text-[#FDE68A]'
                                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.05] hover:text-white'
                            )}
                        >
                            <Truck className={cn('w-4 h-4 shrink-0', shippingMethod === '郵寄' ? 'text-[#FDE68A]' : 'text-slate-400')} />
                            <span className="text-[11px] font-bold truncate max-w-full">掛號郵寄</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setShippingMethod('面交自取')}
                            className={cn(
                                'min-w-0 px-1.5 py-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-colors cursor-pointer',
                                shippingMethod === '面交自取'
                                    ? 'bg-gradient-to-b from-amber-400/[0.14] to-amber-400/[0.04] border-amber-300/55 text-[#FDE68A]'
                                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.05] hover:text-white'
                            )}
                        >
                            <MapPin className={cn('w-4 h-4 shrink-0', shippingMethod === '面交自取' ? 'text-[#FDE68A]' : 'text-slate-400')} />
                            <span className="text-[11px] font-bold truncate max-w-full">門市自取</span>
                        </button>
                    </div>

                    <div className="space-y-2.5 w-full min-w-0">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full min-w-0">
                            <Input
                                value={realName}
                                onChange={e => setRealName(e.target.value)}
                                placeholder="收件人真實姓名"
                                className="w-full min-w-0 bg-black/40 border-white/[0.1] focus:border-amber-300/60 rounded-xl h-11 text-[16px] sm:text-sm text-white"
                            />
                            <Input
                                value={phone}
                                onChange={e => setPhone(e.target.value)}
                                placeholder="聯絡手機 (09xx...)"
                                className="w-full min-w-0 bg-black/40 border-white/[0.1] focus:border-amber-300/60 rounded-xl h-11 text-[16px] sm:text-sm text-white"
                            />
                        </div>
                        {shippingMethod === '面交自取' ? (
                            <div className="w-full min-w-0 p-3 rounded-xl bg-amber-400/[0.08] border border-amber-300/30 text-xs text-amber-100 space-y-1">
                                <p className="font-bold flex items-start gap-1.5 break-words">
                                    <MapPin className="w-3.5 h-3.5 text-[#FDE68A] shrink-0 mt-0.5" />
                                    <span className="min-w-0 break-words">{PRIZE_PICKUP_ADDRESS}</span>
                                </p>
                                <p className="text-[11px] text-slate-400">
                                    提交後請聯繫官方 LINE 客服預約取件時段。
                                </p>
                            </div>
                        ) : (
                            <Input
                                value={address}
                                onChange={e => setAddress(e.target.value)}
                                placeholder={addressLabel}
                                className="w-full min-w-0 bg-black/40 border-white/[0.1] focus:border-amber-300/60 rounded-xl h-11 text-[16px] sm:text-sm text-white"
                            />
                        )}
                    </div>

                    <Button
                        onClick={handleClaim}
                        disabled={isSubmitting}
                        className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black active:scale-[0.98] transition-[transform,filter] cursor-pointer"
                    >
                        {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : '確認送出免運兌換單'}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
