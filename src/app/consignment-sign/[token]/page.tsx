'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  Printer,
  ShieldCheck,
  Loader2,
  AlertCircle,
  FileSignature,
  ArrowLeft,
  Lock,
} from 'lucide-react';
import { SignaturePad } from '@/components/consignment/SignaturePad';

interface ContractCardSnapshot {
  cardId: string;
  cardTitle: string;
  certNumber?: string;
  rewardTier: 'A' | 'B' | 'C' | 'D';
  agreedValue: number;
  planType: 'standard_cycle' | 'flagship_rent';
  rentCurrency?: 'cash' | 'diamonds';
  payoutCash90: number;
  note?: string;
}

interface ContractData {
  id: string;
  signToken: string;
  contractNo: string;
  agentId: string;
  agentName: string;
  status: 'pending' | 'signed' | 'void';
  payoutCycle: string;
  transferFeePayer: string;
  returnShippingPayer: string;
  jurisdictionCourt: string;
  partyBName: string;
  partyBIdNumber: string;
  partyBPhone: string;
  partyBLineId: string;
  partyBAddress: string;
  bankName: string;
  bankBranch: string;
  bankAccount: string;
  bankAccountHolder: string;
  partyASignature: string;
  partyBSignature: string;
  cardsSnapshot: ContractCardSnapshot[];
  contentSha256: string;
  signerIp: string;
  signedAt: string | null;
  createdAt: string | null;
}

function formatTaiwanTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function ConsignmentSignPage() {
  const params = useParams();
  const token = String(params?.token || '');

  const [contract, setContract] = useState<ContractData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 乙方簽署表單狀態
  const [partyBName, setPartyBName] = useState('');
  const [partyBIdNumber, setPartyBIdNumber] = useState('');
  const [partyBPhone, setPartyBPhone] = useState('');
  const [partyBLineId, setPartyBLineId] = useState('');
  const [partyBAddress, setPartyBAddress] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [partyASignature, setPartyASignature] = useState('');
  const [partyBSignature, setPartyBSignature] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadContract = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/consignment/sign/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!json.success || !json.contract) {
        throw new Error(json.error || '無法載入電子合約');
      }
      const c: ContractData = json.contract;
      setContract(c);
      setPartyBName(c.partyBName || c.agentName || '');
      setPartyBIdNumber(c.partyBIdNumber || '');
      setPartyBPhone(c.partyBPhone || '');
      setPartyBLineId(c.partyBLineId || '');
      setPartyBAddress(c.partyBAddress || '');
      setBankName(c.bankName || '');
      setBankBranch(c.bankBranch || '');
      setBankAccount(c.bankAccount || '');
      setBankAccountHolder(c.bankAccountHolder || c.partyBName || '');
      setPartyASignature(c.partyASignature || '');
      setPartyBSignature(c.partyBSignature || '');
    } catch (e: any) {
      setError(e?.message || '讀取失敗');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContract();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const totalAgreedValue = useMemo(
    () => (contract?.cardsSnapshot || []).reduce((sum, c) => sum + Number(c.agreedValue || 0), 0),
    [contract]
  );

  const handleSubmitSignature = async () => {
    setSubmitError(null);
    if (!agreedTerms) {
      setSubmitError('請先勾選「我已詳細閱讀並同意本契約全部條款」。');
      return;
    }
    if (!partyBName.trim() || !partyBPhone.trim()) {
      setSubmitError('請填寫乙方姓名（或商號）與聯絡電話。');
      return;
    }
    if (!partyBSignature) {
      setSubmitError('請於「乙方（寄售方）手寫簽名」欄位簽名後再送出。');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/consignment/sign/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partyBName: partyBName.trim(),
          partyBIdNumber: partyBIdNumber.trim(),
          partyBPhone: partyBPhone.trim(),
          partyBLineId: partyBLineId.trim(),
          partyBAddress: partyBAddress.trim(),
          bankName: bankName.trim(),
          bankBranch: bankBranch.trim(),
          bankAccount: bankAccount.trim(),
          bankAccountHolder: bankAccountHolder.trim(),
          partyASignature,
          partyBSignature,
          agreedTerms: true,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '送出簽署失敗');
      await loadContract();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      setSubmitError(e?.message || '送出簽署失敗，請稍後再試。');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060912] text-slate-200 flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="h-8 w-8 animate-spin text-[#FDE68A]" />
        <p className="text-sm font-bold">正在載入 P+Carder 線上電子合約...</p>
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="min-h-screen bg-[#060912] text-slate-200 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertCircle className="h-10 w-10 text-rose-400" />
        <h1 className="text-lg font-black text-white">無法開啟電子合約</h1>
        <p className="text-sm text-slate-400 max-w-md">{error || '合約不存在或連結已失效。'}</p>
        <Link
          href="/"
          className="rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2 text-xs font-bold text-[#FDE68A]"
        >
          返回 P+Carder 首頁
        </Link>
      </div>
    );
  }

  const isSigned = contract.status === 'signed';
  const isVoid = contract.status === 'void';
  const payoutText =
    contract.payoutCycle === 'weekly'
      ? '週結制（每週五結算前七日已確認成交之款項，次週二前匯入指定帳戶）'
      : '月結制（每月月底結算當月已確認成交款項，次月 5 日前匯入指定帳戶）';

  return (
    <div className="min-h-screen bg-[#060912] print:bg-white py-4 sm:py-8 px-3 sm:px-6 text-slate-900">
      {/* 頂部操作列（列印時自動隱藏） */}
      <div className="max-w-4xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/[0.12]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回首頁
          </Link>
          <span className="rounded-full border border-amber-300/40 bg-amber-400/15 px-3 py-1 text-xs font-black text-[#FDE68A] tabular-nums">
            合約編號：{contract.contractNo}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isSigned && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-3 py-1 text-xs font-black text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              已完成電子簽署並綁定業務
            </span>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-black text-[#120d02] shadow-lg hover:brightness-105 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            列印 / 儲存 PDF
          </button>
        </div>
      </div>

      {/* 正式合約紙本容器（高對比、平板大字好讀、A4 列印完美） */}
      <div className="max-w-4xl mx-auto rounded-3xl print:rounded-none bg-white shadow-[0_28px_80px_rgba(0,0,0,0.85)] print:shadow-none overflow-hidden border border-amber-300/30 print:border-0">
        {/* 頂部曜石×香檳金表頭 */}
        <div className="bg-[#0a0f1c] text-white px-6 sm:px-10 py-6 border-b-2 border-amber-300/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold tracking-[0.26em] text-[#FDE68A] uppercase">
              P+CARDER · CONSIGNMENT AGREEMENT
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-wide mt-1">
              運動球員卡線上寄售合作契約書
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              云希國際股份有限公司（統編 90301251）× 合作業務／寄售卡主【{contract.agentName}】
            </p>
          </div>
          <div className="text-left sm:text-right text-xs space-y-1 tabular-nums">
            <div className="text-[#FDE68A] font-black">{contract.contractNo}</div>
            <div className="text-slate-400">
              狀態：{isSigned ? '已完成簽署' : isVoid ? '已作廢' : '待雙方簽署'}
            </div>
            {isSigned && contract.signedAt && (
              <div className="text-[11px] text-emerald-300">
                簽署時間：{formatTaiwanTime(contract.signedAt)}
              </div>
            )}
          </div>
        </div>

        {/* 若已簽署顯示防竄改存證條 */}
        {isSigned && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-6 sm:px-10 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>本電子合約已完成簽署並自動綁定至業務【{contract.agentName}】，受 SHA-256 指紋存證保護。</span>
            </div>
            {contract.contentSha256 && (
              <span className="font-mono text-[10px] text-emerald-700 break-all">
                SHA-256: {contract.contentSha256.slice(0, 24)}...
              </span>
            )}
          </div>
        )}

        {isVoid && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 sm:px-10 py-3 text-xs font-bold text-rose-700">
            ⚠️ 此份電子合約已標記作廢，無法進行簽署。
          </div>
        )}

        {/* 合約本文 */}
        <div className="px-6 sm:px-10 py-7 space-y-6 text-sm leading-relaxed text-slate-800">
          {/* 立約雙方 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
            <div className="space-y-1">
              <div className="font-black text-slate-900 text-sm">甲方（平台營運方）</div>
              <div>公司名稱：云希國際股份有限公司（P+Carder）</div>
              <div>統一編號：90301251</div>
              <div>官方網站：P-carder.com｜LINE：@288qqsyq</div>
            </div>
            <div className="space-y-1">
              <div className="font-black text-slate-900 text-sm">乙方（寄售合作方／指定業務）</div>
              <div>綁定業務帳號：<strong>{contract.agentName}</strong></div>
              <div>立約人姓名／商號：<strong>{partyBName || '（請於下方填寫）'}</strong></div>
              <div>聯絡電話：<strong>{partyBPhone || '（請於下方填寫）'}</strong></div>
            </div>
          </div>

          {/* 合約條款重點 */}
          <div className="space-y-4">
            <section className="space-y-1.5">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                第一條｜合作標的與免上架費原則
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                乙方委託甲方透過 P+Carder 線上許願卡池及抽卡平台進行實體運動球員卡與集換式卡牌（詳如附件一點交明細及後續雙方 LINE 確認之寄售清單）之展示與銷售。甲方不收取任何上架費、攝影費或未成交退卡手續費。
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                第二條｜雙軌分潤方案（依附件一逐卡適用）
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-3.5 space-y-1.5">
                  <div className="font-black text-slate-900">方案 A｜標準循環寄售（主力推薦）</div>
                  <p className="text-slate-700">• 適用：B 賞以下全品項 ＋ NT$8,000 以上一般 A 賞。</p>
                  <p className="text-slate-700">• <strong>成交實領 90%</strong>（鎖定基準價 × 90%，平台服務費 10%）。</p>
                  <p className="text-slate-700">• <strong>A 賞回池分紅（≥NT$8,000）</strong>：每次由玩家付費抽中並於站內買回回池續售，額外計提 <strong>+2%</strong> 分紅，累計上限 <strong>10%</strong>（單卡總實領最高 100% 原基準價；紅利直換買回不計入）。</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                  <div className="font-black text-slate-900">方案 B｜招牌神卡邀請制（審核制）</div>
                  <p className="text-slate-700">• 適用：經甲方審核通過之 NT$20,000 以上熱門看板神卡。</p>
                  <p className="text-slate-700">• <strong>成交實領 90%</strong>（鎖定基準價 × 90%）。</p>
                  <p className="text-slate-700">• <strong>招牌展示月租（二擇一）</strong>：每月 <strong>1.5% 現金</strong> 或 <strong>2% 站內鑽石</strong>，<strong>安全封頂 3 個月</strong>。滿 3 個月未成交停止計租，由雙方協商調價續約或免費退卡（不重複適用方案 A 回池分紅）。</p>
                </div>
              </div>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                第三條｜雙軌成交認定與撥款週期
              </h2>
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
                <li>
                  <strong>成交認定時機</strong>：凡線上玩家申請<strong>實體寄送出貨</strong>，或卡片被抽中後停留於玩家收藏庫連續滿 <strong>7 日（168 小時）未行使站內買回</strong>者，即視同正式成交，納入當期撥款。
                </li>
                <li>
                  <strong>回池續售非成交</strong>：7 日內若玩家行使站內買回使卡片自動回池續售，不觸發成交撥款（方案 A 之 A 賞依約累計 +2% 循環分紅）。
                </li>
                <li>
                  <strong>撥款方式</strong>：採 <strong>{payoutText}</strong>；跨行匯費由{' '}
                  <strong>{contract.transferFeePayer === 'owner' ? '乙方貨款中內扣' : '甲方負擔'}</strong>。
                </li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                第四條｜鎖定基準價與平台定價權
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                雙方共同確認之「鎖定基準價」為計算 90% 貨款、循環分紅及月租之唯一基準，非經雙方同意不得片面變更。甲方得依營運、金流成本與體感配置需求全權決定前台展示標價（如 +10% 牌面價）及抽獎機率，均不影響乙方依鎖定基準價應得權益。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                第五條｜真品保證與瑕疵擔保責任
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                乙方保證所有寄售卡片均為官方正版真品，無假卡、裁邊改造、假造或重封鑑定盒及產權糾紛。如經鑑定或查證為仿品或刻意隱匿之重大瑕疵，乙方應於接獲通知後 3 個工作日內退還已領之全部貨款、分紅與月租，並賠償甲方所受一切損失。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                第六條｜保管責任、24 小時提前撤卡與管轄
              </h2>
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
                <li>卡片經甲方開箱錄影點收後，甲方負善良管理人保管義務；若因可歸責甲方重大過失致遺失毀損，依鎖定基準價 90% 賠償（不可抗力除外）。</li>
                <li>乙方得提前至少 <strong>24 小時</strong> 通知申請撤回未成交卡片，以甲方完成後台下架且無玩家鎖定或抽出為準；下架後 3 個工作日內安排面交或寄還（退回運費：{contract.returnShippingPayer === 'negotiated' ? '雙方協議' : '乙方負擔'}）。</li>
                <li>本契約依中華民國法律解釋，如涉訟雙方合意以 <strong>臺灣{contract.jurisdictionCourt}地方法院</strong> 為第一審管轄法院；電子簽名與手寫正本具同等法律效力。</li>
              </ul>
            </section>
          </div>

          {/* 附件一：自動帶入該業務之寄售卡片清單 */}
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-black text-slate-900 border-l-4 border-amber-500 pl-2.5">
                附件一｜本次寄售卡片點交明細表（自動連動卡片總管）
              </h2>
              <span className="text-xs font-bold text-slate-600 tabular-nums">
                共 {contract.cardsSnapshot.length} 張 · 基準總值 NT${totalAgreedValue.toLocaleString()}
              </span>
            </div>

            {contract.cardsSnapshot.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500 text-center">
                目前此份為「業務長期框架合作總約」（後續於卡片總管綁定業務【{contract.agentName}】並設定寄售方案之所有卡片，均自動適用本合約條款）。
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">卡片名稱</th>
                      <th className="px-3 py-2 text-center">賞別</th>
                      <th className="px-3 py-2">方案</th>
                      <th className="px-3 py-2 text-right">鎖定基準價</th>
                      <th className="px-3 py-2 text-right">成交實領（約定成數）</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    {contract.cardsSnapshot.map((c: any, idx) => {
                      const pctLabel = Math.round(Number(c.payoutRate > 0 ? c.payoutRate : 0.9) * 100);
                      return (
                      <tr key={c.cardId} className="bg-white">
                        <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {c.cardTitle}
                          {c.certNumber && <span className="ml-1.5 text-[10px] text-slate-500">({c.certNumber})</span>}
                        </td>
                        <td className="px-3 py-2 text-center font-bold">{c.rewardTier} 賞</td>
                        <td className="px-3 py-2">
                          {c.planType === 'flagship_rent'
                            ? `方案 B（${c.rentCurrency === 'diamonds' ? '月租2%鑽' : '月租1.5%現'}）`
                            : '方案 A（標準循環）'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">NT${c.agreedValue.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right font-black text-amber-700">
                          NT${c.payoutCash90.toLocaleString()}
                          <span className="ml-1 text-[10px] font-semibold text-slate-500">({pctLabel}%)</span>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 乙方基本資料與收款帳戶（未簽署時可直接在平板輸入，簽署後鎖定呈現） */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-black text-slate-900">乙方聯絡資料與指定撥款帳戶</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">乙方姓名 / 商號 *</label>
                <input
                  disabled={isSigned || isVoid}
                  value={partyBName}
                  onChange={(e) => setPartyBName(e.target.value)}
                  placeholder="請輸入真實姓名或商號名稱"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">身分證字號 / 統一編號</label>
                <input
                  disabled={isSigned || isVoid}
                  value={partyBIdNumber}
                  onChange={(e) => setPartyBIdNumber(e.target.value)}
                  placeholder="供合約存證與報稅用"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">聯絡電話 *</label>
                <input
                  disabled={isSigned || isVoid}
                  value={partyBPhone}
                  onChange={(e) => setPartyBPhone(e.target.value)}
                  placeholder="09xx-xxx-xxx"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">LINE ID</label>
                <input
                  disabled={isSigned || isVoid}
                  value={partyBLineId}
                  onChange={(e) => setPartyBLineId(e.target.value)}
                  placeholder="方便後續對帳與撤卡通知"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">通訊／退卡寄送地址</label>
                <input
                  disabled={isSigned || isVoid}
                  value={partyBAddress}
                  onChange={(e) => setPartyBAddress(e.target.value)}
                  placeholder="選填，供退卡寄還使用"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">收款銀行與分行</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    disabled={isSigned || isVoid}
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="如：822 中國信託"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                  />
                  <input
                    disabled={isSigned || isVoid}
                    value={bankBranch}
                    onChange={(e) => setBankBranch(e.target.value)}
                    placeholder="分行名稱"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">銀行帳號與戶名</label>
                <div className="grid grid-cols-[1.4fr_1fr] gap-2">
                  <input
                    disabled={isSigned || isVoid}
                    value={bankAccount}
                    onChange={(e) => setBankAccount(e.target.value)}
                    placeholder="收款帳號"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500 tabular-nums"
                  />
                  <input
                    disabled={isSigned || isVoid}
                    value={bankAccountHolder}
                    onChange={(e) => setBankAccountHolder(e.target.value)}
                    placeholder="戶名"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 雙方手寫簽名區（平板現場雙簽 / 遠端簽署） */}
          <div className="space-y-5 pt-2">
            {isSigned ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="text-xs font-black text-slate-800">甲方代表簽署（云希國際股份有限公司）</div>
                  <div className="h-36 rounded-xl border border-slate-200 bg-white flex items-center justify-center p-2">
                    {contract.partyASignature ? (
                      <img src={contract.partyASignature} alt="甲方簽名" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <div className="text-center">
                        <div className="text-sm font-black text-amber-700">云希國際股份有限公司</div>
                        <div className="text-[11px] text-slate-500">P+Carder 電子核准用印 · 統編 90301251</div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-300 bg-amber-50/40 p-4 space-y-2">
                  <div className="text-xs font-black text-slate-900">乙方（寄售方）手寫簽名</div>
                  <div className="h-36 rounded-xl border border-amber-200 bg-white flex items-center justify-center p-2">
                    {contract.partyBSignature ? (
                      <img src={contract.partyBSignature} alt="乙方簽名" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span className="text-xs text-slate-400">無簽名影像</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    簽署人：{contract.partyBName} ｜ 時間：{formatTaiwanTime(contract.signedAt)}
                  </div>
                </div>
              </div>
            ) : !isVoid ? (
              <div className="space-y-5 print:hidden">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <SignaturePad
                    label="乙方（寄售卡主）手寫簽名"
                    sublabel="請合作卡主本人於平板或手機螢幕手寫簽名"
                    required
                    value={partyBSignature}
                    onChange={setPartyBSignature}
                  />
                  <SignaturePad
                    label="甲方代表簽名（選填・現場雙簽）"
                    sublabel="現場面對面簽約時由 P+Carder 代表簽名；遠端簽署可留空自動套用公司電子章"
                    value={partyASignature}
                    onChange={setPartyASignature}
                  />
                </div>

                <label className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50/70 p-4 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 h-5 w-5 accent-amber-600 rounded cursor-pointer shrink-0"
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                    本人（乙方）已完整閱讀並充分理解上述第一條至第六條及附件一之全部約定（含 90% 成交實領、滿 7 天未賣回視同成交、基準價鎖定與真品保證責任），並同意以電子簽名方式完成具法律效力之簽署。
                  </span>
                </label>

                {submitError && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmitSignature}
                  className="w-full rounded-2xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-4 text-base font-black text-[#120d02] shadow-[0_12px_32px_rgba(245,158,11,0.35)] hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.99]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>正在加密存證並綁定業務帳號...</span>
                    </>
                  ) : (
                    <>
                      <FileSignature className="h-5 w-5" />
                      <span>確認送出並完成電子簽署</span>
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>

          {/* 頁尾電子存證資訊 */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3 text-emerald-600" />
              云希國際股份有限公司（P+Carder）線上電子簽署存證系統
            </span>
            <span className="font-mono">
              {contract.contentSha256 ? `指紋：${contract.contentSha256}` : `合約編號：${contract.contractNo}`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
