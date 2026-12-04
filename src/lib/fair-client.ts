import { sha256 } from '@/lib/provably-fair';

/**
 * 前端 Provably Fair 協助函式：
 * 1. 開獎前向伺服器取得「事前承諾」（serverSeed 的 SHA-256）。
 * 2. 玩家自行產生 clientSeed 並連同承諾雜湊一併送出；伺服器若發現承諾已變更會拒絕。
 * 3. 開獎後立即驗證伺服器公開的 serverSeed 是否吻合開獎前取得的承諾。
 */

export async function fetchFairCommitment(idToken: string): Promise<string | null> {
  try {
    const res = await fetch('/api/fairness/commit', {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return typeof data?.serverSeedHash === 'string' ? data.serverSeedHash : null;
  } catch {
    return null;
  }
}

export function generateClientSeed(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `client_${Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** 開獎後公開的 serverSeed 是否吻合開獎前取得的承諾；未取得承諾時回傳 true（無法比對） */
export async function revealMatchesCommitment(
  committedHash: string | null,
  fairness: { serverSeed?: string; serverHash?: string } | null | undefined
): Promise<boolean> {
  if (!committedHash) return true;
  if (!fairness?.serverSeed) return false;
  const computed = await sha256(fairness.serverSeed);
  return (
    computed.toLowerCase() === committedHash.toLowerCase() &&
    (!fairness.serverHash || fairness.serverHash.toLowerCase() === committedHash.toLowerCase())
  );
}
