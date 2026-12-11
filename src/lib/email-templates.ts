export interface EmailTemplateOptions {
  subject: string;
  preheader?: string;
  senderName?: string;
  templateType?: string;
  heading?: string;
  contentHtml?: string;
  buttonText?: string;
  buttonUrl?: string;
  promoCode?: string;
  bannerImageUrl?: string;
  customFooterNote?: string;
  userData?: {
    username?: string;
    email?: string;
    points?: number;
    userLevel?: string;
  };
  siteUrl?: string;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeEmailUrl(raw: string | undefined, fallback = ''): string {
  const val = String(raw || '').trim();
  if (!val) return fallback;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return escapeHtml(parsed.toString());
    }
  } catch {
    // ignore invalid URL
  }
  return fallback;
}

export function replacePlaceholders(text: string, data: {
  username?: string;
  email?: string;
  points?: number;
  userLevel?: string;
  siteUrl?: string;
}, escapeValues = false): string {
  if (!text) return '';
  const now = new Date();
  const dateStr = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
  const fmt = (v: string) => (escapeValues ? escapeHtml(v) : v);

  return text
    .replace(/\{\{username\}\}/g, fmt(data.username || '親愛的會員'))
    .replace(/\{\{email\}\}/g, fmt(data.email || ''))
    .replace(/\{\{points\}\}/g, fmt((data.points ?? 0).toLocaleString()))
    .replace(/\{\{level\}\}/g, fmt(data.userLevel || '一般會員'))
    .replace(/\{\{userLevel\}\}/g, fmt(data.userLevel || '一般會員'))
    .replace(/\{\{date\}\}/g, fmt(dateStr))
    .replace(/\{\{siteUrl\}\}/g, fmt(data.siteUrl || 'https://card-platform.app'));
}

