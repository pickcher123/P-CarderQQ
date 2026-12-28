'use client';

/**
 * 卡展情報橫向分享圖卡產生器（1600 × 520 高解析 PNG）
 * 1:1 還原暗黑曜石 × 香檳金焦點卡展橫幅卡片，底部整合「P+Carder 玩卡人福袋」官方 Logo。
 */

export interface ExhibitionShareCardOptions {
  mainTitle: string;
  subTitle?: string;
  cityLabel: string;
  yearText: string;
  countdownText: string;
  countdownTone?: 'emerald' | 'rose' | 'amber' | 'cyan' | 'slate';
  dateDisplay: string;
  location: string;
  imageUrl?: string;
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

function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (ctx.measureText(trimmed).width <= maxWidth) return trimmed;
  let out = trimmed;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let cur = '';
  for (let i = 0; i < chars.length; i++) {
    const next = cur + chars[i];
    if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
      if (lines.length === maxLines - 1) {
        lines.push(truncateToWidth(ctx, cur + chars.slice(i).join(''), maxWidth));
        return lines;
      }
      lines.push(cur);
      cur = chars[i];
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export async function generateExhibitionShareCard(
  opts: ExhibitionShareCardOptions
): Promise<{ blob: Blob; dataUrl: string }> {
  const W = 1600;
  const H = 520;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立畫布');

  const FONT_SANS = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif';
  const FONT_MONO = '"JetBrains Mono", "SFMono-Regular", Consolas, monospace';

  // 並行載入海報圖與 P+CARDER 官方 Logo
  const [posterImg, logoImg] = await Promise.all([
    loadCorsImage(opts.imageUrl),
    loadCorsImage('/pcarder-logo-wordmark-transparent.png'),
  ]);

  // 1. 深黑曜石外底背景
  const outerBg = ctx.createLinearGradient(0, 0, 0, H);
  outerBg.addColorStop(0, '#090e1a');
  outerBg.addColorStop(1, '#050811');
  ctx.fillStyle = outerBg;
  ctx.fillRect(0, 0, W, H);

  // 柔和右上香檳金氛圍光
  const ambientGlow = ctx.createRadialGradient(W * 0.85, H * 0.15, 20, W * 0.85, H * 0.15, 420);
  ambientGlow.addColorStop(0, 'rgba(253, 230, 138, 0.12)');
  ambientGlow.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = ambientGlow;
  ctx.fillRect(0, 0, W, H);

  // 2. 外層展櫃框（呼應頁面雙框金線）
  const ox = 22;
  const oy = 22;
  const ow = W - 44;
  const oh = H - 44;

  const shellGrad = ctx.createLinearGradient(ox, oy, ox, oy + oh);
  shellGrad.addColorStop(0, '#0f1628');
  shellGrad.addColorStop(0.55, '#0a0f1c');
  shellGrad.addColorStop(1, '#070b14');
  drawRoundedRect(ctx, ox, oy, ow, oh, 24);
  ctx.fillStyle = shellGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 頂部香檳金亮光線
  const topLineGrad = ctx.createLinearGradient(ox + 120, oy, ox + ow - 120, oy);
  topLineGrad.addColorStop(0, 'rgba(253, 230, 138, 0)');
  topLineGrad.addColorStop(0.5, 'rgba(253, 230, 138, 0.92)');
  topLineGrad.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = topLineGrad;
  ctx.fillRect(ox + 120, oy, ow - 240, 2.5);

  // 四角 L 形細金角標
  const drawCorner = (cx: number, cy: number, dx: number, dy: number) => {
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + dx * 18, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * 18);
    ctx.stroke();
  };
  drawCorner(ox + 14, oy + 14, 1, 1);
  drawCorner(ox + ow - 14, oy + 14, -1, 1);
  drawCorner(ox + 14, oy + oh - 14, 1, -1);
  drawCorner(ox + ow - 14, oy + oh - 14, -1, -1);

  // 3. 內層焦點主卡
  const ix = 46;
  const iy = 44;
  const iw = W - 92;
  const ih = H - 88;
  const innerGrad = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
  innerGrad.addColorStop(0, '#131b30');
  innerGrad.addColorStop(0.55, '#0c1222');
  innerGrad.addColorStop(1, '#080d18');

  drawRoundedRect(ctx, ix, iy, iw, ih, 18);
  ctx.fillStyle = innerGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 內卡頂部香檳金細線
  const innerTopGrad = ctx.createLinearGradient(ix + 40, iy, ix + iw - 40, iy);
  innerTopGrad.addColorStop(0, 'rgba(253, 230, 138, 0.1)');
  innerTopGrad.addColorStop(0.5, 'rgba(253, 230, 138, 0.72)');
  innerTopGrad.addColorStop(1, 'rgba(253, 230, 138, 0.1)');
  ctx.fillStyle = innerTopGrad;
  ctx.fillRect(ix + 40, iy, iw - 80, 2);

  // 4. 左側海報視覺區
  const px = ix + 24;
  const py = iy + 24;
  const pw = 575;
  const ph = ih - 48;

  ctx.save();
  drawRoundedRect(ctx, px, py, pw, ph, 14);
  ctx.clip();

  ctx.fillStyle = '#070b14';
  ctx.fillRect(px, py, pw, ph);

  if (posterImg && posterImg.naturalWidth > 0 && posterImg.naturalHeight > 0) {
    // 柔焦補邊底圖
    ctx.save();
    ctx.filter = 'blur(22px) brightness(0.65)';
    const coverScale = Math.max(pw / posterImg.naturalWidth, ph / posterImg.naturalHeight) * 1.1;
    const cw = posterImg.naturalWidth * coverScale;
    const ch = posterImg.naturalHeight * coverScale;
    ctx.globalAlpha = 0.45;
    ctx.drawImage(posterImg, px + (pw - cw) / 2, py + (ph - ch) / 2, cw, ch);
    ctx.restore();

    // 暗化遮罩
    ctx.fillStyle = 'rgba(7, 11, 20, 0.35)';
    ctx.fillRect(px, py, pw, ph);

    // 前景完整海報（contain 不切字）
    const pad = 16;
    const availW = pw - pad * 2;
    const availH = ph - pad * 2;
    const scale = Math.min(availW / posterImg.naturalWidth, availH / posterImg.naturalHeight);
    const dw = posterImg.naturalWidth * scale;
    const dh = posterImg.naturalHeight * scale;
    ctx.drawImage(posterImg, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
  } else {
    // 無自訂海報時的極簡暗黑曜石城市視覺
    const fbGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
    fbGrad.addColorStop(0, '#131d33');
    fbGrad.addColorStop(0.6, '#0a0f1c');
    fbGrad.addColorStop(1, '#060912');
    ctx.fillStyle = fbGrad;
    ctx.fillRect(px, py, pw, ph);

    ctx.fillStyle = 'rgba(253, 230, 138, 0.38)';
    ctx.font = `900 44px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.cityLabel || 'CARD SHOW', px + pw / 2, py + ph / 2 - 12);

    ctx.fillStyle = 'rgba(253, 230, 138, 0.25)';
    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.fillText('CARD SHOW CALENDAR', px + pw / 2, py + ph / 2 + 28);
  }
  ctx.restore();

  // 海報外細框
  drawRoundedRect(ctx, px, py, pw, ph, 14);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 5. 右側資訊區
  const rx = px + pw + 34;
  const ry = iy + 28;
  const rw = ix + iw - 28 - rx;

  // 5A. 頂部區域標籤 + 年份（左） / 倒數狀態膠囊（右）
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // 左側金色垂直小光條
  const barGrad = ctx.createLinearGradient(rx, ry + 2, rx, ry + 24);
  barGrad.addColorStop(0, '#FDE68A');
  barGrad.addColorStop(0.5, '#F59E0B');
  barGrad.addColorStop(1, '#B45309');
  drawRoundedRect(ctx, rx, ry + 2, 4, 22, 2);
  ctx.fillStyle = barGrad;
  ctx.fill();

  ctx.fillStyle = '#FDE68A';
  ctx.font = `700 19px ${FONT_SANS}`;
  const regionLabel = `${opts.cityLabel} 焦點展訊`;
  ctx.fillText(regionLabel, rx + 14, ry + 13);

  const regionW = ctx.measureText(regionLabel).width;
  ctx.fillStyle = '#64748B';
  ctx.fillText('·', rx + 14 + regionW + 10, ry + 13);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.fillText(opts.yearText, rx + 14 + regionW + 28, ry + 13);

  // 右上倒數狀態膠囊
  const tonePalette: Record<string, { bg: string; border: string; text: string }> = {
    emerald: { bg: 'rgba(16, 185, 129, 0.18)', border: 'rgba(52, 211, 153, 0.45)', text: '#6EE7B7' },
    rose: { bg: 'rgba(244, 63, 94, 0.18)', border: 'rgba(251, 113, 133, 0.45)', text: '#FDA4AF' },
    amber: { bg: 'rgba(245, 158, 11, 0.18)', border: 'rgba(253, 230, 138, 0.5)', text: '#FDE68A' },
    cyan: { bg: 'rgba(6, 182, 212, 0.18)', border: 'rgba(103, 232, 249, 0.45)', text: '#67E8F9' },
    slate: { bg: 'rgba(71, 85, 105, 0.35)', border: 'rgba(148, 163, 184, 0.35)', text: '#CBD5E1' },
  };
  const badgeStyle = tonePalette[opts.countdownTone || 'cyan'] || tonePalette.cyan;
  ctx.font = `700 17px ${FONT_SANS}`;
  const badgeTextW = ctx.measureText(opts.countdownText).width;
  const badgeW = badgeTextW + 30;
  const badgeH = 32;
  const badgeX = rx + rw - badgeW;
  const badgeY = ry - 3;

  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 16);
  ctx.fillStyle = badgeStyle.bg;
  ctx.fill();
  ctx.strokeStyle = badgeStyle.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = badgeStyle.text;
  ctx.textAlign = 'center';
  ctx.fillText(opts.countdownText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);

  // 5B. 主標題 & 副標題
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 36px ${FONT_SANS}`;
  const titleLines = wrapLines(ctx, opts.mainTitle, rw, 2);
  let cursorY = ry + 48;
  titleLines.forEach((line) => {
    ctx.fillText(line, rx, cursorY);
    cursorY += 46;
  });

  if (opts.subTitle && opts.subTitle.trim()) {
    ctx.fillStyle = 'rgba(253, 230, 138, 0.88)';
    ctx.font = `700 20px ${FONT_SANS}`;
    ctx.fillText(truncateToWidth(ctx, opts.subTitle, rw), rx, cursorY + 2);
    cursorY += 34;
  } else {
    cursorY += 8;
  }

  // 5C. 分隔細線 + 展期時間 & 展覽地點
  const infoStartY = Math.max(cursorY + 14, iy + 186);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.fillRect(rx, infoStartY, rw, 1);

  const row1Y = infoStartY + 28;
  const row2Y = row1Y + 38;
  ctx.textBaseline = 'middle';

  // 展期時間
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 18px ${FONT_SANS}`;
  ctx.fillText('📅  展期時間', rx, row1Y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 19px ${FONT_SANS}`;
  ctx.fillText(truncateToWidth(ctx, opts.dateDisplay, rw - 140), rx + rw, row1Y);

  // 展覽地點
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 18px ${FONT_SANS}`;
  ctx.fillText('📍  展覽地點', rx, row2Y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 19px ${FONT_SANS}`;
  ctx.fillText(truncateToWidth(ctx, opts.location || '-', rw - 140), rx + rw, row2Y);

  // 6. 底部品牌專屬頁尾列：P+Carder 玩卡人福袋 Logo
  const footerLineY = iy + ih - 78;
  ctx.fillStyle = 'rgba(253, 230, 138, 0.16)';
  ctx.fillRect(rx, footerLineY, rw, 1);

  const footerCenterY = footerLineY + 40;
  let brandCursorX = rx;

  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const logoH = 34;
    const logoW = Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * logoH);
    ctx.drawImage(logoImg, brandCursorX, footerCenterY - logoH / 2, logoW, logoH);
    brandCursorX += logoW + 14;
  } else {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FDE68A';
    ctx.font = `900 24px ${FONT_SANS}`;
    ctx.fillText('P+CARDER', brandCursorX, footerCenterY);
    brandCursorX += ctx.measureText('P+CARDER').width + 14;
  }

  // 金色分隔線 + 「玩卡人福袋」品牌字標
  ctx.fillStyle = 'rgba(253, 230, 138, 0.4)';
  ctx.fillRect(brandCursorX, footerCenterY - 10, 1.5, 20);
  brandCursorX += 14;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FDE68A';
  ctx.font = `800 20px ${FONT_SANS}`;
  ctx.fillText('玩卡人福袋', brandCursorX, footerCenterY);

  // 右側低調卡展行事曆印記
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 16px ${FONT_MONO}`;
  const hostText = (opts.siteHost || 'pcarder.com').replace(/^https?:\/\//, '');
  ctx.fillText(`卡展行事曆  ·  ${hostText}`, rx + rw, footerCenterY);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('圖片匯出失敗'));
    }, 'image/png');
  });

  return { blob, dataUrl };
}
