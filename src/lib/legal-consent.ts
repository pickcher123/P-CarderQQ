export const CURRENT_TERMS_VERSION = '2026-12-v1';

export type LegalConsentSource = 'purchase' | 'wish-pack' | 'god-pack';

const LOCAL_CACHE_PREFIX = 'pcarder_legal_consent_v1:';

export function hasLocalLegalConsent(uid?: string | null): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${LOCAL_CACHE_PREFIX}${uid}`) === CURRENT_TERMS_VERSION;
  } catch {
    return false;
  }
}

export function setLocalLegalConsent(uid?: string | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_CACHE_PREFIX}${uid}`, CURRENT_TERMS_VERSION);
  } catch {
    // ignore storage errors
  }
}

/**
 * 將使用者主動勾選同意條款的紀錄送交伺服器端（Admin SDK）寫入 Firestore 與不可篡改稽核紀錄
 */
export async function submitUserLegalConsent(
  idToken: string,
  uid: string,
  source: LegalConsentSource
): Promise<boolean> {
  try {
    const res = await fetch('/api/legal/consent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        version: CURRENT_TERMS_VERSION,
        source,
      }),
    });
    if (res.ok) {
      setLocalLegalConsent(uid);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
