// Image and navigation URLs that are safe to put in the page.
// Wrapped links and crafted exports can supply arbitrary strings; only local
// blob:, same-origin paths, and raster data: URLs are allowed.

const RASTER_DATA = /^data:image\/(png|jpe?g|gif|webp);/i;

export function safeMediaSrc(value) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (s.startsWith('blob:')) return s;
  if (RASTER_DATA.test(s)) return s;
  if (s.startsWith('/') && !s.startsWith('//') && !s.includes('\\')) return s;
  return '';
}

export function safeSameOriginUrl(value, origin = globalThis.location?.origin) {
  try {
    const base = origin || 'https://localhost';
    const u = new URL(String(value || '/'), base);
    if (u.origin !== new URL(base).origin) return new URL('/', base).href;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return new URL('/', base).href;
    return u.href;
  } catch {
    try { return new URL('/', origin || 'https://localhost').href; } catch { return '/'; }
  }
}
