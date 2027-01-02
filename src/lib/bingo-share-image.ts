/**
 * 每日 Bingo 開獎結果高質感分享圖產生器（2x Retina Canvas）
 * 風格：暗黑曜石（#0a0f1c）× 香檳金（#FDE68A）
 */

export interface BingoShareWinnerItem {
  number: number;
  tierId: string;
  tierName: string;
  diamonds: number;
  displayName: string | null;
  memberCode: string | null;
  isMe?: boolean;
}

export interface BingoShareDrawPayload {
  dateStr: string;
  totalNumbers: number;
  pickedCount: number;
  matchedWinnersCount: number;
  drawSeedHash: string | null;
  winners: BingoShareWinnerItem[];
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

function drawDiamondGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color = '#67e8f9'
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.55, cy - size * 0.15);
  ctx.lineTo(cx - size * 0.28, cy - size * 0.5);
  ctx.lineTo(cx + size * 0.28, cy - size * 0.5);
  ctx.lineTo(cx + size * 0.55, cy - size * 0.15);
  ctx.lineTo(cx, cy + size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

export async function generateBingoShareImage(
  draw: BingoShareDrawPayload
): Promise<{ dataUrl: string; blob: Blob }> {
  const W = 1080;
  const PAD = 56;
  const CONTENT_W = W - PAD * 2;
  const dpr = 2;

  const matchedWinners = draw.winners.filter((w) => Boolean(w.displayName));
  const allWinners = draw.winners;

  // 動態計算高度，確保不同獎號數量都能精準對齊不留過多空白
  const matchedCols = 2;
  const matchedRows = matchedWinners.length > 0 ? Math.ceil(matchedWinners.length / matchedCols) : 1;
  const matchedCardH = 74;
  const matchedGap = 12;
  const matchedSectionH =
    matchedWinners.length > 0
      ? matchedRows * matchedCardH + (matchedRows - 1) * matchedGap
      : 68;

  const allCols = 3;
  const allRows = allWinners.length > 0 ? Math.ceil(allWinners.length / allCols) : 1;
  const allCardH = 56;
  const allGap = 10;
  const allSectionH = allRows * allCardH + Math.max(0, allRows - 1) * allGap;

  const headerH = 152;
  const summaryH = 92;
  const sec1TitleH = 42;
  const sec2TitleH = 42;
  const footerH = 76;
  const H =
    PAD +
    headerH +
    24 +
    summaryH +
    32 +
    sec1TitleH +
    matchedSectionH +
    30 +
    sec2TitleH +
    allSectionH +
    34 +
    footerH +
    PAD;

  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立分享圖片畫布');

  ctx.scale(dpr, dpr);

  const fontSans =
    '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif';
  const fontMono =
    '"JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace';

  // 1. 曜石深空底色漸層
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#070b14');
  bgGrad.addColorStop(0.45, '#0a0f1c');
  bgGrad.addColorStop(1, '#060912');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 頂部香檳金柔光暈
  const topGlow = ctx.createRadialGradient(W * 0.5, 0, 20, W * 0.5, 80, 520);
  topGlow.addColorStop(0, 'rgba(253, 230, 138, 0.14)');
  topGlow.addColorStop(0.55, 'rgba(245, 158, 11, 0.04)');
  topGlow.addColorStop(1, 'rgba(10, 15, 28, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, 540);

  // 微細星空光點
  const stars = [
    [120, 90, 1.4, 0.45],
    [940, 130, 1.8, 0.5],
    [820, 62, 1.1, 0.35],
    [210, H - 110, 1.3, 0.3],
    [900, H - 90, 1.6, 0.4],
  ];
  for (const [sx, sy, sr, sa] of stars) {
    ctx.fillStyle = `rgba(253, 230, 138, ${sa})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 外框容器
  const frameX = 24;
  const frameY = 24;
  const frameW = W - 48;
  const frameH = H - 48;
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  const borderGrad = ctx.createLinearGradient(frameX, frameY, frameX, frameY + frameH);
  borderGrad.addColorStop(0, 'rgba(253, 230, 138, 0.45)');
  borderGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.09)');
  borderGrad.addColorStop(1, 'rgba(253, 230, 138, 0.22)');
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  // 頂部中央香檳金高光條
  const topBarGrad = ctx.createLinearGradient(frameX + 120, 0, frameX + frameW - 120, 0);
  topBarGrad.addColorStop(0, 'rgba(253, 230, 138, 0)');
  topBarGrad.addColorStop(0.5, 'rgba(253, 230, 138, 0.9)');
  topBarGrad.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = topBarGrad;
  ctx.fillRect(frameX + 120, frameY, frameW - 240, 3);

  let y = PAD + 10;

  // 2. 品牌 Header
  // 左側香檳金垂直光條
  const accentGrad = ctx.createLinearGradient(PAD, y, PAD, y + 66);
  accentGrad.addColorStop(0, '#FDE68A');
  accentGrad.addColorStop(0.5, '#FBBF24');
  accentGrad.addColorStop(1, '#B45309');
  drawRoundedRect(ctx, PAD, y + 4, 6, 64, 3);
  ctx.fillStyle = accentGrad;
  ctx.fill();

  // 品牌標題
  ctx.font = `900 32px ${fontSans}`;
  ctx.fillStyle = '#FDE68A';
  ctx.textBaseline = 'top';
  ctx.fillText('P+CARDER', PAD + 22, y + 2);

  const brandWidth = ctx.measureText('P+CARDER').width;
  ctx.font = `700 20px ${fontSans}`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('玩卡人 · 每日免費賓果開獎榜', PAD + 22 + brandWidth + 14, y + 10);

  ctx.font = `700 42px ${fontSans}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`${draw.dateStr} 開獎結果`, PAD + 22, y + 44);

  // 右上角「官方開獎實錄」膠囊
  const tagText = 'DAILY BINGO';
  ctx.font = `800 16px ${fontMono}`;
  const tagW = ctx.measureText(tagText).width + 36;
  drawRoundedRect(ctx, W - PAD - tagW, y + 6, tagW, 38, 19);
  ctx.fillStyle = 'rgba(253, 230, 138, 0.12)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.45)';
  ctx.stroke();
  ctx.fillStyle = '#FDE68A';
  ctx.textAlign = 'center';
  ctx.fillText(tagText, W - PAD - tagW / 2, y + 16);
  ctx.textAlign = 'left';

  y += headerH;

  // 3. 三格統計總覽條
  drawRoundedRect(ctx, PAD, y, CONTENT_W, summaryH, 18);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.stroke();

  const totalDiamondsIssued = matchedWinners.reduce((sum, w) => sum + Number(w.diamonds || 0), 0);
  const summaryStats = [
    { label: '本期參與人數', value: `${draw.pickedCount} / ${draw.totalNumbers} 號`, color: '#F8FAFC' },
    { label: '本期中獎人數', value: `${draw.matchedWinnersCount} 位藏家`, color: '#FDE68A' },
    { label: '實發總鑽石', value: `${totalDiamondsIssued.toLocaleString()} 鑽`, color: '#67E8F9' },
  ];

  const statColW = CONTENT_W / 3;
  summaryStats.forEach((st, idx) => {
    const sx = PAD + idx * statColW;
    if (idx > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(sx, y + 18, 1, summaryH - 36);
    }
    ctx.textAlign = 'center';
    ctx.font = `600 17px ${fontSans}`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(st.label, sx + statColW / 2, y + 18);

    ctx.font = `900 28px ${fontSans}`;
    ctx.fillStyle = st.color;
    ctx.fillText(st.value, sx + statColW / 2, y + 46);
  });
  ctx.textAlign = 'left';

  y += summaryH + 32;

  // 4. Section 1: 本期中獎名單
  ctx.font = `900 22px ${fontSans}`;
  ctx.fillStyle = '#FDE68A';
  ctx.fillText(`🏆 本期中獎名單（${matchedWinners.length}）`, PAD, y);
  y += sec1TitleH;

  if (matchedWinners.length === 0) {
    drawRoundedRect(ctx, PAD, y, CONTENT_W, 68, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.stroke();
    ctx.font = `600 19px ${fontSans}`;
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'center';
    ctx.fillText('本期所有開出獎號皆為空號流局', W / 2, y + 24);
    ctx.textAlign = 'left';
    y += 68;
  } else {
    const colW = (CONTENT_W - matchedGap) / 2;
    matchedWinners.forEach((w, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = PAD + col * (colW + matchedGap);
      const cy = y + row * (matchedCardH + matchedGap);

      drawRoundedRect(ctx, cx, cy, colW, matchedCardH, 14);
      const cardGrad = ctx.createLinearGradient(cx, cy, cx + colW, cy + matchedCardH);
      cardGrad.addColorStop(0, 'rgba(253, 230, 138, 0.11)');
      cardGrad.addColorStop(1, 'rgba(255, 255, 255, 0.025)');
      ctx.fillStyle = cardGrad;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.42)';
      ctx.stroke();

      // 號碼金章
      const numText = `#${w.number}`;
      drawRoundedRect(ctx, cx + 14, cy + 16, 76, 42, 10);
      const badgeGrad = ctx.createLinearGradient(cx + 14, cy + 16, cx + 90, cy + 58);
      badgeGrad.addColorStop(0, '#FDE68A');
      badgeGrad.addColorStop(1, '#F59E0B');
      ctx.fillStyle = badgeGrad;
      ctx.fill();
      ctx.font = `900 21px ${fontMono}`;
      ctx.fillStyle = '#120D02';
      ctx.textAlign = 'center';
      ctx.fillText(numText, cx + 52, cy + 27);
      ctx.textAlign = 'left';

      // 獎項 + 鑽石
      ctx.font = `800 19px ${fontSans}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(w.tierName, cx + 104, cy + 16);

      ctx.font = `900 18px ${fontMono}`;
      ctx.fillStyle = '#67E8F9';
      const diaStr = `${w.diamonds}`;
      ctx.fillText(diaStr, cx + 104, cy + 43);
      const diaW = ctx.measureText(diaStr).width;
      drawDiamondGlyph(ctx, cx + 104 + diaW + 12, cy + 52, 14);

      // 得主名稱 & 編號
      ctx.textAlign = 'right';
      ctx.font = `800 19px ${fontSans}`;
      ctx.fillStyle = '#FDE68A';
      const nameStr = truncateText(ctx, w.displayName || '幸運藏家', colW - 220);
      ctx.fillText(nameStr, cx + colW - 16, cy + 16);

      if (w.memberCode) {
        ctx.font = `600 15px ${fontMono}`;
        ctx.fillStyle = '#94A3B8';
        ctx.fillText(w.memberCode, cx + colW - 16, cy + 43);
      }
      ctx.textAlign = 'left';
    });
    y += matchedSectionH;
  }

  y += 30;

  // 5. Section 2: 全部開出獎號總覽
  ctx.font = `900 22px ${fontSans}`;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillText(`🎯 全部開出獎號（共 ${allWinners.length} 組）`, PAD, y);
  y += sec2TitleH;

  const allColW = (CONTENT_W - allGap * (allCols - 1)) / allCols;
  allWinners.forEach((w, idx) => {
    const col = idx % allCols;
    const row = Math.floor(idx / allCols);
    const cx = PAD + col * (allColW + allGap);
    const cy = y + row * (allCardH + allGap);
    const isHit = Boolean(w.displayName);

    drawRoundedRect(ctx, cx, cy, allColW, allCardH, 12);
    ctx.fillStyle = isHit ? 'rgba(253, 230, 138, 0.09)' : 'rgba(255, 255, 255, 0.025)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = isHit ? 'rgba(253, 230, 138, 0.45)' : 'rgba(255, 255, 255, 0.08)';
    ctx.stroke();

    // 號碼膠囊
    drawRoundedRect(ctx, cx + 10, cy + 12, 62, 32, 8);
    ctx.fillStyle = isHit ? '#FDE68A' : 'rgba(255, 255, 255, 0.07)';
    ctx.fill();
    ctx.font = `800 17px ${fontMono}`;
    ctx.fillStyle = isHit ? '#120D02' : '#CBD5E1';
    ctx.textAlign = 'center';
    ctx.fillText(`#${w.number}`, cx + 41, cy + 19);
    ctx.textAlign = 'left';

    // 賞別
    ctx.font = `700 16px ${fontSans}`;
    ctx.fillStyle = isHit ? '#FFFFFF' : '#94A3B8';
    ctx.fillText(w.tierName, cx + 82, cy + 19);

    // 右側標記（中標或空號）
    ctx.textAlign = 'right';
    ctx.font = isHit ? `800 15px ${fontSans}` : `600 14px ${fontSans}`;
    ctx.fillStyle = isHit ? '#6EE7B7' : '#64748B';
    ctx.fillText(isHit ? '★ 中獎' : '空號', cx + allColW - 12, cy + 20);
    ctx.textAlign = 'left';
  });

  y += allSectionH + 34;

  // 6. 底部 SHA-256 公平驗證與網址
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(PAD, y, CONTENT_W, 1);

  y += 22;
  ctx.font = `600 16px ${fontSans}`;
  ctx.fillStyle = '#34D399';
  ctx.fillText('✔ SHA-256 密碼學公平開獎驗證', PAD, y);

  if (draw.drawSeedHash) {
    ctx.font = `500 15px ${fontMono}`;
    ctx.fillStyle = '#64748B';
    ctx.fillText(`雜湊值：${draw.drawSeedHash.slice(0, 24)}…`, PAD, y + 26);
  }

  ctx.textAlign = 'right';
  ctx.font = `800 18px ${fontSans}`;
  ctx.fillStyle = '#FDE68A';
  ctx.fillText('P+Carder 玩卡人', W - PAD, y);
  ctx.font = `600 15px ${fontMono}`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('p-carder.com', W - PAD, y + 26);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('PNG 匯出失敗'));
    }, 'image/png');
  });

  return { dataUrl, blob };
}
