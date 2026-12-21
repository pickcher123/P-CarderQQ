'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Lock,
  Hash,
  UserCheck,
  Sliders,
  ArrowLeft,
  RefreshCw,
  ExternalLink,
  Blocks,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { sha256, hmacSha256 } from '@/lib/provably-fair';

interface SimpleVerifyResult {
  isValid: boolean;
  calculatedServerHash: string;
  hmacHex: string;
  normalizedFloat: number;
}

function FairnessContent() {
  const searchParams = useSearchParams();

  const [serverSeed, setServerSeed] = useState('');
  const [serverHash, setServerHash] = useState('');
  const [clientSeed, setClientSeed] = useState('');
  const [nonce, setNonce] = useState('1');
  const [isAutoLoaded, setIsAutoLoaded] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<SimpleVerifyResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [anchorChainLabel, setAnchorChainLabel] = useState('Base 公鏈');
  const [anchorBatches, setAnchorBatches] = useState<
    Array<{
      id: string;
      chainLabel: string;
      txHash: string;
      explorerUrl: string;
      merkleRoot: string;
      count: number;
      anchoredAt: string;
    }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/fairness/anchors')
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json?.success) {
          if (json.chainLabel) setAnchorChainLabel(json.chainLabel);
          if (Array.isArray(json.batches)) setAnchorBatches(json.batches);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const runVerify = async (sSeed: string, sHash: string, cSeed: string, nVal: string) => {
    const cleanSeed = sSeed.trim();
    const cleanHash = sHash.trim().toLowerCase();
    const cleanClient = cSeed.trim();
    const cleanNonce = Math.max(0, Math.floor(Number(nVal) || 0));

    if (!cleanSeed || !cleanHash) {
      setErrorMsg('請填入 Server Seed 與 Server Seed Hash。');
      setResult(null);
      return;
    }

    setErrorMsg('');
    setVerifying(true);
    try {
      const calculatedServerHash = (await sha256(cleanSeed)).toLowerCase();
      const isValid = calculatedServerHash === cleanHash;
      const hmacHex = await hmacSha256(cleanSeed, `${cleanClient}:${cleanNonce}`);
      const normalizedFloat = parseInt(hmacHex.slice(0, 8), 16) / 0x100000000;
      setResult({
        isValid,
        calculatedServerHash,
        hmacHex,
        normalizedFloat,
      });
    } catch {
      setErrorMsg('驗證運算發生錯誤，請確認參數格式後重試。');
      setResult(null);
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    const sSeed = searchParams.get('serverSeed') || '';
    const sHash = searchParams.get('serverHash') || '';
    const cSeed = searchParams.get('clientSeed') || '';
    const nParam = searchParams.get('nonce') || '1';

    if (sSeed && sHash) {
      setServerSeed(sSeed);
      setServerHash(sHash);
      setClientSeed(cSeed);
      setNonce(nParam);
      setIsAutoLoaded(true);
      runVerify(sSeed, sHash, cSeed, nParam);
    }
  }, [searchParams]);

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 py-8 sm:py-12 px-4 sm:px-6 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[680px] h-[280px] bg-amber-400/10 blur-3xl pointer-events-none -z-10" />

      <div className="max-w-4xl mx-auto space-y-8 sm:space-y-10">
        {/* 返回按鈕 */}
        <div>
          <Link
            href="/wish-pack"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a0f1c]/90 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-300/45 hover:text-[#FDE68A] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>前往許願福袋</span>
          </Link>
        </div>

        {/* Hero 標題區 */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/10 border border-amber-300/35 text-[#FDE68A] text-xs font-bold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Provably Fair · SHA-256 公開公平驗證</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
            每一抽開獎亂數，
            <span className="bg-gradient-to-r from-[#FFFBEB] via-[#FDE68A] to-amber-400 bg-clip-text text-transparent">
              皆可獨立重算核驗
            </span>
          </h1>

          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
            平台採用業界標準 SHA-256 與 HMAC-SHA256 演算法：開獎前封存伺服器雜湊承諾，開獎後公開種子參數，您可隨時於瀏覽器自行重算比對，確保開獎亂數絕無竄改。
          </p>
        </div>

        {/* 三步精簡機制 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {[
            {
              step: '01',
              icon: Lock,
              title: '開獎前・雜湊封存',
              desc: '開獎前系統先產生 64 位伺服器種子，並將其 SHA-256 雜湊值預先鎖定，事後無法更改。',
            },
            {
              step: '02',
              icon: UserCheck,
              title: '開獎時・雙端亂數演算',
              desc: '開獎時混入玩家端 Client Seed 與局數 Nonce，以 HMAC-SHA256 產生唯一標準化亂數。',
            },
            {
              step: '03',
              icon: Hash,
              title: '開獎後・公開獨立核驗',
              desc: '開獎完成即公開該局 Server Seed，於交易紀錄點擊驗證或貼入下方工具即可即時重算。',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c]/90 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-300/35 text-[#FDE68A] font-black text-xs flex items-center justify-center tabular-nums">
                    {item.step}
                  </span>
                  <Icon className="w-4 h-4 text-amber-300/80" />
                </div>
                <h2 className="text-sm font-bold text-white">{item.title}</h2>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>

        {/* 單一精簡 SHA-256 線上核驗工具 */}
        <section
          id="verifier"
          className="rounded-2xl border border-white/[0.1] border-t-amber-300/65 bg-[#0a0f1c] p-5 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.85)] space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-[#FDE68A]" />
                  <span>SHA-256 線上公平核驗工具</span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  所有運算皆於您的瀏覽器本機執行，即時核對雜湊承諾與開獎亂數。
                </p>
              </div>
            </div>
            {isAutoLoaded && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-300">
                已自動帶入交易參數
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-300">
                Server Seed（開獎後公開之伺服器種子）
              </label>
              <Input
                value={serverSeed}
                onChange={(e) => setServerSeed(e.target.value)}
                placeholder="貼上交易紀錄中的 Server Seed..."
                className="bg-black/50 border-white/[0.1] text-xs font-mono text-white placeholder:text-slate-600"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-300">
                Server Seed Hash（開獎前封存之 SHA-256 雜湊）
              </label>
              <Input
                value={serverHash}
                onChange={(e) => setServerHash(e.target.value)}
                placeholder="貼上交易紀錄中的 Server Seed Hash..."
                className="bg-black/50 border-white/[0.1] text-xs font-mono text-white placeholder:text-slate-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Client Seed（玩家端種子）
              </label>
              <Input
                value={clientSeed}
                onChange={(e) => setClientSeed(e.target.value)}
                placeholder="貼上 Client Seed..."
                className="bg-black/50 border-white/[0.1] text-xs font-mono text-white placeholder:text-slate-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Nonce（局數序號）
              </label>
              <Input
                type="number"
                min={0}
                value={nonce}
                onChange={(e) => setNonce(e.target.value)}
                className="bg-black/50 border-white/[0.1] text-xs font-mono text-white tabular-nums"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-400/35 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={verifying}
              onClick={() => runVerify(serverSeed, serverHash, clientSeed, nonce)}
              className="flex-1 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs sm:text-sm font-black text-[#120d02] shadow-[0_6px_20px_rgba(251,191,36,0.3)] hover:brightness-105 disabled:opacity-50 cursor-pointer transition"
            >
              {verifying ? '核驗運算中...' : '立即核驗 SHA-256'}
            </button>
            <button
              type="button"
              onClick={() => {
                setServerSeed('');
                setServerHash('');
                setClientSeed('');
                setNonce('1');
                setResult(null);
                setErrorMsg('');
                setIsAutoLoaded(false);
              }}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.08] cursor-pointer inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>清除</span>
            </button>
          </div>

          {/* 核驗結果卡片 */}
          {result && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                result.isValid
                  ? 'border-emerald-400/45 bg-emerald-950/25'
                  : 'border-rose-400/45 bg-rose-950/30'
              }`}
            >
              <div className="flex items-center gap-2">
                {result.isValid ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span className="text-sm font-black text-emerald-300">
                      核驗通過：SHA-256 雜湊承諾完全一致，種子未經竄改
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                    <span className="text-sm font-black text-rose-300">
                      核驗不符：計算出的 SHA-256 雜湊與填入的 Server Seed Hash 不一致
                    </span>
                  </>
                )}
              </div>

              <div className="space-y-2 text-[11px] font-mono bg-black/40 rounded-lg p-3 border border-white/[0.06]">
                <div>
                  <span className="text-slate-400 block">重算 SHA-256(Server Seed)：</span>
                  <span className="text-slate-200 break-all">{result.calculatedServerHash}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">HMAC-SHA256 結果雜湊：</span>
                  <span className="text-slate-200 break-all">{result.hmacHex}</span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.08]">
                  <span className="text-slate-400 font-sans">標準化開獎亂數（0 ～ 1）：</span>
                  <span className="text-sm font-black text-[#FDE68A] tabular-nums">
                    {result.normalizedFloat.toFixed(6)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Base 公鏈公開存證紀錄 */}
        <section className="rounded-2xl border border-amber-300/25 bg-[#0a0f1c] p-5 sm:p-6 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
              <div>
                <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                  <Blocks className="w-4 h-4 text-[#FDE68A]" />
                  <span>Base 公鏈定期批次存證</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  全站開獎 SHA-256 紀錄皆定期打包為 Merkle Root 寫入 {anchorChainLabel}，永久公開、無法事後竄改。
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center rounded-full bg-amber-400/15 border border-amber-300/40 px-3 py-1 text-[11px] font-bold text-[#FDE68A] shrink-0">
              {anchorChainLabel}
            </span>
          </div>

          {anchorBatches.length > 0 ? (
            <div className="space-y-2">
              {anchorBatches.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-200">{b.id}</span>
                      <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 tabular-nums">
                        {b.count} 筆開獎
                      </span>
                      {b.anchoredAt && (
                        <span className="text-[10.5px] text-slate-400 tabular-nums">
                          {new Date(b.anchoredAt).toLocaleString('zh-TW', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-400 truncate" title={b.merkleRoot}>
                      Root: {b.merkleRoot}
                    </div>
                  </div>
                  <a
                    href={b.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/40 px-3 py-1.5 text-[11px] font-black text-[#FDE68A] transition shrink-0"
                  >
                    <span>Basescan 查驗</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.07] bg-black/30 p-4 text-center text-xs text-slate-400">
              最新公鏈存證批次排程同步中，完成後將自動顯示於此。
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function FairnessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b14] flex items-center justify-center text-xs text-slate-400">
          載入公平驗證工具中...
        </div>
      }
    >
      <FairnessContent />
    </Suspense>
  );
}
