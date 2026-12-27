/**
 * 淨化前台富文本 HTML，剝除腳本、危險標籤、內聯事件屬性與危險協議連結以防止 XSS。
 */
export function sanitizeHtml(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<\s*(script|iframe|object|embed|style|form|meta|link|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|style|form|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"');
}
