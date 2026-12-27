'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth, useFirestore, initiateEmailSignIn, initiateEmailSignUp, initiateGoogleSignIn, initiatePasswordReset } from '@/firebase';
import { doc, getDoc, setDoc, serverTimestamp, query, collection, where, getDocs } from 'firebase/firestore';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { FirebaseError } from 'firebase/app';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Sparkles, ShieldCheck, LogIn, CheckCircle2, Terminal, Mail, Lock, ArrowLeft, UserPlus, Gift, Check, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/icons';
import Link from 'next/link';
import { isSuperAdminEmail } from '@/hooks/use-is-admin';
import { checkReferralCodeClient, applyReferralCodeClient } from '@/lib/referral-service';
import { TurnstileWidget, isTurnstileEnabled } from '@/components/auth/turnstile-widget';

// Simple Google Icon SVG
const GoogleIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="24px" height="24px" {...props}>
        <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12s5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" />
        <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" />
        <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.222,0-9.519-3.354-11.088-7.974l-6.573,4.817C9.352,39.579,16.02,44,24,44z" />
        <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571l6.19,5.238C44.577,34.238,48,27.42,48,20C48,17.222,47.34,14.561,46.126,12.126L39.95,17.7C42.45,19.645,43.611,20.083,43.611,20.083z" />
    </svg>
);