export function generateMarketingEmailHtml(options: EmailTemplateOptions): string {
  const safeSiteUrl = sanitizeEmailUrl(options.siteUrl, 'https://card-platform.app');
  const userData = options.userData || { username: '親愛的會員', points: 0, userLevel: 'VIP' };

  const safeSubject = escapeHtml(replacePlaceholders(options.subject || '', userData));
  const heading = escapeHtml(replacePlaceholders(options.heading || options.subject, userData));
  // contentHtml 允許管理員編寫基本 HTML，但強制跳脫所有會員佔位符以防止收件人名稱 HTML Injection
  const contentHtml = replacePlaceholders(options.contentHtml || '', userData, true);
  const buttonText = escapeHtml(replacePlaceholders(options.buttonText || '', userData));
  const promoCode = escapeHtml(replacePlaceholders(options.promoCode || '', userData));
  const preheader = escapeHtml(replacePlaceholders(options.preheader || options.subject, userData));
  const customFooterNote = escapeHtml(replacePlaceholders(options.customFooterNote || '', userData));
  const safeUsername = escapeHtml(userData.username || '親愛的藏家');
  const safeUserLevel = userData.userLevel ? escapeHtml(userData.userLevel) : '';
  const safeBannerUrl = sanitizeEmailUrl(options.bannerImageUrl);
  const safeButtonUrl = sanitizeEmailUrl(options.buttonUrl);

  // 客服日常回覆專屬簡約信件版面（乾淨易讀、無過度行銷感，純文字換行自動轉 <br/>）
  if (options.templateType === 'support') {
    const formattedBody = /<(p|div|ul|ol|li|br|h[1-6]|table)\b/i.test(contentHtml)
      ? contentHtml
      : contentHtml
          .split(/\n{2,}/)
          .map((para) => `<p style="margin:0 0 14px 0;">${para.replace(/\n/g, '<br/>')}</p>`)
          .join('');

    return `
<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#0a0f1c;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0a0f1c;padding:28px 14px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#111827;border:1px solid rgba(253,230,138,0.28);border-radius:16px;overflow:hidden;">
          <tr>
            <td style="height:3px;background:linear-gradient(90deg,transparent,#FDE68A,transparent);"></td>
          </tr>
          <tr>
            <td style="padding:22px 28px 18px;border-bottom:1px solid rgba(255,255,255,0.08);">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size:18px;font-weight:900;letter-spacing:1px;color:#FDE68A;">P+CARDER 玩卡人</td>
                  <td align="right">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(253,230,138,0.12);border:1px solid rgba(253,230,138,0.35);color:#FDE68A;font-size:11px;font-weight:700;">客服中心回覆</span>
                  </td>
                </tr>
              </table>
              ${heading && heading !== safeSubject ? `<div style="margin-top:12px;font-size:17px;font-weight:800;color:#ffffff;line-height:1.4;">${heading}</div>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;font-size:15px;line-height:1.85;color:#e2e8f0;">
              ${formattedBody}
              ${safeButtonUrl && buttonText ? `
              <div style="margin-top:22px;">
                <a href="${safeButtonUrl}" style="display:inline-block;padding:11px 22px;border-radius:10px;background:linear-gradient(90deg,#FDE68A,#F59E0B);color:#120d02;font-size:14px;font-weight:800;text-decoration:none;">${buttonText}</a>
              </div>` : ''}
              <div style="margin-top:26px;padding-top:18px;border-top:1px solid rgba(255,255,255,0.08);font-size:13px;color:#94a3b8;line-height:1.7;">
                如有任何其他需要協助的地方，歡迎直接回覆本信件或聯繫官方客服 LINE，我們將盡快為您處理。<br/>
                <strong style="color:#FDE68A;">P+Carder 玩卡人 客服團隊 敬上</strong>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#0a0f1c;border-top:1px solid rgba(255,255,255,0.06);font-size:11.5px;color:#64748b;text-align:center;line-height:1.6;">
              ${customFooterNote ? `<div style="margin-bottom:6px;color:#94a3b8;">${customFooterNote}</div>` : ''}
              此信件由 P+Carder 客服中心寄出 · <a href="${safeSiteUrl}" style="color:#FDE68A;text-decoration:none;">前往官方網站</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  return `
<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeSubject}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0f19;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #f1f5f9;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #0b0f19;
      padding: 30px 10px;
    }
    .container {
      max-width: 600px;
      margin: 0 auto;
      background: #111827;
      border-radius: 20px;
      overflow: hidden;
      border: 1px solid #1f293d;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
    }
    .header {
      background: linear-gradient(135deg, #1e1b4b 0%, #0f172a 50%, #1e293b 100%);
      padding: 36px 28px 24px;
      text-align: center;
      border-bottom: 2px solid #312e81;
    }
    .logo-badge {
      display: inline-block;
      padding: 6px 14px;
      background: rgba(99, 102, 241, 0.15);
      border: 1px solid #6366f1;
      border-radius: 9999px;
      color: #818cf8;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 2px;
      text-transform: uppercase;
      margin-bottom: 12px;
    }
    .main-title {
      font-size: 24px;
      font-weight: 900;
      color: #ffffff;
      margin: 0 0 10px 0;
      line-height: 1.35;
      letter-spacing: -0.5px;
    }
    .user-greeting {
      display: inline-flex;
      align-items: center;
      background: rgba(255, 255, 255, 0.06);
      padding: 4px 12px;
      border-radius: 8px;
      font-size: 13px;
      color: #cbd5e1;
    }
    .user-greeting strong {
      color: #38bdf8;
      margin-left: 4px;
    }
    .banner-wrapper {
      width: 100%;
      text-align: center;
      background: #000000;
    }
    .banner-img {
      width: 100%;
      max-height: 280px;
      object-fit: cover;
      display: block;
    }
    .body-content {
      padding: 32px 28px;
      font-size: 15px;
      line-height: 1.7;
      color: #cbd5e1;
    }
    .content-box {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 20px;
      margin-bottom: 24px;
    }
    .promo-card {
      background: linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(217, 119, 6, 0.05) 100%);
      border: 1px dashed #f59e0b;
      border-radius: 14px;
      padding: 18px;
      text-align: center;
      margin: 24px 0;
    }
    .promo-label {
      font-size: 11px;
      font-weight: 700;
      color: #fbbf24;
      text-transform: uppercase;
      letter-spacing: 1.5px;
      margin-bottom: 6px;
    }
    .promo-code-text {
      font-family: 'Courier New', Courier, monospace;
      font-size: 22px;
      font-weight: 900;
      color: #ffffff;
      letter-spacing: 3px;
      background: #0f172a;
      padding: 8px 16px;
      border-radius: 8px;
      display: inline-block;
      border: 1px solid #d97706;
    }
    .cta-container {
      text-align: center;
      margin: 32px 0 16px 0;
    }
    .cta-button {
      display: inline-block;
      padding: 16px 36px;
      background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
      color: #ffffff !important;
      text-decoration: none;
      font-size: 16px;
      font-weight: 800;
      border-radius: 12px;
      letter-spacing: 0.5px;
      box-shadow: 0 10px 25px rgba(2, 132, 199, 0.4);
      transition: all 0.2s ease;
    }
    .footer {
      background: #090d16;
      padding: 24px 28px;
      text-align: center;
      font-size: 12px;
      color: #64748b;
      border-top: 1px solid #1e293b;
    }
    .footer a {
      color: #38bdf8;
      text-decoration: none;
    }
    .footer-note {
      margin-bottom: 12px;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div style="display:none;font-size:1px;color:#333333;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
    ${preheader || heading}
  </div>

  <div class="wrapper">
    <div class="container">
      
      <!-- Header -->
      <div class="header">
        <div class="logo-badge">P+Carder 玩卡人 官方行銷快訊</div>
        <h1 class="main-title">${heading}</h1>
        <div class="user-greeting">
          會員專屬通知：<strong>${safeUsername}</strong>
          ${safeUserLevel ? `<span style="margin-left:8px;color:#f59e0b;font-weight:bold;">[${safeUserLevel}]</span>` : ''}
        </div>
      </div>

      <!-- Banner Image if provided -->
      ${safeBannerUrl ? `
        <div class="banner-wrapper">
          <img src="${safeBannerUrl}" alt="${heading}" class="banner-img" />
        </div>
      ` : ''}

      <!-- Main Body -->
      <div class="body-content">
        <div class="content-box">
          ${contentHtml || '<p>歡迎關注 P+ 卡牌交易所最新動態！精彩活動與限定好禮現正開放中。</p>'}
        </div>

        <!-- Promo Code Box if provided -->
        ${promoCode ? `
          <div class="promo-card">
            <div class="promo-label">🎁 專屬兌換 / 優惠序號</div>
            <div class="promo-code-text">${promoCode}</div>
            <p style="font-size:12px;color:#94a3b8;margin:8px 0 0 0;">請登入平台於「個人中心 ➜ 序號兌換」進行領取</p>
          </div>
        ` : ''}

        <!-- CTA Button if provided -->
        ${safeButtonUrl && buttonText ? `
          <div class="cta-container">
            <a href="${safeButtonUrl}" target="_blank" rel="noopener noreferrer" class="cta-button">
              ${buttonText} ➔
            </a>
          </div>
        ` : ''}
      </div>

      <!-- Footer -->
      <div class="footer">
        ${customFooterNote ? `<div class="footer-note">${customFooterNote}</div>` : ''}
        <p style="margin: 0 0 6px 0;">此郵件為 P+Carder 玩卡人 官方卡牌交易系統自動發送之會員活動通訊。</p>
        <p style="margin: 0;">
          <a href="${safeSiteUrl}" target="_blank" rel="noopener noreferrer">造訪官方平台</a> &nbsp;|&nbsp; 
          <a href="${safeSiteUrl}/profile" target="_blank" rel="noopener noreferrer">會員中心</a>
        </p>
        <p style="margin: 12px 0 0 0; font-size: 10px; color: #475569;">
          © ${new Date().getFullYear()} P+Carder 玩卡人. All rights reserved.
        </p>
      </div>

    </div>
  </div>
</body>
</html>
  `;
}
