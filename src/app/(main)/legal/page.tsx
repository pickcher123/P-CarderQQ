'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Scale,
  ShieldCheck,
  FileText,
  Lock,
  Gem,
  AlertTriangle,
  Building2,
  MessageCircle,
  Mail,
  ArrowRight,
} from 'lucide-react';
import { CURRENT_TERMS_VERSION } from '@/lib/legal-consent';
import { cn } from '@/lib/utils';

type LegalSectionId = 'terms' | 'points' | 'privacy' | 'fairness-tax';

const SECTIONS: Array<{
  id: LegalSectionId;
  label: string;
  shortLabel: string;
  icon: React.ElementType;
}> = [
  { id: 'terms', label: '服務條款與無鑑賞期聲明', shortLabel: '服務條款', icon: Scale },
  { id: 'points', label: '點數分類、退費與履約說明', shortLabel: '點數與退費', icon: Gem },
  { id: 'privacy', label: '隱私權政策（個資法 §8）', shortLabel: '隱私權政策', icon: Lock },
  { id: 'fairness-tax', label: '公平驗證與贈獎稅務規範', shortLabel: '驗證與稅務', icon: ShieldCheck },
];

export default function LegalCenterPage() {
  const [activeTab, setActiveTab] = useState<LegalSectionId>('terms');

  return (
    <div className="min-h-screen text-slate-100 pb-24 relative">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-[280px] bg-amber-400/[0.045] blur-[110px] pointer-events-none" />

      <div className="relative z-10 mx-auto max-w-4xl px-3.5 sm:px-6 pt-6 sm:pt-10 space-y-6">
        {/* 標題區 */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/[0.08] px-3 py-1 text-[10.5px] font-black tracking-[0.2em] text-[#FDE68A]">
            <FileText className="h-3.5 w-3.5" />
            <span>LEGAL &amp; COMPLIANCE · {CURRENT_TERMS_VERSION}</span>
          </div>
          <h1 className="text-[26px] sm:text-4xl font-black font-headline tracking-wide text-white leading-tight">
            服務條款與{' '}
            <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
              隱私權政策
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl mx-auto leading-relaxed">
            本平台由「云希國際股份有限公司（統一編號：90301251）」合法營運，完整揭露消費者權益、點數退費規則、個人資料保護與公開公平驗證機制。
          </p>
        </div>

        {/* 年齡與理性消費提醒 */}
        <div className="rounded-xl border border-amber-300/35 bg-amber-400/[0.08] px-4 py-3 flex items-start gap-2.5 text-xs text-amber-100/90 leading-relaxed">
          <AlertTriangle className="w-4 h-4 text-[#FDE68A] shrink-0 mt-0.5" />
          <p>
            <strong className="text-[#FDE68A]">購買年齡與理性消費提醒：</strong>
            本平台商品為實體收藏卡盲盒及隨機抽賞銷售服務。未滿 18 歲或限制行為能力人應經法定代理人閱讀、瞭解並同意本條款全部內容後方得註冊與購買；請依個人能力理性收藏消費。
          </p>
        </div>

        {/* 分頁導覽 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeTab === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveTab(sec.id)}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer',
                  active
                    ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent font-black shadow-[0_6px_18px_rgba(251,191,36,0.22)]'
                    : 'bg-[#0a0f1c]/90 border-white/[0.08] text-slate-300 hover:border-amber-300/40 hover:text-white'
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{sec.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* 內容精品展櫃 */}
        <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.82)] overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />
          <div className="p-5 sm:p-8 space-y-6 text-xs sm:text-sm text-slate-300 leading-relaxed">
            {activeTab === 'terms' && (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                  <div className="h-6 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                  <h2 className="text-base sm:text-xl font-black text-white">一、平台服務條款與無七日鑑賞期聲明</h2>
                </div>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">1. 實體收藏卡銷售與機率型商品性質</h3>
                  <p>
                    P+Carder（以下稱本平台）提供之「自選卡池（Wish Pack）」與「GodPack 一番賞」均屬實體球卡／收藏卡盲盒及機率型商品銷售服務。全站卡片均為實體現貨在庫，每次抽賞皆公開各賞別與單卡精確機率，抽出後商品即刻歸屬會員並存入個人收藏庫，可供申請實體宅配／超商寄送或選擇站內買回換取鑽石。
                  </p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">2. 無七日鑑賞期之事前告知與同意（消保法第 19 條）</h3>
                  <p>
                    依據《消費者保護法》第 19 條第 1 項但書及《通訊交易解除權合理例外情事適用準則》第 2 條第 5 款規定，本平台之線上開卡、自選卡池抽選與賞項拆封屬於「非以有形媒介提供之數位內容，或一經提供即為完成之線上服務」。會員須於首次儲值或開抽前主動勾選同意本條款（系統並留存同意版本與伺服器時間紀錄），點數一經扣除並啟動開獎運算後即屬履約完成，不適用七日鑑賞期（猶豫期）無條件解約退貨。
                  </p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">3. 卡片檯面參考定價與站內買回聲明</h3>
                  <p>
                    本平台商品頁與自選卡池所標示之金額為「平台參考定價」（供抽卡機率運算與站內買回計算之基準），不構成對二手拍賣市場（如 eBay 等）成交價格之保證。會員對不欲實體寄送之卡片，得依本平台公告之買回規則（目前全站統一依檯面價 90% 換算站內鑽石）申請即時買回；買回僅提供站內鑽石，不得要求折換現金。
                  </p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">4. 庫存併發保護與異常帳戶處置</h3>
                  <p>
                    所有抽選與兌換均於伺服器端以原子交易（Atomic Transaction）依先後順序判定。若多名會員同時命中最後一張實體庫存，系統將自動攔截未成交之請求且絕不扣除鑽石或 P+ 紅利。如發現使用外掛程式、惡意漏洞、偽造身分或違規刷單套利行為，本平台有權暫停帳戶並追回異常點數與商品。
                  </p>
                </section>
              </>
            )}

            {activeTab === 'points' && (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                  <div className="h-6 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                  <h2 className="text-base sm:text-xl font-black text-white">二、付費點數與贈送點數拆分、退費與履約保障說明</h2>
                </div>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">1. 明確區分「有償付費鑽石」與「無償贈送點數」</h3>
                  <ul className="space-y-2 list-disc pl-5">
                    <li>
                      <strong className="text-white">有償付費鑽石</strong>：會員透過第三方合法金流（PAYUNi 統一金流）以新台幣 1:1 購買之本金鑽石。本金鑽石<strong>無使用期限</strong>，且不得私下移轉或交易。
                    </li>
                    <li>
                      <strong className="text-white">無償贈送點數與禮遇</strong>：包含儲值滿額加贈鑽石、VIP 寶箱加碼券贈鑽、每日 Bingo 免費抽得之鑽石、抽卡／VIP 回饋之 P+ 紅利點數及活動兌換碼贈點。上述均屬本平台無償贈與之會員促銷禮遇，僅限於本平台站內消費或兌換卡片使用，<strong>不得要求折換現金或申請退費</strong>。
                    </li>
                    <li>
                      <strong className="text-white">扣點順序原則</strong>：會員進行站內消費時，系統優先扣抵有償付費鑽石本金，本金用罄後再扣抵無償贈送鑽石（或依後台帳務明細區分核算）。
                    </li>
                  </ul>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">2. 未使用付費鑽石之退費申請規則</h3>
                  <p>
                    為保障消費者權益，若會員帳戶內仍有<strong>尚未消費使用之「有償付費鑽石本金」</strong>且欲申請終止使用並退費者，得聯繫官方客服（LINE：@288qqsyq 或信箱 pickcher1234@gmail.com）提出申請並核對本人身分與銀行帳戶。本平台將於核對帳務無誤後，扣除對應原訂單已贈送之促銷點數／紅利價值、原刷卡／金流必要交易手續費及匯款手續費後，將剩餘未使用本金餘額於 14 個工作日內退還至會員本人指定帳戶。
                  </p>
                  <p className="text-slate-400 text-xs">
                    ※ 卡片站內買回所獲得之鑽石屬商品售後折讓轉換之站內購物點數，僅限站內消費使用，非屬未使用之儲值現金本金，不得要求提現或退換現金。
                  </p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">3. 營運主體與金流安全說明</h3>
                  <div className="rounded-xl border border-white/[0.08] bg-black/40 p-4 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 text-white font-bold">
                      <Building2 className="w-4 h-4 text-[#FDE68A]" />
                      <span>營運公司：云希國際股份有限公司（統一編號：90301251）</span>
                    </div>
                    <p className="text-slate-400">
                      線上收款全面串接「PAYUNi 統一金流」加密支付閘道，並依財政部規定合法開立營業交易憑證／電子發票。
                    </p>
                  </div>
                </section>
              </>
            )}

            {activeTab === 'privacy' && (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                  <div className="h-6 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                  <h2 className="text-base sm:text-xl font-black text-white">三、隱私權保護政策（個人資料保護法第 8 條告知聲明）</h2>
                </div>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">1. 蒐集之目的與個人資料類別</h3>
                  <p>
                    云希國際股份有限公司為提供會員管理、電子商務交易、實體商品物流寄送、每日 Bingo 防重複領獎驗證、機會中獎稅務申報及客戶服務之目的，於您註冊、儲值、參加活動或申請出貨時，蒐集必要之個人資料，包括：會員暱稱、真實姓名、聯絡手機、電子郵件、收件地址／7-11 門市資訊、交易與同意條款紀錄（含 IP 位址與時間戳記）。
                  </p>
                  <p className="text-slate-300">
                    ※ 若您選擇啟用「記憶卡號快速結帳」，您的完整信用卡卡號僅由 <strong>PAYUNi 統一金流</strong>以銀行級加密保存，本平台僅儲存經遮罩之末四碼與加密授權代碼（Token），絕不留存完整卡號與安全碼。
                  </p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">2. 利用期間、地區、對象及方式</h3>
                  <ul className="space-y-1.5 list-disc pl-5">
                    <li><strong>期間</strong>：會員帳號存續期間、依法令應保存交易與稅務憑證之年限（如商業會計法至少 5 年）或蒐集目的消失為止。</li>
                    <li><strong>地區</strong>：中華民國境內及雲端基礎設施（Google Cloud / Firebase）伺服器所在地。</li>
                    <li><strong>對象與方式</strong>：僅供本公司及配合之金流（PAYUNi）、物流（7-11／宅配通／黑貓等）與稅務申報機構於達成服務目的之必要範圍內以自動化或非自動化方式利用。</li>
                  </ul>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">3. 當事人權利行使（個資法第 3 條）</h3>
                  <p>
                    您得隨時聯繫官方客服行使以下權利：查詢或請求閱覽、請求製給複製本、請求補充或更正、請求停止蒐集／處理／利用、以及請求刪除個人資料（依法須保存之交易與稅務紀錄除外）。若您拒絕提供必要之真實姓名、手機或收件資訊，將可能無法參與每日 Bingo 實名驗證或完成實體卡片寄送。
                  </p>
                </section>
              </>
            )}

            {activeTab === 'fairness-tax' && (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
                  <div className="h-6 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                  <h2 className="text-base sm:text-xl font-black text-white">四、公開公平驗證機制與贈獎稅務規範</h2>
                </div>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">1. SHA-256 公平驗證 × Base 公鏈存證</h3>
                  <p>
                    本平台每筆抽卡開獎均於抽前鎖定伺服器種子雜湊值（SHA-256），開獎時結合玩家端種子（Client Seed）與遞增序號（Nonce）計算結果，並定期將開獎紀錄彙整為 Merkle Root 寫入 Coinbase Base 主網區塊鏈永久存證。會員隨時可於「會員中心 → 帳務紀錄」及{' '}
                    <Link href="/fairness" className="text-[#FDE68A] underline underline-offset-2">
                      公開公平驗證中心
                    </Link>{' '}
                    自行重算查驗。
                  </p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-black text-[#FDE68A]">2. 免費贈獎活動與機會中獎所得稅申報</h3>
                  <p>
                    依中華民國《所得稅法》及《公平交易法》相關規定：凡參與本平台免費贈獎活動（包含每日 Bingo 免費抽鑽石、社群抽獎等），若同一得獎人於單一年度內累積中獎價值超過新台幣 1,000 元，本公司須依法申報個人年度綜合所得稅免扣繳憑單；單次中獎價值超過新台幣 20,000 元者，依法須預先代扣繳 10% 機會中獎所得稅（外籍人士依法代扣 20%）。得獎人應配合提供真實身分資訊以完成法定申報程序。
                  </p>
                </section>
              </>
            )}
          </div>
        </div>

        {/* 底部聯繫窗口 */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-black text-white">條款諮詢、點數退費或個資權利申請窗口</div>
            <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                LINE：@288qqsyq（每日 11:00 - 18:00）
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-[#FDE68A]" />
                pickcher1234@gmail.com
              </span>
            </div>
          </div>
          <Link
            href="/guide"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-400/10 hover:bg-amber-400/20 px-4 py-2 text-xs font-bold text-[#FDE68A] transition shrink-0"
          >
            <span>常見問題中心</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
