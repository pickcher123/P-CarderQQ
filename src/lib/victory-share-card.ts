'use client';

/**
 * 9:16（1080×1920）暗黑曜石 × 香檳金 大獎戰績炫耀圖卡產生器
 * 專為 IG 限動與 LINE 群組分享設計：含卡片實圖、爆擊倍數、P+Carder 品牌與玩家推薦碼。
 */

export interface VictoryShareCardOptions {
  cardName: string;
  imageUrl?: string;
  tierLabel: string; // 例如：'最後賞限定' | 'SP 隱藏大獎' | 'A 賞爆擊' | 'GodPack 大獎'
  cardValue: number; // 估值 NT$
  singleDrawCost: number; // 單抽成本（鑽石）
  poolName?: string;
  playerName?: string;
  memberNo?: string;
  inviteCode?: string;
  siteHost?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadCorsImage(rawUrl?: string): Promise<HTMLImageElement | null> {
  if (!rawUrl || !rawUrl.trim()) return Promise.resolve(null);
  const url = rawUrl.trim();
  const safeUrl =
    url.startsWith('http://') || url.startsWith('https://')
      ? `/api/image-proxy?url=${encodeURIComponent(url)}`
      : url;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 8000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = safeUrl;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < chars.length; i++) {
    const test = current + chars[i];
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = chars[i];
      if (lines.length === maxLines - 1) {
        // 最後一行自動截斷加省略號
        let rest = current + chars.slice(i + 1).join('');
        while (ctx.measureText(rest).width > maxWidth && rest.length > 1) {
          rest = rest.slice(0, -1);
        }
        if (rest.length < current.length + chars.length - i - 1) {
          rest = rest.slice(0, -1) + '…';
        }
        lines.push(rest);
        return lines;
      }
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function renderVictoryShareCardBlob(
  opts: VictoryShareCardOptions
): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法初始化畫布');

  // 1. 深空曜石底色
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#070b14');
  bgGrad.addColorStop(0.45, '#0a0f1c');
  bgGrad.addColorStop(1, '#05080f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. 頂部與中央香檳金微光暈
  const topGlow = ctx.createRadialGradient(W / 2, 260, 40, W / 2, 260, 620);
  topGlow.addColorStop(0, 'rgba(253, 230, 138, 0.22)');
  topGlow.addColorStop(0.55, 'rgba(245, 158, 11, 0.06)');
  topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, 920);

  const midGlow = ctx.createRadialGradient(W / 2, 820, 60, W / 2, 820, 520);
  midGlow.addColorStop(0, 'rgba(253, 230, 138, 0.16)');
  midGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = midGlow;
  ctx.fillRect(0, 300, W, 1080);

  // 3. 精緻外框與頂部金線
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 44);
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const topLineGrad = ctx.createLinearGradient(160, 44, W - 160, 44);
  topLineGrad.addColorStop(0, 'rgba(253, 230, 138, 0)');
  topLineGrad.addColorStop(0.5, 'rgba(253, 230, 138, 0.95)');
  topLineGrad.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = topLineGrad;
  ctx.fillRect(160, 43, W - 320, 4);

  // 4. 官方品牌 Logo（優先載入高解析去背字標，失敗時自動降級文字字標）
  const [logoImg, cardImg] = await Promise.all([
    loadCorsImage('/pcarder-logo-wordmark-transparent.png'),
    loadCorsImage(opts.imageUrl),
  ]);

