// Push addresses for people who tapped "Turn on" in the installed app.
// Each entry is only what the phone's push service hands out (an address at Apple, Google,
// Mozilla or Microsoft plus two keys to encrypt with), a rough OS, and the day it was saved.
// No name, no number, nothing from anyone's Instagram export.
//   POST   /api/push  {subscription, os}   save (or refresh) an address
//   DELETE /api/push  {endpoint, keys}     forget an address (must prove the auth key)
//   GET    /api/push  (owner token)        list every address, for `npm run push:broadcast`
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com|android\.googleapis\.com)$/;
const B64URL = /^[A-Za-z0-9_-]+=*$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const keyFor = async (endpoint) => 's:' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)))].map((b) => b.toString(16).padStart(2, '0')).join('');

function pushEndpoint(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname) && value.length <= 600 ? value : null;
  } catch { return null; }
}

async function body(request) {
  const text = await request.text();
  if (text.length > 2000) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function sameSite(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const got = new URL(origin);
    const here = new URL(request.url);
    if (got.host === here.host && (got.protocol === 'https:' || got.protocol === 'http:')) return true;
    return /^(localhost|127\.0\.0\.1)$/.test(got.hostname) && (got.protocol === 'http:' || got.protocol === 'https:');
  } catch { return false; }
}

function keysOf(sub) {
  const { p256dh, auth } = sub?.keys || {};
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !B64URL.test(p256dh) || !B64URL.test(auth) || p256dh.length > 200 || auth.length > 100) return null;
  return { p256dh, auth };
}

export async function onRequestPost({ request, env }) {
  if (!env?.PUSH) return json({ error: 'unavailable' }, 503);
  if (!sameSite(request)) return json({ error: 'origin' }, 403);
  const b = await body(request);
  const sub = b?.subscription;
  const endpoint = pushEndpoint(sub?.endpoint);
  const keys = keysOf(sub);
  if (!endpoint || !keys) return json({ error: 'not a push subscription' }, 400);
  const os = ['ios', 'android', 'other'].includes(b.os) ? b.os : 'other';
  const meta = { e: endpoint, p: keys.p256dh, a: keys.auth, os, t: new Date().toISOString().slice(0, 10) };
  await env.PUSH.put(await keyFor(endpoint), '1', { metadata: meta });
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!env?.PUSH) return json({ error: 'unavailable' }, 503);
  if (!sameSite(request)) return json({ error: 'origin' }, 403);
  const b = await body(request);
  const endpoint = pushEndpoint(b?.endpoint);
  const auth = typeof b?.keys?.auth === 'string' ? b.keys.auth : typeof b?.auth === 'string' ? b.auth : '';
  if (!endpoint || !B64URL.test(auth) || auth.length > 100) return json({ error: 'not a push endpoint' }, 400);
  const key = await keyFor(endpoint);
  const stored = await env.PUSH.getWithMetadata(key);
  if (!stored?.metadata?.e) return json({ ok: true });
  const storedAuth = String(stored.metadata.a || '');
  if (storedAuth.length !== auth.length) return json({ error: 'not a push endpoint' }, 403);
  const enc = new TextEncoder();
  if (!crypto.subtle.timingSafeEqual(enc.encode(storedAuth), enc.encode(auth))) return json({ error: 'not a push endpoint' }, 403);
  await env.PUSH.delete(key);
  return json({ ok: true });
}

async function isOwner(request, token) {
  const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token || given.length !== token.length) return false;
  const enc = new TextEncoder();
  return crypto.subtle.timingSafeEqual(enc.encode(given), enc.encode(token));
}

export async function onRequestGet({ request, env }) {
  if (!env?.PUSH) return new Response('Not found', { status: 404 });
  if (!(await isOwner(request, env.PUSH_ADMIN_TOKEN))) return new Response('Not found', { status: 404 });
  const subs = [];
  let cursor;
  do {
    const page = await env.PUSH.list({ prefix: 's:', cursor });
    for (const k of page.keys) if (k.metadata?.e) subs.push({ endpoint: k.metadata.e, keys: { p256dh: k.metadata.p, auth: k.metadata.a }, os: k.metadata.os, since: k.metadata.t });
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return json({ count: subs.length, subscriptions: subs });
}
