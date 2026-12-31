import dns from 'dns/promises';
import net from 'net';
import nodemailer from 'nodemailer';
import { getAdminDb, hasAdminCredentials } from '@/firebase/admin';

const ALLOWED_SMTP_PORTS = new Set([25, 465, 587, 2525]);

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim().split('%')[0];
  if (net.isIPv4(normalized)) {
    const [a, b] = normalized.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('ff') ||
      normalized.startsWith('64:ff9b:') ||
      normalized.startsWith('100::')
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeSmtpTarget(host: string, port: number) {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !normalized ||
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized === 'metadata.google.internal'
  ) {
    throw new Error('不允許連線至本機或內部網路 SMTP 主機。');
  }
  if (!ALLOWED_SMTP_PORTS.has(port)) {
    throw new Error('SMTP 連接埠僅允許使用標準連接埠（25、465、587、2525）。');
  }
  if (net.isIP(normalized)) {
    if (isPrivateOrReservedIp(normalized)) {
      throw new Error('不允許連線至私網或保留位址之 SMTP 主機。');
    }
    return;
  }
  const records = await dns.lookup(normalized, { all: true }).catch(() => []);
  if (!records.length) {
    throw new Error('無法解析 SMTP 主機名稱，請確認網域設定是否正確。');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('不允許連線至解析為私網或保留位址之 SMTP 主機。');
    }
  }
}

export interface SmtpConfig {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  fromName?: string;
  fromEmail?: string;
}

export async function getEffectiveSmtpConfig(overrideConfig?: SmtpConfig): Promise<SmtpConfig> {
  // 1. If override config with host & user is provided, use it
  if (overrideConfig?.host && overrideConfig?.user) {
    return {
      host: overrideConfig.host,
      port: overrideConfig.port ? Number(overrideConfig.port) : 587,
      secure: overrideConfig.secure ?? (Number(overrideConfig.port) === 465),
      user: overrideConfig.user,
      pass: overrideConfig.pass,
      fromName: overrideConfig.fromName || 'P+Carder 玩卡人',
      fromEmail: overrideConfig.fromEmail || overrideConfig.user,
    };
  }

  // 2. Try to load from Firestore systemSettings/email if admin credentials are ready
  if (hasAdminCredentials()) {
    try {
      const db = getAdminDb();
      if (db) {
        const docSnap = await db.collection('systemSettings').doc('email').get();
        if (docSnap.exists) {
          const data = docSnap.data() as SmtpConfig;
          if (data?.host && data?.user) {
            return {
              host: data.host,
              port: data.port ? Number(data.port) : 587,
              secure: data.secure ?? (Number(data.port) === 465),
              user: data.user,
              pass: data.pass,
              fromName: data.fromName || 'P+Carder 玩卡人',
              fromEmail: data.fromEmail || data.user,
            };
          }
        }
      }
    } catch (err: any) {
      if (!err?.message?.includes('PERMISSION_DENIED') && !err?.message?.includes('permission')) {
        console.warn('Failed to load SMTP settings from Firestore:', err);
      }
    }
  }

  // 3. Fallback to process.env
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587;
  const user = process.env.SMTP_USER || process.env.GMAIL_USER || '';
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '';
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const fromName = process.env.SMTP_FROM_NAME || 'P+Carder 玩卡人';
  const fromEmail = process.env.SMTP_FROM_EMAIL || user;

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromName,
    fromEmail,
  };
}

export async function createTransporter(config: SmtpConfig) {
  if (!config.host || !config.user || !config.pass) {
    throw new Error('尚未設定 SMTP 伺服器資訊（需填寫主機 Host、帳號與密碼），請先至「寄件伺服器設定」頁籤填寫並儲存。');
  }

  const port = config.port || 587;
  await assertSafeSmtpTarget(config.host, port);

  return nodemailer.createTransport({
    host: config.host.trim(),
    port,
    secure: config.secure || false,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
}

export async function verifySmtpConnection(config: SmtpConfig): Promise<{ success: boolean; message: string }> {
  try {
    const transporter = await createTransporter(config);
    await transporter.verify();
    return { success: true, message: 'SMTP 郵件伺服器連線驗證成功！可正常發信。' };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || '無法連線至 SMTP 伺服器，請檢查 Host、Port、帳號或密碼是否正確。若使用 Gmail 請確保使用「應用程式密碼」。',
    };
  }
}