function LoginContent() {
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [registerUsername, setRegisterUsername] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [codeVerifiedStatus, setCodeVerifiedStatus] = useState<{ valid: boolean; referrerName?: string; message?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [honeypot, setHoneypot] = useState('');
  const formMountedAtRef = useRef<number>(Date.now());

  // Forgot password states
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const verifyReferralCode = useCallback(async (codeToVerify: string) => {
    if (!codeToVerify.trim() || !firestore) {
      setCodeVerifiedStatus(null);
      return;
    }
    setIsVerifyingCode(true);
    try {
      const data = await checkReferralCodeClient(firestore, codeToVerify);
      if (data.success && data.valid) {
        setCodeVerifiedStatus({
          valid: true,
          referrerName: data.referrerName,
          message: `推薦人：${data.referrerName}（成功註冊將各獲贈點數禮包）`
        });
      } else {
        setCodeVerifiedStatus({
          valid: false,
          message: data.error || '無效的推薦碼'
        });
      }
    } catch {
      setCodeVerifiedStatus(null);
    } finally {
      setIsVerifyingCode(false);
    }
  }, [firestore]);

  // Check URL parameters for referral code (e.g. /login?ref=ABC123 or /login?code=ABC123)
  useEffect(() => {
    const urlRef = searchParams.get('ref') || searchParams.get('code') || searchParams.get('referral');
    if (urlRef) {
      const clean = urlRef.trim().toUpperCase();
      setReferralCode(clean);
      setIsRegistering(true); // 自動切換為註冊分頁
      if (firestore) {
        verifyReferralCode(clean);
      }
    }
  }, [searchParams, firestore, verifyReferralCode]);

  useEffect(() => {
    if (!resetDialogOpen) {
      setTimeout(() => {
        setResetEmail('');
        setResetSent(false);
        setIsResetting(false);
      }, 300);
    }
  }, [resetDialogOpen]);

  const getFirebaseErrorMessage = (error: FirebaseError) => {
    switch (error.code) {
        case 'auth/invalid-email':
            return '電子郵件格式不正確。';
        case 'auth/user-not-found':
             return '找不到此電子郵件對應的帳戶。';
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
             return '電子郵件或密碼不正確。';
        case 'auth/email-already-in-use':
            return '此電子郵件已被註冊。';
        case 'auth/weak-password':
            return '密碼強度不足，請至少設定 6 個字元。';
        case 'auth/popup-closed-by-user':
            return 'Google 登入視窗已關閉。';
        case 'auth/account-exists-with-different-credential':
            return '此電子郵件已透過其他方式註冊。請先用該方式登入後，至會員中心連結您的 Google 帳號。';
        case 'auth/unauthorized-domain':
            return '目前網域尚未授權。請管理員前往 Firebase Console 將當前網址加入「授權網域」清單中。';
        default:
            return `發生未知錯誤 (${error.code})，請聯絡管理員或稍後再試。`;
    }
  };

  // 記錄玩家登入歷史歷程（全面改由後端 /api/auth/record-login 驗簽以 Admin SDK 安全存證）
  const recordUserLoginEvent = async (userId: string, email?: string | null, username?: string | null, photoURL?: string | null, method: 'google' | 'email' | 'register' = 'email') => {
    try {
      const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
      await fetch('/api/auth/record-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          persist: true,
          userId,
          email: email || '',
          username: username || '',
          photoURL: photoURL || '',
          loginMethod: method,
          routePath: '/login',
        }),
      });
    } catch (err) {
      console.warn('Record login log silently failed:', err);
    }
  };

  const verifyHumanBeforeAuth = async (action: 'login' | 'register'): Promise<boolean> => {
    if (isTurnstileEnabled() && !turnstileToken) {
      toast({
        variant: 'destructive',
        title: '無感安全驗證進行中',
        description: '請稍候 1 秒待安全驗證完成後再點擊送出。',
      });
      return false;
    }

    try {
      const res = await fetch('/api/auth/verify-human', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: turnstileToken,
          honeypot,
          elapsedMs: Date.now() - formMountedAtRef.current,
          action,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        toast({
          variant: 'destructive',
          title: '安全性驗證未通過',
          description: data?.error || '請重新嘗試。',
        });
        setTurnstileToken('');
        setTurnstileResetKey((k) => k + 1);
        return false;
      }
      return true;
    } catch {
      toast({
        variant: 'destructive',
        title: '驗證連線異常',
        description: '無法連線至安全驗證伺服器，請稍後再試。',
      });
      return false;
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const humanOk = await verifyHumanBeforeAuth('login');
    if (!humanOk) {
      setIsLoading(false);
      return;
    }
    initiateEmailSignIn(auth, loginEmail, loginPassword)
      .then(async (cred) => {
        if (cred?.user) {
          recordUserLoginEvent(cred.user.uid, cred.user.email, cred.user.displayName, cred.user.photoURL, 'email');
          
          try {
            const isSuper = isSuperAdminEmail(cred.user.email);
            const userRef = doc(firestore, 'users', cred.user.uid);
            const adminRef = doc(firestore, 'admins', cred.user.uid);
            const [userSnap, adminSnap] = await Promise.all([
              getDoc(userRef).catch(() => null),
              getDoc(adminRef).catch(() => null),
            ]);
            
            const userData = userSnap?.data();
            const role = userData?.role?.toLowerCase();
            const isAdminUser = Boolean(
              isSuper ||
              role === 'admin' ||
              role === 'superadmin' ||
              userData?.isAdmin === true ||
              (adminSnap && adminSnap.exists())
            );

            const rawRedirect = searchParams.get('redirect') || searchParams.get('next');
            const safeRedirect =
              rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
                ? rawRedirect
                : null;
            if (safeRedirect) {
              router.push(safeRedirect);
            } else if (isAdminUser) {
              router.push('/admin');
            } else {
              router.push('/profile');
            }
          } catch {
            const rawRedirect = searchParams.get('redirect') || searchParams.get('next');
            const safeRedirect =
              rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
                ? rawRedirect
                : '/profile';
            router.push(safeRedirect);
          }
        } else {
          const rawRedirect = searchParams.get('redirect') || searchParams.get('next');
          const safeRedirect =
            rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
              ? rawRedirect
              : '/profile';
          router.push(safeRedirect);
        }
      })
      .catch((error) => {
        toast({
          variant: "destructive",
          title: "登入失敗",
          description: error instanceof FirebaseError ? getFirebaseErrorMessage(error) : (error instanceof Error ? error.message : '登入發生異常，請稍後再試。'),
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  const handlePasswordReset = (e: React.FormEvent) => {
    e.preventDefault();
    setIsResetting(true);
    initiatePasswordReset(auth, resetEmail)
      .then(() => {
        setResetSent(true);
        toast({
          title: "郵件已寄出",
          description: "重設密碼的連結已寄到您的信箱，請前往查看。",
        });
      })
      .catch((error) => {
        toast({
          variant: "destructive",
          title: "重設失敗",
          description: error instanceof FirebaseError ? getFirebaseErrorMessage(error) : (error instanceof Error ? error.message : '重設密碼失敗，請稍後再試。'),
        });
      })
      .finally(() => {
        setIsResetting(false);
      });
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    try {
        const result = await initiateGoogleSignIn(auth);
        const user = result.user;
        const isSuper = isSuperAdminEmail(user.email);

        // 檢查 Firestore 是否已有會員資料
        const userRef = doc(firestore, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        
        if (!userSnap.exists()) {
            // 第一次登入，建立初始資料（不夾帶 lastLoginAt，由後端 /api/auth/record-login 以 Admin SDK 寫入以符合安全規則）
            await setDoc(userRef, {
                id: user.uid,
                username: user.displayName || user.email?.split('@')[0] || (isSuper ? '超級管理員' : '新收藏家'),
                email: user.email,
                photoURL: user.photoURL,
                role: isSuper ? 'admin' : 'user',
                points: 0,
                bonusPoints: 0,
                totalSpent: 0,
                userLevel: isSuper ? '殿堂級玩家' : '新手收藏家',
                createdAt: serverTimestamp(),
            });

            // 若有填寫推薦碼或網址帶有推薦碼，進行綁定發獎
            if (referralCode.trim()) {
              try {
                await applyReferralCodeClient(firestore, user.uid, referralCode.trim());
              } catch (err) {
                console.error('Google signup referral apply error:', err);
              }
            }
        } else if (isSuper && userSnap.data()?.role !== 'admin') {
            // 若為超級管理員信箱但過去為一般會員角色，自動同步提升為 admin
            await setDoc(userRef, { role: 'admin' }, { merge: true });
        }

        // 確認會員文件就緒後再記錄登入軌跡並自動配發永久會員編號（後端 Admin SDK 安全寫入）
        if (!userSnap.exists()) {
            await recordUserLoginEvent(user.uid, user.email, user.displayName, user.photoURL, 'google');
        } else {
            void recordUserLoginEvent(user.uid, user.email, user.displayName, user.photoURL, 'google');
        }
        
        const rawRedirect = searchParams.get('redirect') || searchParams.get('next');
        const safeRedirect =
          rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
            ? rawRedirect
            : null;
        const userDocData = userSnap.data();
        const role = userDocData?.role?.toLowerCase();
        const isAdminUser = Boolean(isSuper || role === 'admin' || role === 'superadmin' || userDocData?.isAdmin === true);

        if (safeRedirect) {
            router.push(safeRedirect);
        } else if (isAdminUser) {
            router.push('/admin');
        } else {
            router.push('/profile');
        }
    } catch (error) {
        toast({
            variant: 'destructive',
            title: 'Google 登入失敗',
            description: error instanceof FirebaseError ? getFirebaseErrorMessage(error) : (error instanceof Error ? error.message : 'Google 登入發生異常，請稍後再試。'),
        });
    } finally {
        setIsLoading(false);
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (registerUsername.length > 20) {
        toast({
            variant: "destructive",
            title: "註冊失敗",
            description: "會員名稱長度不得超過 20 個字。",
        });
        return;
    }

    if (registerPassword !== registerConfirmPassword) {
        toast({
            variant: "destructive",
            title: "註冊失敗",
            description: "兩次輸入的密碼不一致，請重新確認。",
        });
        return;
    }

    setIsLoading(true);
    // 透過後端 API 檢查名稱是否重複（避免未登入時直讀 users 集合觸發 Firestore permission-denied）
    if (registerUsername.trim()) {
      try {
        const checkRes = await fetch(`/api/auth/check-username?username=${encodeURIComponent(registerUsername.trim())}`);
        const checkData = await checkRes.json().catch(() => ({ available: true }));
        if (checkData && checkData.available === false) {
          toast({
            variant: "destructive",
            title: "註冊失敗",
            description: "此會員名稱已被使用。",
          });
          setIsLoading(false);
          return;
        }
      } catch {
        // 檢查服務暫時異常時不阻斷註冊流程
      }
    }

    const humanOk = await verifyHumanBeforeAuth('register');
    if (!humanOk) {
      setIsLoading(false);
      return;
    }
    try {
        const result = await initiateEmailSignUp(auth, registerEmail, registerPassword);
        const user = result.user;

        // 建立會員 Firestore 文件（不夾帶 lastLoginAt，由後端 /api/auth/record-login 以 Admin SDK 寫入以符合安全規則）
        const userRef = doc(firestore, 'users', user.uid);
        await setDoc(userRef, {
            id: user.uid,
            username: registerUsername || registerEmail.split('@')[0],
            email: registerEmail,
            role: 'user',
            points: 0,
            bonusPoints: 0,
            totalSpent: 0,
            userLevel: '新手收藏家',
            createdAt: serverTimestamp(),
        });

        // 記錄登入/註冊軌跡並立即配發永久會員編號（確認會員文件建立完成後由後端 Admin SDK 原子寫入）
        await recordUserLoginEvent(user.uid, registerEmail, registerUsername, null, 'register');

        // 套用推薦碼 (若有填寫)
        if (referralCode.trim()) {
          try {
            const refData = await applyReferralCodeClient(firestore, user.uid, referralCode.trim());
            if (refData.success && refData.rewards) {
              toast({
                title: "推薦獎勵已發放！",
                description: `成功綁定推薦人【${refData.rewards.referrerName}】，獲得 ${refData.rewards.bonusPoints} 紅利 P+ 與抽卡券！`,
              });
            }
          } catch (err) {
            console.error('Apply referral err:', err);
          }
        }
        
        toast({
            title: "註冊成功",
            description: "歡迎加入 P+Carder！",
        });
        const rawRedirect = searchParams.get('redirect') || searchParams.get('next');
        const safeRedirect =
          rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
            ? rawRedirect
            : '/profile';
        router.push(safeRedirect);
    } catch (error) {
        toast({
            variant: "destructive",
            title: "註冊失敗",
            description: error instanceof FirebaseError ? getFirebaseErrorMessage(error) : (error instanceof Error ? error.message : '註冊過程發生異常，請稍後再試。'),
        });
    } finally {
        setIsLoading(false);
    }
  };

  const [isRegistering, setIsRegistering] = useState(false);

  // 切換登入／註冊分頁時清空舊的 Turnstile 憑證，由新分頁重新取得無感驗證
  useEffect(() => {
    setTurnstileToken('');
  }, [isRegistering]);

  return (
    <div className="min-h-[100dvh] w-full flex flex-col justify-center items-center py-8 sm:py-12 px-4 sm:px-6 relative overflow-hidden bg-[#070b14] text-white">
      {/* 暗黑曜石 × 香檳金奢華環境光 */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_45%_at_50%_0%,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[620px] h-[260px] bg-amber-500/[0.06] blur-[120px] pointer-events-none" />

      {/* Main Container */}
      <div className="w-full max-w-[440px] relative z-10 flex flex-col items-center">
        
        {/* Brand Identity Header */}
        <div className="text-center mb-5 sm:mb-6 flex flex-col items-center">
          <div className="inline-block transition-transform hover:scale-[1.02] active:scale-[0.98]">
            <Logo className="h-10 sm:h-12" />
          </div>
          <div className="mt-2.5 flex items-center gap-2.5">
            <span className="w-6 h-px bg-gradient-to-r from-transparent to-amber-300/50" />
            <span className="text-[11px] font-medium tracking-[0.22em] text-amber-200/80">
              抽卡，從來不只是抽卡而已
            </span>
            <span className="w-6 h-px bg-gradient-to-l from-transparent to-amber-300/50" />
          </div>
        </div>

        {/* 一體化暗黑曜石 × 香檳金登入／註冊主櫃 */}
        <div className="w-full relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_28px_80px_rgba(0,0,0,0.88)] backdrop-blur-2xl overflow-hidden">
          {/* 頂部與底部香檳金光線邊條 + 四角精雕角標 */}
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
          <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
          <span className="absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-amber-300/50 rounded-tl-[3px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-amber-300/50 rounded-tr-[3px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-amber-300/35 rounded-bl-[3px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-amber-300/35 rounded-br-[3px] pointer-events-none z-20" aria-hidden="true" />

          {/* 1. 內嵌分頁切換列：會員登入 / 註冊新帳號 */}
          <div className="relative z-10 bg-black/40 border-b border-amber-300/15 p-2.5">
            <div className="grid grid-cols-2 gap-1 bg-black/45 p-1 rounded-xl border border-white/[0.07]">
              <button
                type="button"
                onClick={() => setIsRegistering(false)}
                className={cn(
                  "py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                  !isRegistering
                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm"
                    : "text-slate-400 hover:text-white"
                )}
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>會員登入</span>
              </button>
              <button
                type="button"
                onClick={() => setIsRegistering(true)}
                className={cn(
                  "py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                  isRegistering
                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm"
                    : "text-slate-400 hover:text-white"
                )}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>註冊新帳號</span>
              </button>
            </div>
          </div>

          {/* 2. 表單內容艙 */}
          <div className="relative z-10 p-5 sm:p-6 space-y-4">
            {isRegistering && referralCode && (
              <div className="w-full px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5">
                <Gift className="w-3.5 h-3.5 shrink-0" />
                <span>已自動帶入好友推薦碼【{referralCode}】</span>
              </div>
            )}

            {/* Google Sign-in Button */}
            <Button 
              variant="outline" 
              className="w-full h-11 rounded-xl bg-white text-[#120d02] hover:bg-amber-50 border-none font-black text-xs sm:text-sm shadow-[0_8px_22px_rgba(0,0,0,0.4)] flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] cursor-pointer"
              onClick={handleGoogleLogin} 
              disabled={isLoading}
            >
              <GoogleIcon className="h-4.5 w-4.5 shrink-0" />
              <span>使用 Google 快速{isRegistering ? '註冊 / 登入' : '登入'}</span>
            </Button>

            {/* Divider */}
            <div className="relative flex items-center justify-center gap-3 py-0.5">
              <div className="flex-1 border-t border-white/[0.08]" />
              <span className="text-[10px] uppercase font-mono tracking-widest text-slate-500 shrink-0">
                或使用電子信箱
              </span>
              <div className="flex-1 border-t border-white/[0.08]" />
            </div>

            {isRegistering ? (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="space-y-1">
                  <div className="relative">
                    <UserPlus className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-200/50 pointer-events-none" />
                    <Input 
                      placeholder="使用者暱稱（2 ~ 12 字）" 
                      value={registerUsername} 
                      onChange={(e) => setRegisterUsername(e.target.value)} 
                      disabled={isLoading} 
                      className="h-10.5 pl-10 bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-sm focus:border-amber-300/60 focus-visible:ring-0" 
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-200/50 pointer-events-none" />
                    <Input 
                      type="email" 
                      placeholder="電子郵件信箱" 
                      value={registerEmail} 
                      onChange={(e) => setRegisterEmail(e.target.value)} 
                      disabled={isLoading} 
                      className="h-10.5 pl-10 bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-sm focus:border-amber-300/60 focus-visible:ring-0" 
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-200/50 pointer-events-none" />
                    <Input 
                      type="password" 
                      placeholder="設定密碼（至少 6 位元）" 
                      value={registerPassword} 
                      onChange={(e) => setRegisterPassword(e.target.value)} 
                      disabled={isLoading} 
                      className="h-10.5 pl-10 bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-sm focus:border-amber-300/60 focus-visible:ring-0" 
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-200/50 pointer-events-none" />
                    <Input 
                      type="password" 
                      placeholder="再次確認密碼" 
                      value={registerConfirmPassword} 
                      onChange={(e) => setRegisterConfirmPassword(e.target.value)} 
                      disabled={isLoading} 
                      className="h-10.5 pl-10 bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-sm focus:border-amber-300/60 focus-visible:ring-0" 
                    />
                  </div>
                </div>

                {/* 推薦碼選填欄位 */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-amber-300/20 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="flex items-center gap-1.5 text-[#FDE68A]">
                      <Gift className="w-3.5 h-3.5" />
                      好友推薦碼（選填）
                    </span>
                    <span className="text-[10px] text-slate-400 font-normal">填寫即享迎新紅利禮包</span>
                  </div>
                  <div className="relative">
                    <Input 
                      placeholder="輸入推薦碼（選填）" 
                      value={referralCode} 
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setReferralCode(val);
                        if (val.length >= 4) {
                          verifyReferralCode(val);
                        } else {
                          setCodeVerifiedStatus(null);
                        }
                      }} 
                      disabled={isLoading} 
                      className={cn(
                        "h-9.5 pr-20 uppercase font-mono tracking-wider bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-xs transition-all focus:border-amber-300/60 focus-visible:ring-0",
                        codeVerifiedStatus?.valid && "border-emerald-400/50 bg-emerald-950/15",
                        codeVerifiedStatus && !codeVerifiedStatus.valid && "border-rose-400/50"
                      )} 
                    />
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {isVerifyingCode ? (
                        <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />
                      ) : codeVerifiedStatus?.valid ? (
                        <span className="flex items-center gap-0.5 text-[10px] text-emerald-300 font-bold bg-emerald-500/20 px-1.5 py-0.5 rounded">
                          <Check className="w-3 h-3" /> 有效
                        </span>
                      ) : codeVerifiedStatus && !codeVerifiedStatus.valid ? (
                        <span className="flex items-center gap-0.5 text-[10px] text-rose-300 font-bold bg-rose-500/20 px-1.5 py-0.5 rounded">
                          無效
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {codeVerifiedStatus?.message && (
                    <p className={cn("text-[10px] px-0.5 font-medium", codeVerifiedStatus.valid ? "text-emerald-300" : "text-rose-400")}>
                      {codeVerifiedStatus.message}
                    </p>
                  )}
                </div>

                {/* 隱藏蜜罐防機器人欄位（真人不可見） */}
                <input
                  type="text"
                  name="website_url"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="absolute -left-[9999px] w-0 h-0 opacity-0 pointer-events-none"
                />

                {/* Cloudflare Turnstile 無感人機驗證 */}
                <TurnstileWidget
                  action="register"
                  resetKey={turnstileResetKey}
                  onVerify={(token) => setTurnstileToken(token)}
                  onExpire={() => setTurnstileToken('')}
                  onError={() => setTurnstileToken('')}
                />

                <Button 
                  className="w-full h-11 rounded-xl font-black text-xs sm:text-sm bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_10px_28px_rgba(245,158,11,0.28)] transition-[filter,transform] active:scale-[0.98] cursor-pointer mt-1" 
                  type="submit" 
                  disabled={isLoading}
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>建立專屬帳號</span>}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3">
                <div className="space-y-1">
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-200/50 pointer-events-none" />
                    <Input 
                      type="email" 
                      placeholder="電子郵件信箱" 
                      value={loginEmail} 
                      onChange={(e) => setLoginEmail(e.target.value)} 
                      disabled={isLoading} 
                      className="h-10.5 pl-10 bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-sm focus:border-amber-300/60 focus-visible:ring-0" 
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-200/50 pointer-events-none" />
                    <Input 
                      type="password" 
                      placeholder="登入密碼" 
                      value={loginPassword} 
                      onChange={(e) => setLoginPassword(e.target.value)} 
                      disabled={isLoading} 
                      className="h-10.5 pl-10 bg-black/45 border-white/[0.1] text-white placeholder:text-slate-500 rounded-xl text-base sm:text-sm focus:border-amber-300/60 focus-visible:ring-0" 
                    />
                  </div>
                </div>

                <div className="flex justify-end items-center text-[11px] px-0.5">
                  <button 
                    type="button" 
                    onClick={() => setResetDialogOpen(true)} 
                    className="text-slate-400 hover:text-[#FDE68A] transition-colors cursor-pointer font-medium"
                  >
                    忘記密碼？
                  </button>
                </div>

                {/* 隱藏蜜罐防機器人欄位（真人不可見） */}
                <input
                  type="text"
                  name="company_website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="absolute -left-[9999px] w-0 h-0 opacity-0 pointer-events-none"
                />

                {/* Cloudflare Turnstile 無感人機驗證 */}
                <TurnstileWidget
                  action="login"
                  resetKey={turnstileResetKey}
                  onVerify={(token) => setTurnstileToken(token)}
                  onExpire={() => setTurnstileToken('')}
                  onError={() => setTurnstileToken('')}
                />

                <Button 
                  className="w-full h-11 rounded-xl font-black text-xs sm:text-sm bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_10px_28px_rgba(245,158,11,0.28)] transition-[filter,transform] active:scale-[0.98] cursor-pointer mt-1" 
                  type="submit" 
                  disabled={isLoading}
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>立即登入</span>}
                </Button>
              </form>
            )}
          </div>

          {/* 3. 底部安全認證信任條 */}
          <div className="relative z-10 bg-black/35 border-t border-white/[0.06] px-5 py-3 flex items-center justify-center gap-4 text-[10.5px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FDE68A]" />
              <span>Provably Fair 公開驗證</span>
            </span>
            <span className="text-white/15">|</span>
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
              <span>24H 恆溫防潮環境</span>
            </span>
          </div>
        </div>

        {/* Back to Home Link */}
        <div className="mt-5 text-center">
          <Link 
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#FDE68A] transition-colors font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回首頁大廳</span>
          </Link>
        </div>

      </div>

      {/* Forgot Password Dialog */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="max-w-[min(90vw,380px)] rounded-2xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/25 border-t-2 border-t-amber-300/70 p-6 text-white shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
          <DialogHeader className="space-y-1.5 text-left pr-6">
            <DialogTitle className="text-lg font-black font-headline text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#FDE68A]" />
              <span>重設密碼</span>
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-xs leading-relaxed">
              輸入註冊時使用的電子郵件信箱，我們將寄送密碼重設連結給您。
            </DialogDescription>
          </DialogHeader>

          {resetSent ? (
            <div className="py-4 text-center space-y-3.5">
              <div className="p-3 rounded-2xl bg-amber-400/15 border border-amber-300/35 inline-block text-[#FDE68A]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">
                重設信件已發送至 <span className="font-bold text-[#FDE68A]">{resetEmail}</span>，請前往您的信箱查看。
              </p>
              <Button 
                variant="outline" 
                onClick={() => setResetDialogOpen(false)} 
                className="w-full h-10 rounded-xl border-amber-300/35 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20 text-xs font-bold cursor-pointer"
              >
                我知道了
              </Button>
            </div>
          ) : (
            <form onSubmit={handlePasswordReset} className="space-y-4 pt-1">
              <div className="space-y-1.5">
                <Label htmlFor="reset-email" className="text-xs font-semibold text-slate-300">
                  電子信箱
                </Label>
                <Input
                  id="reset-email"
                  placeholder="name@example.com"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  disabled={isResetting}
                  className="h-10.5 bg-black/45 border-white/[0.1] text-white rounded-xl focus:border-amber-300/60 focus-visible:ring-0 text-sm"
                />
              </div>
              <DialogFooter>
                <Button 
                  type="submit" 
                  disabled={isResetting || !resetEmail} 
                  className="w-full h-10.5 rounded-xl font-black bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-xs shadow-[0_8px_20px_rgba(245,158,11,0.25)] cursor-pointer"
                >
                  {isResetting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  發送重設密碼信件
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#070b14]">
        <Loader2 className="w-8 h-8 animate-spin text-[#FDE68A]" />
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
