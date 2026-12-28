
'use client';

import { Card,CardContent,CardHeader,CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { History,CheckCircle2,ChevronLeft,Zap,ShieldCheck,Palette,Bug,Globe } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getAppVersionFromSystem } from '@/lib/version';
import { useSystemConfig } from '@/components/providers/system-config-provider';

interface ChangeLogItem {
  version: string;
  title: string;
  type: 'feature' | 'fix' | 'ui' | 'security' | 'seo';
  changes: string[];
}

const changelogData: ChangeLogItem[] = [
  {
    version: "OPEN BETA 16.7 (最新更新)",
    title: "每日免費賓果大樂透、24H 智慧 AI 客服、首頁神卡大獎秀、新手圖解導覽與伺服器端防透視明池盲包全面升級",
    type: "feature",
    changes: [
      "🎯 每日免費賓果大樂透（Daily Bingo）全新上線：每日開放免費選號參與開獎（每晚 21:00 開出多階鑽石好禮，頭獎最高 300 鑽），同步公開歷史中獎名單與加密開獎雜湊，天天免費拼手氣。",
      "🤖 24H 智慧 AI 客服助手登場（站內 × LINE 雙通道）：內建專屬小幫手即時解答出貨日與運費、卡片買回折數、玩法規則與公平驗證，登入後更支援一鍵查詢個人出貨訂單進度，並無縫銜接真人客服。",
      "🏆 首頁「近期神卡大獎秀」× 許願／一番賞互動新手導覽：首頁新增即時大獎展廳輪播，同步展示 Wish Pack 與 GodPack 真實神卡開箱戰績；進入抽卡專區前提供 3 步驟圖像化快速指南，新手 10 秒上手。",
      "🛡️ 伺服器端「防透視明池盲包」架構升級（Anti-Peek API）：全面強化卡池資料安全邊界，未完售前嚴格隔離單張卡片剩餘明細與未解封隱藏 SP 卡真身，僅透過安全 API 公開各包色剩餘總數與即時機率，徹底杜絕抓包透視。",
      "✉️ 雙向站內信箱 × 卡展分享圖卡 × 全站體驗精修：新增會員雙向站內信收發中心、卡展日曆鄰近距離定位與一鍵生成黑金卡展情報分享圖卡；同步新增許願／一番賞隨時可開啟的圖解教學與單卡詳情視窗，行動端導覽與儲值體驗全面精修。"
    ]
  },
  {
    version: "OPEN BETA 15.9.3",
    title: "一番賞撿漏警報、許願卡包懶人組合、大獎 9:16 炫耀戰績圖、首儲加贈抽卡券、永久會員編號與全站體驗減法精修",
    type: "feature",
    changes: [
      "🔥 一番賞撿漏警報：大獎（A 賞／SP 賞／最後賞）仍在且剩餘包數低於 25% 時，卡池自動亮起香檳金「撿漏尾盤」徽章並支援一鍵篩選，尾盤全包收割一目了然。",
      "✨ 許願卡包「官方懶人組合」一鍵套用：在 Step 1 直接提供「小資高勝率試水包」、「巨星高價狙擊包」、「頂級神卡搏大獎包」三組動態配方，一鍵自動挑選現貨卡片並套用推薦單抽價。",
      "📸 開出大獎一鍵生成 9:16 炫耀戰績圖：抽中 A 賞、SP 賞、最後賞或高價神卡時，結算頁支援一鍵產出黑金 9:16（IG 限動／LINE 群組）戰績卡，含卡片實圖、爆擊倍數與專屬推薦碼。",
      "🎁 首儲限定加碼誘因：新會員首次儲值不限金額，交易完成自動加贈「免費抽卡券 ×1」，儲值中心與頂部餘額列同步清晰提示。",
      "🌠 永久固定會員編號（PC-XXXX）× 近 30 分鐘登入玩家流星星空：全站前後台統一顯示永久編號不跳號，近 30 分鐘活躍玩家化作香檳金流星劃過背景夜空。",
      "⚡ 全站減法精修與開獎／轉點／出貨核心修復：首頁新增一鍵直達許願／一番賞捷徑、規則改預設單行收合、會員中心依高頻動線重排；並全面修復隨機卡轉點、挑號券模式、多卡出貨 1MB 上限、一番賞密籤同步與後台多層快取省流。"
    ]
  },
  {
    version: "OPEN BETA 15.0",
    title: "許願卡包三難度旗艦進化、神秘卡包二選一互動開局、智慧差額儲值與全站上線級安全加固",
    type: "feature",
    changes: [
      "Wish Pack 許願池三難度全面升級：初級小資場（100 鑽起・每 50 鑽一階）、中級經典場（自選 1～10 張 A 賞＋精準整數目標機率與真實上限動態標示）、高級決戰場（A＋B 賞自由混搭 2～10 張全池自選實卡，單張最高可自訂至 90%！），並全面統一 50 鑽倍數與整數機率拉桿手感。",
      "首頁「Get Your Pack 神秘卡包二選一」全新開局：點擊首頁主按鈕即跳出兩包暗黑曜石金神秘卡包二選一，打開瞬間揭曉今日戰場並自動直奔「許願卡包」或「一番賞池」。",
      "全站極簡四字導覽與行動端介面大精修：電腦版統一為「許願卡包｜一番賞池｜卡展日曆｜我的卡庫」，手機底部同步極簡化為「許願｜一番賞｜卡展｜卡庫｜會員」，首頁副標精煉為「線上抽卡 × 自選許願 × 公鏈存證」。",
      "智慧差額儲值 × 透明買回體驗升級：鑽石儲值中心升級差額快速推薦、即時試算加碼贈鑽與 VIP 升級進度條、支援一鍵快付與 PAYUNi 安全返回機制；賣回規則全面透明（GodPack 一番賞 90%・Wish Pack 許願卡包 85% 即時換鑽，賣回卡片自動回補許願池庫存）。",
      "SHA-256 公平驗證 × Base 公鏈存證 × 上線級資安全面封口：每筆開獎採 Provably Fair 公開雜湊並定期打包上鏈存證；全面強化 Firestore 安全規則、VIP 每日寶箱實體卡入庫、買回交易防雙賣鎖定、電子寄售簽約加密存證與全站 SEO／安全標頭。"
    ]
  },
  {
    version: "OPEN BETA 14.0",
    title: "Wish Pack 許願自組卡包正式登場、三步驟行動端選卡流程與全站速度優化",
    type: "feature",
    changes: [
      "全新推出「Wish Pack 許願自組卡包」核心玩法，支援自選高價 A 賞目標池、定價／定率雙模式自由試算、免費鎖定保護與組合分享連結。",
      "全面優化手機版 STEP 1～3 選卡、開包與讀取消失提示，大幅縮減前後台卡池讀取時間與圖片快取效能。",
      "改版全站常見問題教學（FAQ）與交易紀錄分類，聚焦「許願卡包、一番賞池、卡展日曆」三大核心體驗。"
    ]
  },
  {
    version: "OPEN BETA 13.0",
    title: "3D 旋轉卡包舞台、每日幸運轉盤、VIP 專屬卡池、拼卡保底球員卡與銀行級防作弊安全封口",
    type: "feature",
    changes: [
      "3D 旋轉卡包舞台與流暢開包體驗：抽卡大廳全新推出立體箔膜卡包旋轉展台，支援點擊卡片任意處秒速翻開、Blez 盲盒全面對標 GodPack 一番賞召喚動畫，全站賞別統一為 A賞／B賞／C賞。",
      "每日幸運轉盤取代傳統簽到：全新暗黑曜石 × 香檳金每日免費轉盤（台灣時間 00:00 重置），後台可自由設定紅利 P+ 與鑽石獎項機率並即時試算期望值。",
      "VIP 專屬卡池與獨立分類：抽卡大廳新增獨立「VIP」分類（不混入全部卡池），支援嚴格同等級專屬抽卡限制（不可跳級或降級）。",
      "拼卡保底隨機球員卡 × 全站消費 P+ 回饋：拼卡未中大獎保底送 10 鑽隨機球員卡，全站任意鑽石消費即時依 VIP 等級回饋紅利 P+，抽卡與拼卡結算畫面同步顯示本次回饋。",
      "行動端極致優化與 GPU 轉場：手機版拼卡與收藏庫升級一排四張精簡排版，全站新增純 GPU 合成頁面微浮出轉場與香檳金流光進度條，並於首頁新增可由後台自由切換的精選活動橫幅與進站跳窗。",
      "銀行級防作弊與 Firestore 規則封口：鎖死 Provably Fair 未公開 serverSeed、封鎖用戶端竄改 level 欄位，並為一番賞挑號模式建立私有秘密籤表（未開出號碼完全隱藏獎項）。"
    ]
  },
  {
    version: "公測版 10.0",
    title: "7 階高訂 VIP 徽章、20 項成就紅利、小視窗免跳頁儲值、出貨點擊看卡圖與全站銀行級安全架構升級",
    type: "feature",
    changes: [
      "7 階高訂立體 VIP 榮譽徽章與雙榜排行榜：全新繪製 7 階精雕金屬 VIP 徽章，於會員名稱旁即時展示階級與回饋率；推出 20 項互動成就牆（支援單領與一鍵全領 P+ 紅利）及全服「消費實力榜 × 成就榮譽榜」Top 20 與我的即時名次列。",
      "SP 賞集氣解封機制 × 前段破冰加碼 P+ 紅利：後台可彈性設定 SP 解封門檻（預設 20%，支援 0%–50%）與破冰首抽 P+ 紅利加碼；神秘 SP 賞升級為 3D 黃金大問號封印卡主視覺，且預定開賣卡池支援即時倒數自動開放。",
      "獨立小視窗安全儲值 × 出貨明細點擊看大圖：PAYUNi 儲值改為置中獨立小視窗結帳（原抽卡頁不中斷，入帳瞬間自動關窗同步餘額）；會員中心「出貨管理」展開明細直接顯示真實卡名與縮圖（相容舊運單），點擊卡片可放大檢視正／背面高解析圖片。",
      "抽卡單列極簡控制列 × 全方位流星星空背景：GodPack 一番賞分類頁籤、搜尋框與下拉排序（最新／最舊／搶尾盤／高價／低價）整合為單列；全站背景流星升級為多角度全方位輕盈劃過；卡展行事曆支援「一鍵加入 Google 日曆」與 0ms 零閃爍快取；手機版常見問題改為橫滑卡片並補齊平板寬度導覽列。",
      "後台卡片完整履歷與帳務營運升級：卡片總管新增「卡片紀錄」完整追蹤管理員異動、玩家抽中與賣回轉點；會員詳情新增累計儲值與累計消費統計並修復交易紀錄捲動；儲值管理新增待付款／失敗篩選與對帳 KPI；優惠券管理正式串通前台領券中心兌換。",
      "銀行級全站資安與防作弊封口：每日簽到、出貨申請、命運轉盤領獎、團拆購買、幸運福袋與拼卡轉盤全面遷移至伺服器端 Admin SDK 原子交易；統一全站活動加倍與限抽為台灣時區（UTC+8），封堵免費券超抽、出貨重複退款與跨日 Hydration 風險。"
    ]
  },
  {
    version: "公測版 9.5",
    title: "導航橫移轉場、拼卡同頁直達體驗、30% 最後賞提醒與圖文並茂玩法指南全面升級",
    type: "ui",
    changes: [
      "導航橫移滑動轉場與拼卡同頁下滑體驗：頂部主導航列切換依頁籤順序呈現左右橫移滑動轉場；拼卡專區點選主題後直接平滑下滑至對應主題專區開拼，不再額外跳頁。",
      "GodPack 一番賞順序優化與 30% 最後賞提醒：調整賞別排列為「金包（A）→ 黑金包（SP）→ 銀包（B）→ 銅包（C）→ 星光包（D）」，並將最後賞移至卡表底部壓軸，當卡池剩餘 ≤ 30% 時自動顯示搶包衝刺倒數提醒。",
      "圖文並茂玩法百科與極簡「關於我們」：常見問題「三大核心機制」與「Provably Fair 公開公平驗證」全面升級為 3D 質感圖文卡片；「關於我們」精簡為純淨滑動字卡，全站實體保存文案統一調整為「24H 恆溫防潮環境」。",
      "行動端版面精修與標題層次統一：放大手機版左上角品牌 Logo、統一「GodPack 一番賞」與「卡展行事曆」獨立標題視覺與間距、優化會員中心三鈕平行排版與收藏庫工具列，並消除分類列水平捲軸。",
      "買回機制與後台卡片總管升級：所有買回與 SP 保底回收卡片皆即時釋放回後台自由調用並保留買回次數紀錄；後台卡片管理列表新增「庫存編號」獨立排序欄位、彈窗頂部保存按鈕與狀態同步修正。"
    ]
  },
  {
    version: "公測版 9.0",
    title: "暗黑曜石 × 香檳金全站尊榮一體化美學、全新金屬品牌標誌與橫向卡牌自動適配",
    type: "ui",
    changes: [
      "全新品牌識別與全站一體化展櫃架構：換上專屬金屬香檳金「P+CARDER」品牌 Logo 與「抽卡，從來不只是抽卡而已」標語；將收藏庫（私人尊榮收藏庫）、會員中心（5 分頁分流主控台）、卡展行事曆、抽卡大廳、拼卡與獎品專區、直播團拆、最新消息、常見問題與登入畫面全面升級為一體成形的暗黑曜石 × 香檳金精雕展櫃。",
      "五色卡包全面升級與即時機率直顯：正式定名為「黑金包（SP賞）／金包（A賞）／銀包（B賞）／銅包（C賞）／星光包（D賞）」並打造 5 款專屬金屬箔包開獎視覺；機台五色方塊下方直接公開各包剩餘數量與即時抽取機率。",
      "命運轉盤拼卡奢華升級：轉盤選中扇區與號碼鍵盤升級為拉絲香檳金屬光澤，彈窗改為固定頂部標題列 × 轉盤聚光舞台 × 底部一體化選號控制台；同步升級點數儲值、簽到領券、站內公告與玩法說明彈窗。",
      "橫向卡牌智慧顯示與後台雙面旋轉建檔：前台卡池自動偵測橫向球星卡並給予更寬廣的置中展示框架；後台新增正反面獨立 90° 旋轉與直／橫向標記功能，橫卡不再被迫直立顯示。",
      "行動端排版與流暢體驗全面精修：修復站內公告、儲值與轉盤等彈窗在手機窄螢幕的邊距與捲動問題；調慢大獎跑馬燈滾動速度提升閱讀舒適度，並將右下角客服、社群、公告與直播整合為單一可收合快捷選單。"
    ]
  },
  {
    version: "公測版 8.0",
    title: "銀行級防作弊架構、7-11 交貨便智慧物流、圖像化玩法與極速入庫全面升級",
    type: "security",
    changes: [
      "銀行級全站安全與防作弊升級：收藏庫轉點、拼卡轉盤、直購、出貨退單與隱藏 VIP 兌換碼全面改由後端 Admin SDK 原子交易執行；Firestore 規則徹底鎖死前端偽造卡片與新帳號點數篡改，並串接 Cloudflare Turnstile 無感人機驗證與金流 SHA256 簽章／金額核對。",
      "7-11 交貨便智慧物流體系：出貨申請支援即時官方門市／6 碼店號自動查詢，會員中心新增一鍵「查貨態」捷徑，後台同步支援官方範本 Excel 一鍵批次匯出與寄件資訊管理。",
      "God Pack 卡池視覺與圖像化玩法升級：優化卡池無鋸齒曜石香檳金外觀、全新精選卡池徽章與剩餘抽數進度線；新增圖像化「God Pack 一番賞 玩法說明」彈窗，並以 Portal 重構手機版跳窗置中體驗；首頁升級「Get God Pack」主按鈕與全新 3D 質感 4 步驟玩法指南。",
      "行動端版面與互動全方位精修：修復手機版頂部頭像擠壓跑版，將站內公告小鈴鐺移至右下浮動鈕與頭像選單；精簡「全部卡池」與「收藏庫」多餘分類列，並微調手機版「卡展行事曆」單頁可視比例。",
      "後台卡片庫存代碼與 47 組預查卡表極速入庫：卡片全面新增「庫存代碼」欄位方便與現場實卡對應搜尋；上傳工作台改為「先傳正反面」6 步 SOP，並內建預查卡表組別一鍵位置對齊帶入；同步修復後台 AI 聯網查價、賽事與卡展同步機制。"
    ]
  },
  {
    version: "公測版 7.5",
    title: "3D 扇形多抽開包、追蹤尾盤提醒、極速秒開引擎與推薦碼全面升級",
    type: "feature",
    changes: [
      "3D 扇形立體卡包堆與大獎壓軸開獎：3 抽／10 抽以上自動展開多包扇形立體堆疊並依真實卡包色階著色，搭配色階數量預告列，系統自動由小獎排至金包／SP 黑包／最後賞壓軸登場。",
      "我的追蹤卡池與尾盤狙擊提醒：卡池新增一鍵追蹤與「我的追蹤」篩選膠囊，追蹤機台進入尾盤（剩餘 ≤ 20% 或 ≤ 15 抽）即自動於頂部提醒；新增分類篩選、剩餘最少排序與五色方塊直看卡表。",
      "全站極速秒開快取引擎：全面改用跨頁按需批次查詢與記憶體快取，主題卡池、全部卡池、福袋、收藏庫與會員中心切換皆大幅提速；換上全新 5 款動態香檳金主題卡池插畫。",
      "透明買回估值同步與會員回饋升級：收藏庫直接呈現實際買回鑽石數（GodPack C/D 賞與拼卡專區 9 折、其他模式 8 折，GodPack 另享會員階級最高 10% P 幣回饋），前後一致無落差。",
      "會員推薦碼、會員中心與行動端全方位精修：完整化專屬推薦碼啟用與好友綁定發獎流程；會員中心新增物流單號一鍵複製與快捷儲值；升級新手玩法指南、PWA 安裝卡並修復手機版彈窗與系統列顯示。"
    ]
  },
  {
    version: "公測版 7.0",
    title: "GodPack 五色一番賞、看盤數據分析與暗黑曜石視覺全面升級",
    type: "feature",
    changes: [
      "GodPack 五色一番賞與智能配平引擎：導入金／黑／銀／銅／白五色盲盒分級（A／SP／B／C／D／最後賞），卡池分子隨實際庫存即時同步，並支援配平單抽價雙向連動。",
      "機台看盤明細與價值排序升級：看盤明細完整呈現五色卡包剩餘數量與各卡包即時抽取機率分析；卡池卡片依估值由高到低優先展示，大獎一目了然。",
      "球員卡買回與階級加碼回收體系：球員普／特卡固定 40 鑽快速買回；其他實體卡快速轉點升級為「8 折回收＋會員階級回饋 % 數 P 點」。",
      "紅利加倍活動自動排程：活動到期後自動關閉總開關，全站頂部廣播消息欄亦同步自動隱藏，確保活動資訊精準即時。",
      "暗黑曜石 × 香檳金視覺純淨化：全面統一高質感暗黑曜石與香檳金介面規範，優化跑馬燈排版、精簡收藏庫與開獎確認流程，並強化後台系統安全鎖與店家保護機制。"
    ]
  },
  {
    version: "公測版 6.0",
    title: "現貨在庫承諾、密碼學機率驗證與 3D 沉浸舞台全面實裝",
    type: "feature",
    changes: [
      "100% 實體現貨在庫承諾：宣告『有在庫才會上架，絕不先賣後買』，全站卡片均已在席實體入庫並存放於 24H 恆溫防潮環境。",
      "Provably Fair 密碼學機率自主驗證：導入 SHA-256 / HMAC 加密演算法，開獎前預鎖 Server Hash、開獎注入 Client Seed，公式開源可隨時回溯複算。",
      "3D 沉浸旋轉門紅包福袋舞台：福袋專區導入立體旋轉門卡袋舞台，立體翻轉檢視封底賞品大獎，並針對手機端高度優化垂直握持視角。",
      "1/10 拼卡選號微晶按鈕美學升級：選號數字適度縮小更精煉（01~10 補零排版），搭配賽博微晶按鈕、粉紅霓虹漸層與老虎機雷射標線。",
      "新手教學 & 公平驗證一體化雙分頁：整合純中文 4 步圖解指南（挑選開盒➔數位存庫➔現貨保護➔安全宅配）與驗證計算機，文字大幅精簡。",
      "真實賽事自動抓取與機器人 OpenAPI：移除假賽事硬塞機制，每週一定期同步真實賽程；開放 /api/bot/pools 免金鑰卡池日報查詢端點。"
    ]
  },
  {
    version: "公測版 5.0 (旗艦版)",
    title: "數位資產全息革命與微距放大鏡全面降臨",
    type: "feature",
    changes: [
      "新增「全方位數位放大鏡」：首創卡片正面與背面 2.5x 視網膜微距放大檢視，完美呈現金屬壓紋與防偽編號。",
      "全息玻璃擬態 2.0 介面升級：午夜深藍磨砂材質搭配霓虹青（#06B6D4）與傳奇金（#EAB308），營造頂級實體拆盒感。",
      "建立「已回收資產獨立管理體系」：卡片轉點自動歸檔，全站唯一識別碼防竄改防誤刪。",
      "導入「AI 營運價格推薦演算法」：即時運算卡池總價值與期望值，提供科學化的一抽/三抽定價策略。",
      "行動端體驗全面進化：手機版 2x2 四宮格拼卡規則導覽、VIP 橫向榮耀階級圖譜、頂部一體化點數加值彈窗。"
    ]
  },
  {
    version: "1.1 (功能升級)",
    title: "數位資產管理與系統穩健性強化",
    type: "feature",
    changes: [
      "新增「已回收」資產管理：支援卡片轉點後自動進入回收區，並提供管理員手動調整狀態之功能。",
      "強化資產安全保護：導入刪除前檢查機制，防止誤刪已分配至抽卡機、福袋或拼卡活動中的卡片。",
      "修復福袋重製退款邏輯：修正福袋活動手動重製時的點數與鑽石退還機制，並同步更新交易流水紀錄。",
      "優化卡片翻轉體驗：調整卡片翻轉縮放比例與視距，使數位卡片檢視更具物理真實感。",
      "優化預覽視窗佈局：調整全站卡片預覽對話框之標題權重與間距，解決行動裝置標題跑版問題。"
    ]
  },
  {
    version: "1.0 (公開測試)",
    title: "公開測試版全面啟動：體驗優化",
    type: "feature",
    changes: [
      "優化收藏頁：移除原有的自動放大效果，改為點擊後觸發，大幅提升瀏覽流暢度。",
      "優化收藏頁卡片懸停體驗：非翻轉模式卡片新增「預覽放大鏡」懸停提示，直觀標示可檢視資產。",
      "服務條款全面更新：修正條款細節，更新生效日期至最新版本。"
    ]
  },
  {
    version: "7.4.5",
    title: "使用者體驗深度優化與介面整合",
    type: "ui",
    changes: [
      "優化 VIP 頁面手機版佈局：將「榮耀階級圖譜」改為橫向卡片，大幅減少垂直滾動。",
      "簡化 VIP 頁面「每日簽到」與「紅利點數」區塊，採用緊湊的上下排列設計。",
      "優化手機版拚卡專區遊戲規則，改為 2x2 四宮格佈局，提升資訊閱讀效率。",
      "整合導覽列點數顯示與加值功能，實現一體化設計，並優化彈出視窗佈局。",
      "調整「全部卡片」區塊佈局，將標題移至右側並縮減間距，提升整體視覺整齊度。"
    ]
  },
  {
    version: "7.4.4",
    title: "數位資產檢視與營運效率革命",
    type: "feature",
    changes: [
      "新增「全方位數位放大鏡」：支援卡片正面與背面 2.5x 高倍率檢視，完美呈現球員卡細節。",
      "導入「AI 營運價格推薦系統」：自動計算獎項總價值，提供科學化的一抽與三抽售價建議。",
      "重構「卡片預覽佈局」：名稱移至頂部並支援自動換行，比例縮減 1/3 以解決行動裝置跑版問題。",
      "優化「視覺純淨度」：移除卡片側邊黑塊與名稱遮罩，實現 100% 藝術圖像露出。",
      "優化手機版 Header 點數間距與返回按鈕位置，解決介面重疊並提升操作舒適度。"
    ]
  },
  {
    version: "7.4.3",
    title: "榮耀成就系統與視覺巔峰升級",
    type: "ui",
    changes: [
      "全面升級 VIP 階級頭像，引入 Progressive Aura (進階光暈) 與動態星芒特效。",
      "優化成就牆視覺層次，大幅提升「未解鎖成就」之辨識度與可讀性。",
      "調整全站遊戲專區為「扁平化一行四個」網格佈局，極大化寬螢幕視野。",
      "強化「卡片唯一資產制」邏輯，確保資產在全專區之獨特性與即時銷毀機制。"
    ]
  },
  {
    version: "7.4.2",
    title: "全球搜尋與 SEO 指數優化",
    type: "seo",
    changes: [
      "建構全站 JSON-LD 結構化資料 (Organization & WebSite)，提升 Google 品牌呈現。",
      "整合動態 Sitemap 自動生成系統與 Robots.txt 爬蟲權限規範。",
      "優化 Open Graph 與 Twitter Cards 社交分享標籤，支援美觀的預覽縮圖。",
      "修正頂部導覽鑽石餘額顯示間距，優化手機版操作寬鬆度。"
    ]
  },
  {
    version: "7.4.1",
    title: "核心品牌語更新與介面純淨化",
    type: "ui",
    changes: [
      "更新首頁品牌標語為「公開透明、機率披露、數位存證」。",
      "重構卡池獎項清冊，移除多餘英文標籤與剩餘量條，回歸純淨視覺。",
      "調整抽卡機台按鈕權重，引導高價值連抽操作。",
      "優化福袋募集進度線條，改用高對比實體線段呈現。"
    ]
  },
  {
    version: "7.4.0",
    title: "沉浸式全息 UI 升級",
    type: "ui",
    changes: [
      "全面升級全站頁面為玻璃擬態 (Glassmorphism) 風格。",
      "優化開獎前置流程，整合權益保障與即時金額確認。",
      "重構會員中心與收藏庫，強化資產視覺階級感。",
      "修復手機版分類導覽滑動體驗。"
    ]
  }
];