  ctx.textAlign = 'center';
  if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
    const targetH = 74;
    const targetW = Math.min(540, (logoImg.width / logoImg.height) * targetH);
    ctx.drawImage(logoImg, (W - targetW) / 2, 92, targetW, targetH);
  } else {
    ctx.fillStyle = '#FDE68A';
    ctx.font = '900 62px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText('P+CARDER', W / 2, 156);
  }

  ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
  ctx.font = '600 24px "Segoe UI", "Noto Sans TC", sans-serif';
  ctx.fillText('自選卡池  ×  GodPack 一番賞  ×  Base 公鏈存證', W / 2, 202);

  // 5. 賞別大獎膠囊
  const badgeText = `★  ${opts.tierLabel || '大獎爆擊'}  ★`;
  ctx.font = '900 32px "Segoe UI", "Noto Sans TC", sans-serif';
  const badgeW = Math.max(360, ctx.measureText(badgeText).width + 88);
  const badgeX = (W - badgeW) / 2;
  drawRoundedRect(ctx, badgeX, 246, badgeW, 66, 33);
  const goldGrad = ctx.createLinearGradient(badgeX, 246, badgeX + badgeW, 312);
  goldGrad.addColorStop(0, '#FFF3C4');
  goldGrad.addColorStop(0.5, '#FDE68A');
  goldGrad.addColorStop(1, '#F59E0B');
  ctx.fillStyle = goldGrad;
  ctx.fill();

  ctx.fillStyle = '#120d02';
  ctx.fillText(badgeText, W / 2, 290);

  // 6. 卡片實圖展示座
  const frameW = 580;
  const frameH = 810;
  const frameX = (W - frameW) / 2;
  const frameY = 358;

  ctx.save();
  ctx.shadowColor = 'rgba(245, 158, 11, 0.26)';
  ctx.shadowBlur = 46;
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 34);
  ctx.fillStyle = '#0d1424';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 34);
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.6)';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (cardImg) {
    ctx.save();
    drawRoundedRect(ctx, frameX + 18, frameY + 18, frameW - 36, frameH - 36, 22);
    ctx.clip();
    const innerW = frameW - 36;
    const innerH = frameH - 36;
    const scale = Math.min(innerW / cardImg.width, innerH / cardImg.height);
    const drawW = cardImg.width * scale;
    const drawH = cardImg.height * scale;
    const drawX = frameX + 18 + (innerW - drawW) / 2;
    const drawY = frameY + 18 + (innerH - drawH) / 2;
    ctx.drawImage(cardImg, drawX, drawY, drawW, drawH);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(253, 230, 138, 0.25)';
    ctx.font = '800 44px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText('P+ COLLECTIBLE', W / 2, frameY + frameH / 2);
  }

  // 7. 卡片名稱（最多 2 行）
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 38px "Segoe UI", "Noto Sans TC", sans-serif';
  const titleLines = wrapTextLines(ctx, opts.cardName || '典藏球員神卡', W - 160, 2);
  let textY = 1236;
  for (const line of titleLines) {
    ctx.fillText(line, W / 2, textY);
    textY += 50;
  }

  if (opts.poolName) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.font = '600 24px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText(`來源：${opts.poolName}`, W / 2, textY + 8);
    textY += 42;
  }

  // 8. 價值與爆擊倍數數據框
  const statsY = Math.max(1345, textY + 18);
  drawRoundedRect(ctx, 110, statsY, W - 220, 178, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const val = Math.max(0, Math.round(Number(opts.cardValue || 0)));
  const cost = Math.max(0, Math.round(Number(opts.singleDrawCost || 0)));
  const mult = cost > 0 && val > 0 ? val / cost : 0;

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 24px "Segoe UI", "Noto Sans TC", sans-serif';
  ctx.fillText('卡片參考價值', W / 2, statsY + 46);

  ctx.fillStyle = '#FDE68A';
  ctx.font = '900 64px "Consolas", "Segoe UI", sans-serif';
  ctx.fillText(val > 0 ? `NT$ ${val.toLocaleString()}` : '稀有典藏大獎', W / 2, statsY + 114);

  if (cost > 0 && mult >= 1) {
    const multText = `單抽 ${cost.toLocaleString()} 鑽爆中 · ${mult >= 10 ? Math.round(mult) : mult.toFixed(1)}X 回報`;
    ctx.fillStyle = '#6EE7B7';
    ctx.font = '800 26px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText(multText, W / 2, statsY + 156);
  } else if (cost > 0) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '700 24px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText(`單抽成本 ${cost.toLocaleString()} 鑽`, W / 2, statsY + 156);
  }

  // 9. 底部玩家身分與推薦碼區塊
  const footerY = 1585;
  drawRoundedRect(ctx, 110, footerY, W - 220, 215, 26);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const displayPlayer = [opts.playerName || 'P+ 藏家', opts.memberNo ? `(${opts.memberNo})` : '']
    .filter(Boolean)
    .join(' ');
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 28px "Segoe UI", "Noto Sans TC", sans-serif';
  ctx.fillText(`歐皇得主：${displayPlayer}`, W / 2, footerY + 56);

  if (opts.inviteCode) {
    ctx.fillStyle = '#FDE68A';
    ctx.font = '900 32px "Consolas", "Segoe UI", sans-serif';
    ctx.fillText(`專屬推薦碼：${opts.inviteCode}`, W / 2, footerY + 116);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 22px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText('註冊輸入推薦碼領新手紅利與免費抽卡券', W / 2, footerY + 158);
  } else {
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 28px "Segoe UI", "Noto Sans TC", sans-serif';
    ctx.fillText('立即前往 P+Carder 開出你的下一張神卡', W / 2, footerY + 122);
  }

  const host = opts.siteHost || (typeof window !== 'undefined' ? window.location.host : 'pcarder.com');
  const nowStr = new Date().toLocaleDateString('zh-TW');
  ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
  ctx.font = '600 22px "Consolas", "Segoe UI", sans-serif';
  ctx.fillText(`${host}  ·  ${nowStr}`, W / 2, footerY + 196);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('戰績圖匯出失敗'));
      },
      'image/png',
      0.95
    );
  });
}
