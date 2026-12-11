export interface NewsItem {
  id: string;
  title: string;
  content: string;
  category: string;
  type: 'text' | 'image';
  imageUrl?: string;
  createdAt?: { seconds: number };
  isPinned?: boolean;
  isMarquee?: boolean;
  isDeleted?: boolean;
  websiteUrl?: string;
  eventUrl?: string;
}

/**
 * 官方最新消息預設模板規範（v10.0 起統一沿用）：
 * 1. 主標題（h3）：text-xl sm:text-2xl font-black，主敘述限 1 句精簡重點。
 * 2. 區塊大標（h4）：text-lg sm:text-xl font-black text-[#FDE68A]。
 * 3. 每張亮點卡片標題：text-base sm:text-lg font-black text-white（搭配香檳金編號），確保玩家只掃標題就能看懂更新重點。
 * 4. 每張卡片說明小字：嚴格精簡為 1 行短句（約 15～26 字，text-xs sm:text-sm text-slate-400），避免大段文字牆。
 */
export const OFFICIAL_NEWS_LIST: NewsItem[] = [
  {
    id: "official-v130-release",
    title: "🚀 P+Carder OPEN BETA 13.0 全面進化！3D 旋轉卡包舞台・每日幸運轉盤・VIP 專屬卡池・銀行級防作弊封口",
    category: "版本更新",
    type: "text",
    isPinned: true,
    isMarquee: true,
    eventUrl: "/draw",
    createdAt: { seconds: Math.floor(Date.now() / 1000) + 120 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 shadow-lg">
    <div class="flex items-center gap-2 mb-2.5">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black tracking-wider">OPEN BETA 13.0</span>
      <span class="text-xs text-[#FDE68A] font-bold">最新旗艦版本</span>
    </div>
    <h3 class="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug mb-2">🚀 OPEN BETA 13.0 正式上線！抽卡、拼卡、VIP 與安全全面升級</h3>
    <p class="text-sm text-slate-300 leading-relaxed">
      從視覺體驗、互動玩法到全站安全架構一次到位，帶來最順滑、公開透明的線上球員卡收藏體驗。
    </p>
  </div>

  <div class="space-y-3.5">
    <h4 class="text-lg sm:text-xl font-black text-[#FDE68A] tracking-tight">本次更新六大亮點</h4>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      <div class="p-4 rounded-xl bg-white/[0.03] border border-amber-300/35 space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">01</span>3D 旋轉卡包舞台 × 輕觸翻牌
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          抽卡大廳升級立體箔膜卡包旋轉展台，開包頁支援輕觸任意處秒速翻牌。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">02</span>每日幸運轉盤登場
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          取代傳統簽到，每天免費轉一次抽紅利 P+ 與鑽石，還有陪跑小狗陪你開獎。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">03</span>VIP 專屬卡池分類
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          抽卡頁新增獨立 VIP 專區，各等級專屬卡池不跨級、不混入一般卡池。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">04</span>拼卡保底球員卡 × 全站消費回饋
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          拼卡未中大獎保底贈送 10 鑽隨機球員卡，全站任意鑽石消費即時回饋 P+ 紅利。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">05</span>行動端 4 格精簡排版 × GPU 轉場
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          手機版收藏庫與拼卡支援一排四張快速瀏覽，搭配 60fps 零卡頓頁面微浮出轉場。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">06</span>銀行級防作弊與資安封口
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          全面鎖死 Provably Fair 私有種子、會員等級與一番賞未開出籤表，確保絕對公平。
        </p>
      </div>
    </div>
  </div>
</div>`,
  },
  {
    id: "official-kobe-open-01",
    title: "🔥 開幕慶｜1 抽 99 元・限量 2,000 抽拼 Kobe 親筆簽名！三大任務免費抽好幾次",
    category: "開幕活動",
    type: "text",
    isPinned: true,
    isMarquee: true,
    eventUrl: "/draw",
    createdAt: { seconds: Math.floor(Date.now() / 1000) + 60 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 shadow-lg">
    <div class="flex items-center gap-2 mb-2.5">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black tracking-wider">GRAND OPENING 開幕慶</span>
      <span class="text-xs text-[#FDE68A] font-bold">P+BK-Kobe Open 01</span>
    </div>
    <h3 class="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug mb-2">🔥 1 抽 99 元・限量 2,000 抽拼 Kobe 親筆簽名！</h3>
    <p class="text-sm text-slate-300 leading-relaxed">
      開幕限定傳奇卡池正式上線！完成以下三大免費領券任務，即可免費抽好幾次 PSA 認證 Kobe Bryant 親筆簽名球衣卡。
    </p>
  </div>

  <div class="space-y-3.5">
    <h4 class="text-lg sm:text-xl font-black text-[#FDE68A] tracking-tight">三大免費抽卡券領取方式</h4>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
      <div class="p-4 rounded-xl bg-white/[0.03] border border-amber-300/35 space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">01</span>新手註冊直接送
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          完成註冊並於個人中心填寫一次基本資料即可領取（每個電話號碼限領乙次）。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">02</span>加入官方社群也送
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          點擊首頁社群入口加入官方卡友群，免費抽卡券立即存入帳號。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">03</span>推薦好友也送
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          輸入推薦碼註冊或揪朋友一起加入，雙方共享好禮與免費抽卡券。
        </p>
      </div>
    </div>
  </div>
</div>`,
  },
  {
    id: "official-v100-release",
    title: "👑 P+Carder 10.0 旗艦版登場！VIP 榮譽徽章・成就紅利・SP 破冰加碼・極速順滑體驗",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_10_0_release.jpg",
    isPinned: true,
    isMarquee: true,
    createdAt: { seconds: Math.floor(Date.now() / 1000) },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 shadow-lg">
    <div class="flex items-center gap-2 mb-2.5">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black tracking-wider">公測版 10.0</span>
      <span class="text-xs text-[#FDE68A] font-bold">旗艦大改版</span>
    </div>
    <h3 class="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug mb-2">👑 P+Carder 10.0 旗艦時代正式開啟！</h3>
    <p class="text-sm text-slate-300 leading-relaxed">
      全新 VIP 榮譽體系、SP 黑金封印與全站極速優化同步上線，收藏體驗全面升級。
    </p>
  </div>

  <div class="space-y-3.5">
    <h4 class="text-lg sm:text-xl font-black text-[#FDE68A] tracking-tight">本次 10.0 六大更新重點</h4>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      <div class="p-4 rounded-xl bg-white/[0.03] border border-amber-300/35 space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">01</span>7 階 VIP 徽章 × 20 項成就紅利
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          解鎖專屬金屬徽章，完成成就一鍵領取 P+ 紅利與雙榜排行。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">02</span>SP 黑金封印 × 破冰加碼 % 紅利
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          全新神秘黑金 SP 卡面，破冰期間每抽再賺高比例加碼回饋。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">03</span>小視窗免跳頁儲值 × 出貨看卡圖
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          儲值不中斷抽卡，出貨明細點擊即可放大檢視正反卡面。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">04</span>卡片點擊放大鏡 × 賞別清楚標示
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          右上角一鍵放大賞卡細節，A / SP / 最後賞標籤一目了然。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">05</span>全站極速載入 × 滑動全面順暢
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          優化畫面渲染與快取機制，手機與電腦瀏覽操作更輕快。
        </p>
      </div>

      <div class="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-base sm:text-lg font-black text-white leading-snug">
          <span class="text-[#FDE68A] mr-1.5 tabular-nums">06</span>銀行級交易防護 × 權益即時同步
        </div>
        <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
          全站交易升級伺服器原子鎖定，VIP 回饋與簽到更安心。
        </p>
      </div>
    </div>
  </div>

  <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/30 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <span class="text-slate-300">想查看完整的版本演進紀錄與細項更新？</span>
    <a href="/changelog" class="inline-flex items-center gap-1 text-[#FDE68A] hover:text-amber-200 font-bold underline shrink-0">
      前往更新日誌 &rarr;
    </a>
  </div>
</div>`
  },
  {
    id: "official-v95-release",
    title: "✨【歷史更新】P+Carder 公測版 9.5 上線！導航橫移轉場 · 拼卡同頁下滑體驗 · 30% 最後賞提醒 · 圖文玩法指南",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_9_5_release.jpg",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 86400 * 2 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 text-amber-100 shadow-lg">
    <div class="flex items-center gap-2 mb-2">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black uppercase tracking-wider">VERSION 9.5</span>
      <span class="text-xs text-[#FDE68A] font-mono font-bold">UX FLOW &amp; SYSTEM UPGRADE</span>
    </div>
    <h3 class="text-lg sm:text-xl font-black text-white mb-2">🚀 P+Carder 公測版 9.5 體驗全面進化！</h3>
    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
      本次 9.5 版本針對<strong>操作流暢度、卡池賞別視覺節奏、買回再調用機制與圖文導覽</strong>進行全方位精修，讓抽卡、拼卡、行事曆與典藏管理更加直覺順暢。
    </p>
  </div>

  <div class="space-y-3">
    <h4 class="text-base font-black text-[#FDE68A]">本次 9.5 版本四大核心升級</h4>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/35 space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">1. 導航橫移滑動轉場 ＋ 拼卡同頁直達</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          頂部主導航列新增依頁籤方向橫移滑動的頁面轉場效果；拼卡專區點選運動主題後直接平滑下滑至主題卡片區立即開拼，告別額外跳頁的中斷感。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">2. 一番賞順序優化 ＋ 30% 最後賞搶包提醒</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          GodPack 一番賞調整為「金包（A）→ 黑金包（SP）→ 銀包（B）→ 銅包（C）→ 星光包（D）」，並將最後賞移至壓軸位置，當卡池剩餘 ≤ 30% 時自動顯示倒數搶包衝刺提醒。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">3. 圖文並茂玩法百科 ＋ 24H 恆溫防潮承諾</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          「常見問題」三大核心機制與 Provably Fair 公開公平驗證全面升級為 3D 質感圖文卡片；「關於我們」精簡為純淨滑動字卡，全站實體保存說明統一升級為 24H 恆溫防潮環境。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">4. 手機端排版精修 ＋ 買回庫存循環升級</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          放大手機版左上角品牌 Logo 並優化抽卡、卡展行事曆、典藏庫與會員中心按鈕平行排版；買回與 SP 保底回收機制全面升級為即時入庫循環並保留買回次數紀錄。
        </p>
      </div>
    </div>
  </div>

  <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <span class="text-slate-300">想查看完整的版本演進紀錄與細項更新？</span>
    <a href="/changelog" class="inline-flex items-center gap-1 text-[#FDE68A] hover:text-amber-200 font-bold underline shrink-0">
      前往更新日誌 &rarr;
    </a>
  </div>
</div>`
  },
  {
    id: "official-v90-release",
    title: "👑【歷史更新】P+Carder 公測版 9.0 全新登場！暗黑曜石 × 香檳金全站一體化美學 · 全新金屬標誌 · 橫卡智慧適配",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_9_0_release.jpg",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 86400 * 3 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 text-amber-100 shadow-lg">
    <div class="flex items-center gap-2 mb-2">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black uppercase tracking-wider">VERSION 9.0</span>
      <span class="text-xs text-[#FDE68A] font-mono font-bold">MAJOR DESIGN &amp; UX UPDATE</span>
    </div>
    <h3 class="text-lg sm:text-xl font-black text-white mb-2">👑 P+Carder 公測版 9.0 尊榮一體化美學正式上線！</h3>
    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
      本次 9.0 旗艦改版全面落地<strong>「暗黑曜石 × 香檳金精雕一體化展櫃」</strong>設計系統，換上全新金屬香檳金 <strong>P+CARDER</strong> 品牌標誌，並針對收藏庫、會員中心、命運轉盤、橫向球星卡展示與全站行動端版面進行深度升級，帶來前所未有的尊榮級私人收藏體驗。
    </p>
  </div>

  <div class="space-y-3">
    <h4 class="text-base font-black text-[#FDE68A]">本次 9.0 版本五大核心亮點</h4>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/35 space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">1. 全新品牌標誌 ＋ 全站尊榮展櫃一體化</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          正式啟用金屬香檳金「P+CARDER」品牌 Logo 與「抽卡，從來不只是抽卡而已」核心標語；收藏庫升級為「私人尊榮數位收藏庫」，抽卡、拼卡、團拆、卡展行事曆、最新消息、常見問題與登入畫面全數整合為一體化精雕曜石金框架構。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">2. 會員中心 5 分頁重構 ＋ 資產視覺升級</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          會員中心將「VIP 階級」與「榮譽成就」獨立分流，搭配一體化四欄數據條，告別雜亂捲動；全站鑽石餘額統一採用冰藍光澤數字、紅利 P+ 採用香檳金光澤，清楚區分雙軌資產體系。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">3. 命運轉盤拉絲香檳金升級 ＋ 五色箔包登場</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          拼卡與獎品命運轉盤換上拉絲香檳金選中扇區與內嵌 1~10 號鍵盤控制台；GodPack 正式定名為「黑金包／金包／銀包／銅包／星光包」，5 款專屬金屬箔包開獎視覺搭配機台即時剩餘機率直顯。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">4. 橫向球星卡智慧展示 ＋ 雙面獨立旋轉</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          前台卡池自動偵測橫向設計球星卡並給予更寬廣的置中展示比例，搭配後台正反面獨立 90° 旋轉與直／橫向標記，讓每一張橫式簽名卡與特卡以最完美的角度呈現。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5 md:col-span-2">
        <div class="text-xs font-black text-[#FDE68A]">5. 行動端彈窗精修 ＋ 舒適閱讀體驗</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          全面優化站內公告、點數儲值、簽到領券與命運轉盤在手機窄螢幕上的固定標題列與捲動版面；調慢大獎跑馬燈滾動速度讓卡名清晰易讀，並整合右下角單一可收合快捷選單。
        </p>
      </div>
    </div>
  </div>

  <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <span class="text-slate-300">想查看完整的版本演進紀錄與細項更新？</span>
    <a href="/changelog" class="inline-flex items-center gap-1 text-[#FDE68A] hover:text-amber-200 font-bold underline shrink-0">
      前往更新日誌 &rarr;
    </a>
  </div>
</div>`
  },
  {
    id: "official-v80-release",
    title: "🛡️【歷史更新】P+Carder 公測版 8.0 上線！銀行級防作弊架構 · 7-11 交貨便智慧物流 · 圖像化玩法全面升級",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_8_0_release.jpg",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: 1795824000 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 text-amber-100 shadow-lg">
    <div class="flex items-center gap-2 mb-2">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black uppercase tracking-wider">VERSION 8.0</span>
      <span class="text-xs text-[#FDE68A] font-mono font-bold">MAJOR UPDATE</span>
    </div>
    <h3 class="text-lg sm:text-xl font-black text-white mb-2">🎉 P+Carder 公測版 8.0 旗艦升級正式上線！</h3>
    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
      本次 8.0 里程碑全面強化<strong>「銀行級防作弊安全架構」</strong>、<strong>「7-11 交貨便智慧物流」</strong>與<strong>「暗黑曜石 × 香檳金圖像化介面」</strong>三大體驗，從抽卡、回收、出貨到行動端瀏覽全面革新，打造最安心、最順手的頂級收藏平台。
    </p>
  </div>

  <div class="space-y-3">
    <h4 class="text-base font-black text-[#FDE68A]">本次 8.0 版本五大核心亮點</h4>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/35 space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">1. 銀行級防作弊架構 ＋ 後端原子交易</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          收藏庫轉點、拼卡轉盤、直購、出貨退單與 VIP 兌換碼全面改由後端原子交易執行；搭配 Cloudflare Turnstile 無感人機驗證與金流 SHA-256 簽章核對，徹底守護每一筆點數與卡片資產。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">2. 7-11 交貨便智慧物流 ＋ 一鍵查貨態</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          出貨申請支援 7-11 官方門市與 6 碼店號即時自動查詢，會員中心同步新增「一鍵查貨態」捷徑，實體珍藏卡片寄送進度隨時掌握。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">3. 圖像化 God Pack 玩法說明 ＋ 首頁全新視覺</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          全新設計暗黑曜石 × 香檳金圖解版「God Pack 一番賞 玩法說明」與 3D 質感 4 步驟新手指南；首頁升級「Get God Pack」主按鈕，卡池卡片全面優化無鋸齒外觀與剩餘抽數進度線。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">4. 行動端體驗與站內公告全面精修</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          修復手機版頂部頭像擠壓問題，將站內公告小鈴鐺移至右下浮動鈕與頭像選單；精簡「全部卡池」與「收藏庫」分類列，並優化「卡展行事曆」手機單頁可視比例。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5 md:col-span-2">
        <div class="text-xs font-black text-[#FDE68A]">5. 實體卡片庫存代碼對應 ＋ 雙面精準建檔</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          導入專屬「庫存代碼」管理與正反面 AI 獨立邊框偵測建檔流程，確保每一張上架實體卡片與線下 24H 恆溫防潮環境 100% 精準對應、出貨零誤差。
        </p>
      </div>
    </div>
  </div>

  <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <span class="text-slate-300">想查看完整的版本演進紀錄與細項更新？</span>
    <a href="/changelog" class="inline-flex items-center gap-1 text-[#FDE68A] hover:text-amber-200 font-bold underline shrink-0">
      前往更新日誌 &rarr;
    </a>
  </div>
</div>`
  },
  {
    id: "official-v75-release",
    title: "🔥【歷史更新】P+Carder 公測版 7.5 上線！3D 扇形多抽開包 · 追蹤卡池尾盤提醒 · 極速秒開全面進化",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_7_5_release.jpg",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 86400 * 7 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/40 text-amber-100 shadow-lg">
    <div class="flex items-center gap-2 mb-2">
      <span class="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black uppercase tracking-wider">VERSION 7.5</span>
      <span class="text-xs text-[#FDE68A] font-mono font-bold">MAJOR UPDATE</span>
    </div>
    <h3 class="text-lg sm:text-xl font-black text-white mb-2">🎉 P+Carder 公測版 7.5 全面進化上線！</h3>
    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
      本次更新聚焦於<strong>「開包爽感」</strong>、<strong>「尾盤盯盤效率」</strong>與<strong>「全站極速載入」</strong>三大核心體驗！無論是手機 APP 還是電腦版，皆已全面升級為暗黑曜石 × 香檳金視覺，讓每一抽都更順暢、更透明、更有儀式感。
    </p>
  </div>

  <div class="space-y-3">
    <h4 class="text-base font-black text-[#FDE68A]">本次 7.5 版本五大核心亮點</h4>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/30 space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">1. 3D 扇形立體卡包堆 ＋ 大獎壓軸開獎</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          3 抽、10 抽以上不再只有單包！開包舞台將自動展開多包扇形立體牌堆並依真實色階著色，同步顯示本輪各色包數預告，系統更會自動把金包、SP 黑包與最後賞留到最後壓軸登場。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">2. 我的追蹤卡池 ＋ 尾盤狙擊提醒</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          每個卡池皆可一鍵加入「我的追蹤」，當追蹤機台進入尾盤（剩餘 ≤ 20% 或 ≤ 15 抽）時，列表頂部將自動跳出尾盤狙擊提醒；同步新增分類膠囊、剩餘最少排序與五色方塊直看卡表。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">3. 全站極速秒開引擎 ＋ 全新主題插畫</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          重構抽卡、拼卡、福袋、收藏庫與會員中心的資料快取架構，頁面切換幾乎 0 等待！同時全面換上 5 款全新高動態香檳金主題卡池插畫，視覺更活潑立體。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5">
        <div class="text-xs font-black text-[#FDE68A]">4. 買回估值全面同步 ＋ 會員階級 P 幣回饋</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          收藏庫直接顯示實際買回鑽石估值，一鍵即時入帳！GodPack 一番賞 C/D 賞與拼卡專區享 9 折買回、其他模式 8 折買回（GodPack 另加贈最高 10% 會員階級 P 幣回饋），普／特卡固定 40 鑽秒換。
        </p>
      </div>

      <div class="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-1.5 md:col-span-2">
        <div class="text-xs font-black text-[#FDE68A]">5. 會員推薦碼完整啟用 ＋ 會員中心與新手指南升級</div>
        <p class="text-xs text-slate-300 leading-relaxed">
          開啟個人專屬推薦碼邀請好友註冊，雙方皆享紅利 P+ 與免費抽卡券！會員中心亦新增出貨物流單號一鍵複製與快捷儲值入口，並推出全新圖文版「新手玩法指南」與暗黑香檳金 APP 安裝提示。
        </p>
      </div>
    </div>
  </div>
</div>`
  },
  {
    id: "official-v6-release",
    title: "🔥【歷史里程碑】P+Carder 公測版 6.0！100% 現貨在庫承諾 · 密碼學機率驗證 · 3D 沉浸紅包福袋舞台",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_6_release.jpg",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 86400 * 14 },
    content: `<div class="space-y-5 text-slate-200">
  <div class="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-cyan-500/10 border border-amber-500/30 text-amber-200 shadow-lg">
    <div class="flex items-center gap-2 mb-2">
      <span class="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-wider">VERSION 6.0</span>
      <span class="text-xs text-amber-300 font-mono font-bold">OPEN BETA MILESTONE</span>
    </div>
    <h3 class="text-lg sm:text-xl font-black text-amber-300 mb-2">🎉 P+Carder 公測版 6.0 旗艦新里程碑正式上線！</h3>
    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
      感謝廣大卡迷與玩家熱情支持！從公測版 5.0 至今，開發團隊聆聽社群深度反饋，全面完成了<strong>「100% 現貨在庫嚴選」</strong>、<strong>「Provably Fair 密碼學機率自主驗證」</strong>、<strong>「全新 3D 旋轉門紅包福袋展台」</strong>與<strong>「新手教學 & 公平驗證一體化」</strong>等重大功能迭代，為全台收藏家打造最真實、最透明、最純粹的極致玩卡殿堂！
    </p>
  </div>

  {/* 5.0 到 6.0 新增重大功能對照 */}
  <div class="space-y-3">
    <h4 class="text-base font-black text-white flex items-center gap-2">
      <span class="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse"></span>
      從 5.0 到 6.0：我們為您帶來了哪些全新升級？
    </h4>
    
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
      {/* 升級 1 */}
      <div class="p-3.5 rounded-2xl bg-gradient-to-br from-[#121c2e]/90 to-slate-950 border border-cyan-500/30 space-y-1.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-cyan-300 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
            1. 密碼學公平驗證（Provably Fair 100% 可驗證）
          </span>
          <span class="text-[10px] font-mono text-cyan-400/80 bg-cyan-950/60 px-2 py-0.5 rounded-full border border-cyan-500/20">SHA-256</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          杜絕黑箱與調包疑慮！每次開獎前已將伺服器雜湊碼（Server Hash）預先鎖定公示；開獎時注入用戶專屬隨機種子（Client Seed）與 Nonce，任何人皆可在「公平驗證中心」隨時回溯複算真實機率。
        </p>
      </div>

      {/* 升級 2 */}
      <div class="p-3.5 rounded-2xl bg-gradient-to-br from-[#1f1110]/90 to-slate-950 border border-amber-500/30 space-y-1.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-amber-300 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
            2. 100% 實體現貨在庫承諾 · 嚴謹恆溫保護
          </span>
          <span class="text-[10px] font-mono text-amber-400/80 bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-500/20">REAL VAULT</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          全面宣告核心理念：<strong>「有在庫才會上架，絕不先賣後買」</strong>！所有上架卡片均已在席實體庫存並數位建檔，存放在 24H 恆溫恆濕防潮環境；出貨採用高規格防潮卡膜、強固卡磚與防震保護盒安全快遞。
        </p>
      </div>

      {/* 升級 3 */}
      <div class="p-3.5 rounded-2xl bg-gradient-to-br from-[#1a0c1e]/90 to-slate-950 border border-rose-500/30 space-y-1.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-rose-300 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
            3. 3D 沉浸旋轉門紅包福袋舞台
          </span>
          <span class="text-[10px] font-mono text-rose-400/80 bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-500/20">3D STAGE</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          突破傳統扁平排版！福袋專區導入立體直立紅包袋 3D 旋轉舞台，流暢翻轉檢視封底賞品大獎、募集剩餘格數與保底成團進度；手機端亦針對握持高度全面上移優化。
        </p>
      </div>

      {/* 升級 4 */}
      <div class="p-3.5 rounded-2xl bg-gradient-to-br from-[#101918]/90 to-slate-950 border border-emerald-500/30 space-y-1.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-emerald-300 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            4. 拼卡選號微晶按鈕與視覺質感重構
          </span>
          <span class="text-[10px] font-mono text-emerald-400/80 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-500/20">ARENA DUEL</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          1/10 命運拼卡選號數字適度縮小更精煉（01~10 雙位數補零排版），搭配賽博微晶按鈕、動態漸層外發光以及命運老虎機雷射對齊導軌，開獎緊張刺激感大幅提升！
        </p>
      </div>

      {/* 升級 5 */}
      <div class="p-3.5 rounded-2xl bg-gradient-to-br from-[#161226]/90 to-slate-950 border border-purple-500/30 space-y-1.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-purple-300 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-purple-400"></span>
            5. 新手教學 & 公平驗證一體化極簡整合
          </span>
          <span class="text-[10px] font-mono text-purple-400/80 bg-purple-950/60 px-2 py-0.5 rounded-full border border-purple-500/20">ALL-IN-ONE</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          雙分頁整合視窗！整合純中文 4 步驟新手教學圖解（挑選開盒 ➔ 數位存庫 ➔ 現貨保護 ➔ 安全宅配）與 SHA-256 驗證工具，大幅精簡冗長文字，讓新進玩家 10 秒鐘輕鬆上手。
        </p>
      </div>

      {/* 升級 6 */}
      <div class="p-3.5 rounded-2xl bg-gradient-to-br from-[#181a10]/90 to-slate-950 border border-yellow-500/30 space-y-1.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-yellow-300 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-yellow-400"></span>
            6. 真實賽事自動抓取與機器人 OpenAPI 端點
          </span>
          <span class="text-[10px] font-mono text-yellow-400/80 bg-yellow-950/60 px-2 py-0.5 rounded-full border border-yellow-500/20">BOT OPENAPI</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          全面移除未開賽假賽事硬塞機制，設定每週一自動抓取真實焦點體育賽事與卡展資訊；開放 <code class="text-cyan-400 font-mono">/api/bot/pools</code> 免金鑰端點，支援 Google Spark / 機器人每日定時推送最新卡池情報！
        </p>
      </div>
    </div>
  </div>

  {/* 更新歷程回顧 */}
  <div class="space-y-3 pt-2">
    <h4 class="text-sm sm:text-base font-black text-white flex items-center gap-2">
      <span class="w-2 h-2 rounded-full bg-amber-400"></span>
      版本演進歷程回顧 (Version History)
    </h4>
    <div class="text-xs space-y-1.5 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 font-medium leading-relaxed">
      <p><span class="text-amber-400 font-bold">【公測版 6.0】</span>100% 現貨在庫承諾、Provably Fair 密碼學機率驗證、3D 旋轉門紅包福袋、拼卡選號微晶按鈕、新手教學驗證一體化、機器人 OpenAPI。</p>
      <p><span class="text-cyan-400 font-bold">【公測版 5.0】</span>雙面 2.5x 視網膜數位放大鏡、Cyberpunk 2.0 擬態風格、已回收數位資產庫、AI 價格推薦演算法。</p>
      <p><span class="text-purple-400 font-bold">【公測版 1.1】</span>已回收資產管理、福袋重製退款邏輯修正、物理真實卡片翻轉視距。</p>
      <p><span class="text-slate-300 font-bold">【公測版 1.0】</span>公開測試版全面啟動、收藏庫點擊觸發優化、Firestore 效能飛躍。</p>
    </div>
  </div>

  {/* 底部行動呼籲 */}
  <div class="p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-transparent border border-amber-500/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div>
      <span class="text-amber-300 font-bold">🎉 公測版 6.0 限時狂歡：</span>
      <span class="text-slate-300">每日簽到贈送雙倍紅利，完成首抽更可於個人收藏庫體驗無損折現轉點與極速出庫！</span>
    </div>
    <a href="/changelog" class="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-bold underline shrink-0">
      查看完整更新日誌 &rarr;
    </a>
  </div>
</div>`.trim()
  },
  {
    id: "official-v5-release",
    title: "🚀【歷史更新】P+Carder 公測版 5.0 旗艦版本全面上線！全方位微距放大鏡與資產安全革新",
    category: "版本更新",
    type: "image",
    imageUrl: "/version_5_release.jpg",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 86400 * 7 },
    content: `<div class="space-y-4 text-slate-200">
  <div class="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-slate-300">
    <h3 class="text-base font-bold text-amber-400 mb-1">P+Carder 公測版 5.0 歷程存檔</h3>
    <p class="text-xs leading-relaxed">
      公測版 5.0 正式導入 2.5x 微距放大鏡檢視、午夜深藍全息玻璃擬態 2.0、已回收獨立資產管理體系以及 AI 營運價格推薦演算法。
    </p>
  </div>
</div>`.trim()
  },
  {
    id: "official-security-rules",
    title: "🛡️【系統公告】P+Carder 數位資產防護與公平抽卡機率披露準則",
    category: "系統公告",
    type: "text",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 86400 },
    content: `<div class="space-y-3 text-xs sm:text-sm text-slate-300">
  <p>P+Carder 始終堅持「公開透明、機率披露、數位存證」的最高運作準則：</p>
  <ul class="list-disc pl-5 space-y-1.5">
    <li><strong>實時卡池公示</strong>：每一款卡池的大獎清冊、剩餘包數與機率完全即時公開，無任何後台操控。</li>
    <li><strong>資產安全鐵壁</strong>：使用者的卡片資產與帳戶點數受 Firestore 頂級安全規則保護，嚴格防禦任何非授權篡改。</li>
    <li><strong>實物兌換保障</strong>：抽中之稀有實體球員卡支援防偽包裝寄送，提供完整的拆盒拆卡公證錄影。</li>
  </ul>
</div>`.trim()
  },
  {
    id: "official-vip-privilege",
    title: "👑【活動快訊】VIP 榮耀階級圖譜升級與專屬星芒光暈開放體驗",
    category: "活動快訊",
    type: "text",
    isPinned: false,
    isMarquee: false,
    createdAt: { seconds: Math.floor(Date.now() / 1000) - 172800 },
    content: `<div class="space-y-3 text-xs sm:text-sm text-slate-300">
  <p>全新 VIP 階級特權現已開放！玩家累積充值與抽卡活躍度，即可解鎖對應階級頭像框、Progressive Aura 動態星芒光暈，並享有專屬手續費減免與每日簽到雙倍紅利回饋。</p>
  <p>前往「會員中心 &gt; VIP 榮耀特權」即可查看您目前的階級進度與專屬權益！</p>
</div>`.trim()
  }
];