const typeStyles = {
  feature: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  fix: "bg-green-500/10 text-green-400 border-green-500/20",
  ui: "bg-amber-400/15 text-[#FDE68A] border-amber-300/35",
  security: "bg-red-500/10 text-red-400 border-red-500/20",
  seo: "bg-amber-500/10 text-amber-400 border-amber-400/20",
};

const typeIcons = {
  feature: Zap,
  fix: CheckCircle2,
  ui: Palette,
  security: ShieldCheck,
  seo: Globe,
};

export default function ChangeLogPage() {
  const { systemConfig } = useSystemConfig();
  const currentVersion = getAppVersionFromSystem(systemConfig);

  return (
    <div className="container py-12 md:py-20 max-w-4xl relative">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[320px] bg-amber-400/10 blur-[120px] pointer-events-none" />
      
      <div className="mb-12 flex flex-col md:flex-row md:items-end justify-between gap-4 relative z-10">
        <div className="space-y-2">
          <Button variant="ghost" asChild className="-ml-4 mb-2 hover:bg-white/[0.05] text-slate-300 hover:text-amber-200 font-bold">
            <Link href="/about"><ChevronLeft className="mr-2 h-4 w-4" /> 返回關於我們</Link>
          </Button>
          <div className="flex items-center gap-3">
            <div className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
            <h1 className="font-headline text-3xl sm:text-4xl font-black tracking-tight text-white flex items-center gap-3">
              <History className="h-9 w-9 text-[#FDE68A]" /> 更新日誌
            </h1>
          </div>
          <p className="text-slate-400 text-base sm:text-lg font-medium">紀錄 P+Carder 的成長軌跡與技術革新。</p>
        </div>
        <Badge variant="outline" className="h-9 px-4 font-code text-sm border-amber-300/40 text-[#FDE68A] bg-amber-400/10 rounded-full tabular-nums">
          CURRENT VER: {currentVersion}
        </Badge>
      </div>

      <div className="space-y-6 md:space-y-8 relative z-10">
        <div className="absolute left-[19px] top-4 bottom-4 w-px bg-white/[0.08] hidden md:block" />

        {changelogData.map((item, index) => {
          const Icon = typeIcons[item.type as keyof typeof typeIcons] || Bug;
          const isLatest = index === 0;
          return (
            <div key={item.version} className="relative md:pl-12 group animate-fade-in-up" style={{ animationDelay: `${index * 60}ms` }}>
              <div className={cn(
                "absolute left-0 top-2 w-10 h-10 rounded-full bg-[#0a0f1c] border items-center justify-center hidden md:flex transition-all z-10",
                isLatest
                  ? "border-amber-300/65 shadow-[0_0_20px_rgba(251,191,36,0.22)]"
                  : "border-white/[0.12] group-hover:border-amber-300/50"
              )}>
                <Icon className={cn("h-5 w-5", isLatest ? "text-[#FDE68A]" : "text-amber-300/80")} />
              </div>

              <Card className={cn(
                "bg-[#0a0f1c]/95 backdrop-blur-2xl border transition-all duration-300 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden relative",
                isLatest
                  ? "border-amber-300/45 border-t-2 border-t-amber-300/70"
                  : "border-white/[0.08] hover:border-amber-300/35"
              )}>
                <CardHeader className="p-5 sm:p-6 md:p-7 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Badge className={cn("px-2.5 py-0.5 font-black uppercase tracking-widest text-[10px] rounded-full border", typeStyles[item.type as keyof typeof typeStyles])}>
                        {item.type === 'seo' ? 'Search Engine' : item.type}
                      </Badge>
                      {isLatest && (
                        <Badge className="px-2.5 py-0.5 font-black text-[10px] rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-0">
                          LATEST
                        </Badge>
                      )}
                    </div>
                    <span className="text-sm sm:text-base font-black font-code text-[#FDE68A] tabular-nums">
                      VER {item.version}
                    </span>
                  </div>
                  <CardTitle className="text-lg sm:text-xl font-black text-white font-headline tracking-wide">{item.title}</CardTitle>
                </CardHeader>
                <CardContent className="p-5 sm:p-6 md:p-7 pt-0">
                  <ul className="space-y-2.5">
                    {item.changes.map((change, i) => (
                      <li key={i} className="flex items-start gap-3 text-slate-300 leading-relaxed text-sm font-medium">
                        <div className="h-1.5 w-1.5 rounded-full bg-amber-300 mt-2 shrink-0" />
                        <span>{change}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          );
        })}
      </div>

      <div className="mt-16 text-center space-y-4 py-10 border-t border-white/[0.08] relative z-10">
        <p className="text-slate-400 font-medium">感謝您的支持，我們會持續進化，打造最純粹透明的收藏殿堂。</p>
        <Button asChild className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black h-11 px-8 hover:brightness-105">
          <Link href="/">回首頁開始收藏之旅</Link>
        </Button>
      </div>
    </div>
  );
}
