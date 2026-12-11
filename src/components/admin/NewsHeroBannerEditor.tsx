'use client';

import React, { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Loader2, Save, Sparkles, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';

export interface NewsHeroBullet {
  title: string;
  desc: string;
}

export interface NewsHeroBannerConfig {
  enabled: boolean;
  showPopup?: boolean;
  badgeText: string;
  poolId: string;
  title: string;
  description: string;
  bulletTitle?: string;
  bullets?: NewsHeroBullet[];
  ctaLabel: string;
  ctaHref: string;
  cardImageUrl: string;
  cardName: string;
  cardBadgeText: string;
  updatedAt?: string;
}

export const DEFAULT_NEWS_HERO_BANNER: NewsHeroBannerConfig = {
  enabled: true,
  showPopup: true,
  badgeText: 'GRAND OPENING 開幕慶',
  poolId: '',
  title: '1 抽 99 元・限量 2,000 抽 拼 Kobe 親筆簽名',
  description: '開幕限定傳奇卡池火熱開抽！完成指定任務即可領取免費抽卡券，立即挑戰頂級大獎！',
  bulletTitle: '免費領券管道（每張皆可免費抽 Kobe 簽名）',
  bullets: [
    {
      title: '新手註冊直接送',
      desc: '註冊後至個人中心填寫一次基本資料即可領取（每個電話號碼限領乙次）',
    },
    {
      title: '加入官方社群也送',
      desc: '點擊首頁社群入口加入卡友群，免費券立即入帳',
    },
  ],
  ctaLabel: '立即前往開抽',
  ctaHref: '/draw',
  cardImageUrl: '',
  cardName: '2009 Panini Prestige Kobe Bryant 親筆簽名球衣卡',
  cardBadgeText: 'A 賞・金包大獎',
};

interface PoolOption {
  id: string;
  name: string;
  imageUrl?: string;
  cards?: { cardId?: string; id?: string; tierCode?: string }[];
}

interface PoolCardPreview {
  id: string;
  name: string;
  imageUrl: string;
}

export function NewsHeroBannerEditor() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [config, setConfig] = useState<NewsHeroBannerConfig>(DEFAULT_NEWS_HERO_BANNER);
  const [pools, setPools] = useState<PoolOption[]>([]);
  const [poolCards, setPoolCards] = useState<PoolCardPreview[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingCards, setIsLoadingCards] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!firestore) return;
    let active = true;
    (async () => {
      try {
        const [cfgSnap, poolsSnap] = await Promise.all([
          getDoc(doc(firestore, 'systemConfig', 'newsHeroBanner')),
          getDocs(collection(firestore, 'cardPools')),
        ]);
        if (!active) return;

        const poolList: PoolOption[] = poolsSnap.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              name: String(data.name || d.id),
              imageUrl: String(data.imageUrl || ''),
              cards: Array.isArray(data.cards) ? data.cards : [],
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
        setPools(poolList);

        if (cfgSnap.exists()) {
          setConfig({
            ...DEFAULT_NEWS_HERO_BANNER,
            ...(cfgSnap.data() as Partial<NewsHeroBannerConfig>),
          });
        }
      } catch (err) {
        console.error('[NewsHeroBannerEditor] load failed:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [firestore]);

  // 切換綁定卡池時，自動載入該卡池內前 12 張卡片供快速點選
  useEffect(() => {
    if (!firestore || !config.poolId) {
      setPoolCards([]);
      return;
    }
    const target = pools.find((p) => p.id === config.poolId);
    if (!target || !target.cards || target.cards.length === 0) {
      setPoolCards([]);
      return;
    }
    let active = true;
    setIsLoadingCards(true);
    (async () => {
      try {
        const ids = Array.from(
          new Set(
            target.cards!
              .map((c) => String(c?.cardId || c?.id || '').trim())
              .filter(Boolean)
          )
        ).slice(0, 12);
        const snaps = await Promise.all(
          ids.map((cid) => getDoc(doc(firestore, 'allCards', cid)).catch(() => null))
        );
        if (!active) return;
        const previews: PoolCardPreview[] = [];
        for (const s of snaps) {
          if (s && s.exists()) {
            const d = s.data() as any;
            if (d.imageUrl) {
              previews.push({
                id: s.id,
                name: String(d.name || s.id),
                imageUrl: String(d.imageUrl),
              });
            }
          }
        }
        setPoolCards(previews);
      } finally {
        if (active) setIsLoadingCards(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [firestore, config.poolId, pools]);

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      await setDoc(
        doc(firestore, 'systemConfig', 'newsHeroBanner'),
        {
          ...config,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      toast({
        title: '精選活動橫幅已儲存',
        description: '前台「最新消息公告」頂部主視覺卡片已即時更新。',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '儲存失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <Card className="border-slate-200 bg-white shadow-sm rounded-2xl p-6 flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
        載入最新消息精選活動橫幅設定中...
      </Card>
    );
  }

  return (
    <Card className="border-slate-200 bg-white shadow-sm rounded-2xl overflow-hidden">
      <CardHeader className="bg-slate-50/70 border-b border-slate-100 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            最新消息頂部「精選活動主視覺卡片」設定
          </CardTitle>
          <CardDescription className="text-xs text-slate-500 font-medium mt-0.5">
            自由切換前台「最新消息公告」最上方的活動橫幅、主打卡片圖片、標題與綁定卡池。
          </CardDescription>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <span>顯示此橫幅</span>
            <Switch
              checked={config.enabled}
              onCheckedChange={(v) => setConfig((prev) => ({ ...prev, enabled: v }))}
            />
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-amber-700 cursor-pointer">
            <span>進站跳窗</span>
            <Switch
              checked={config.showPopup !== false}
              onCheckedChange={(v) => setConfig((prev) => ({ ...prev, showPopup: v }))}
            />
          </label>
          <Button
            onClick={handleSave}
            disabled={isSaving}
            className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs gap-1.5"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            儲存橫幅設定
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* 左側表單 */}
          <div className="lg:col-span-8 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">綁定卡池（自動同步剩餘抽數）</Label>
                <select
                  value={config.poolId}
                  onChange={(e) => setConfig((prev) => ({ ...prev, poolId: e.target.value }))}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-900 text-xs font-bold focus:outline-none focus:border-amber-500"
                >
                  <option value="">-- 自動搜尋預設卡池 --</option>
                  {pools.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">左上角活動徽章文字</Label>
                <Input
                  value={config.badgeText}
                  onChange={(e) => setConfig((prev) => ({ ...prev, badgeText: e.target.value }))}
                  placeholder="例：GRAND OPENING 開幕慶"
                  className="h-10 rounded-xl border-slate-200 text-xs font-bold bg-white text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-600">主標題</Label>
              <Input
                value={config.title}
                onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="例：1 抽 99 元・限量 2,000 抽 拼 Kobe 親筆簽名"
                className="h-10 rounded-xl border-slate-200 text-xs font-bold bg-white text-slate-900"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-600">副標題說明</Label>
              <Input
                value={config.description}
                onChange={(e) => setConfig((prev) => ({ ...prev, description: e.target.value }))}
                className="h-10 rounded-xl border-slate-200 text-xs bg-white text-slate-900"
              />
            </div>

            {/* 活動條列項目編輯器 */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-black text-slate-700">活動條件／重點條列區塊</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      bullets: [...(prev.bullets || []), { title: '新條件標題', desc: '說明文字' }],
                    }))
                  }
                  className="h-7 px-2.5 rounded-lg text-[11px] font-bold gap-1 border-amber-300 text-amber-700 hover:bg-amber-50"
                >
                  <Plus className="w-3 h-3" />
                  新增一條
                </Button>
              </div>
              <Input
                value={config.bulletTitle ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, bulletTitle: e.target.value }))}
                placeholder="區塊小標題（例：免費領券管道）"
                className="h-9 rounded-lg border-slate-200 text-xs font-bold bg-white text-slate-900"
              />
              <div className="space-y-2">
                {(config.bullets || []).map((b, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <Input
                      value={b.title}
                      onChange={(e) => {
                        const next = [...(config.bullets || [])];
                        next[idx] = { ...next[idx], title: e.target.value };
                        setConfig((prev) => ({ ...prev, bullets: next }));
                      }}
                      placeholder="重點標題"
                      className="sm:col-span-4 h-9 rounded-lg border-slate-200 text-xs font-bold bg-white text-slate-900"
                    />
                    <Input
                      value={b.desc}
                      onChange={(e) => {
                        const next = [...(config.bullets || [])];
                        next[idx] = { ...next[idx], desc: e.target.value };
                        setConfig((prev) => ({ ...prev, bullets: next }));
                      }}
                      placeholder="詳細說明"
                      className="sm:col-span-7 h-9 rounded-lg border-slate-200 text-xs bg-white text-slate-900"
                    />
                    <div className="sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            bullets: (prev.bullets || []).filter((_, i) => i !== idx),
                          }))
                        }
                        className="h-8 w-8 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">按鈕文字</Label>
                <Input
                  value={config.ctaLabel}
                  onChange={(e) => setConfig((prev) => ({ ...prev, ctaLabel: e.target.value }))}
                  className="h-10 rounded-xl border-slate-200 text-xs font-bold bg-white text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">按鈕連結</Label>
                <Input
                  value={config.ctaHref}
                  onChange={(e) => setConfig((prev) => ({ ...prev, ctaHref: e.target.value }))}
                  placeholder="/draw"
                  className="h-10 rounded-xl border-slate-200 text-xs font-mono bg-white text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">卡片右下角標籤</Label>
                <Input
                  value={config.cardBadgeText}
                  onChange={(e) => setConfig((prev) => ({ ...prev, cardBadgeText: e.target.value }))}
                  placeholder="例：A 賞・金包大獎"
                  className="h-10 rounded-xl border-slate-200 text-xs font-bold bg-white text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">展示卡片名稱</Label>
                <Input
                  value={config.cardName}
                  onChange={(e) => setConfig((prev) => ({ ...prev, cardName: e.target.value }))}
                  className="h-10 rounded-xl border-slate-200 text-xs font-bold bg-white text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-600">展示卡片圖片網址（或從下方卡池點選）</Label>
                <Input
                  value={config.cardImageUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, cardImageUrl: e.target.value }))}
                  placeholder="https://..."
                  className="h-10 rounded-xl border-slate-200 text-xs font-mono bg-white text-slate-900"
                />
              </div>
            </div>

            {/* 從綁定卡池一鍵挑卡 */}
            {config.poolId && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  點選下方卡片即可一鍵套用為主打展示卡：
                  {isLoadingCards && <Loader2 className="w-3 h-3 animate-spin" />}
                </div>
                {poolCards.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {poolCards.map((c) => {
                      const selected = config.cardImageUrl === c.imageUrl;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              cardImageUrl: c.imageUrl,
                              cardName: c.name,
                            }))
                          }
                          className={`shrink-0 w-16 rounded-lg border p-1 bg-slate-950 text-left transition-all cursor-pointer ${
                            selected
                              ? 'border-amber-500 ring-2 ring-amber-400/50'
                              : 'border-slate-200 hover:border-amber-400'
                          }`}
                          title={c.name}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={c.imageUrl}
                            alt={c.name}
                            className="w-full h-20 object-contain rounded"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 右側即時卡片預覽 */}
          <div className="lg:col-span-4 flex flex-col items-center justify-center rounded-2xl bg-slate-950 p-4 border border-slate-800">
            <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider mb-2">
              主打卡片即時預覽
            </div>
            <div className="relative w-full max-w-[220px] aspect-[4/3] rounded-xl bg-black/60 border border-amber-300/35 flex items-center justify-center overflow-hidden p-2">
              {config.cardImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={config.cardImageUrl}
                  alt={config.cardName}
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-500">尚未指定圖片（將自動抓取卡池大獎）</span>
              )}
              {config.cardBadgeText && (
                <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-full bg-slate-950/90 border border-amber-300/45 text-amber-200 text-[9px] font-black">
                  {config.cardBadgeText}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-300 text-center line-clamp-2">
              {config.cardName || '未命名卡片'}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
