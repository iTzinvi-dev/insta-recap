// URL and HTML helpers for the explore dashboard.
// Export fields are untrusted: usernames, captions and links all come from the zip.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const IG_USER = /^[A-Za-z0-9._]{1,30}$/;

export function igProfileUrl(username) {
  const u = String(username || '').replace(/^@/, '');
  return IG_USER.test(u) ? `https://www.instagram.com/${u}/` : '';
}

export function safeHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (u.username || u.password) return '';
    return u.href;
  } catch { return ''; }
}

export function safeIgUrl(value) {
  const href = safeHttpUrl(value);
  if (!href) return '';
  try {
    const host = new URL(href).hostname;
    return /(^|\.)instagram\.com$/.test(host) ? href : '';
  } catch { return ''; }
}

export function fmtDate(ts) {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtNumber(n) {
  return (n || 0).toLocaleString('en-US');
}
