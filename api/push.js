// Vercel copy of functions/api/push.js. The live site is on Vercel, which does not run
// Cloudflare Pages functions. Subscriptions are stored in Vercel KV or Upstash Redis
// when KV_REST_API_URL and KV_REST_API_TOKEN, or the Upstash equivalents, are set.
import { createHash, timingSafeEqual } from 'node:crypto';

const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com|android\.googleapis\.com)$/;
const B64URL = /^[A-Za-z0-9_-]+=*$/;

const json = (res, body, status = 200) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
};

function store() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function redis(command) {
  const kv = store();
  const response = await fetch(kv.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${kv.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error('store');
  const data = await response.json();
  if (data.error) throw new Error('store');
  return data.result;
}

const keyFor = (endpoint) => 's:' + createHash('sha256').update(endpoint).digest('hex');

function pushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && PUSH_HOSTS.test(url.hostname) && value.length <= 600 ? value : null;
  } catch { return null; }
}

function sameSite(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const got = new URL(origin);
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (got.host === host && (got.protocol === 'https:' || got.protocol === 'http:')) return true;
    return /^(localhost|127\.0\.0\.1)$/.test(got.hostname) && (got.protocol === 'http:' || got.protocol === 'https:');
  } catch { return false; }
}

function keysOf(sub) {
  const { p256dh, auth } = sub?.keys || {};
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !B64URL.test(p256dh) || !B64URL.test(auth) || p256dh.length > 200 || auth.length > 100) return null;
  return { p256dh, auth };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') {
    return JSON.stringify(req.body).length > 2000 ? null : req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2000) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch { return null; }
}

async function listAll() {
  const subs = [];
  let cursor = '0';
  do {
    const page = await redis(['SCAN', cursor, 'MATCH', 's:*', 'COUNT', 100]);
    cursor = String(page?.[0] ?? '0');
    for (const key of page?.[1] || []) {
      const raw = await redis(['GET', key]);
      if (!raw) continue;
      try {
        const row = JSON.parse(raw);
        if (row?.e) subs.push({ endpoint: row.e, keys: { p256dh: row.p, auth: row.a }, os: row.os, since: row.t });
      } catch { /* skip a damaged row */ }
    }
  } while (cursor !== '0');
  return subs;
}

export default async function handler(req, res) {
  if (!store()) {
    if (req.method === 'GET') { res.statusCode = 404; res.end('Not found'); return; }
    return json(res, { error: 'unavailable' }, 503);
  }

  if (req.method === 'POST') {
    if (!sameSite(req)) return json(res, { error: 'origin' }, 403);
    const body = await readBody(req);
    const endpoint = pushEndpoint(body?.subscription?.endpoint);
    const keys = keysOf(body?.subscription);
    if (!endpoint || !keys) return json(res, { error: 'not a push subscription' }, 400);
    const os = ['ios', 'android', 'other'].includes(body.os) ? body.os : 'other';
    const row = { e: endpoint, p: keys.p256dh, a: keys.auth, os, t: new Date().toISOString().slice(0, 10) };
    await redis(['SET', keyFor(endpoint), JSON.stringify(row)]);
    return json(res, { ok: true });
  }

  if (req.method === 'DELETE') {
    if (!sameSite(req)) return json(res, { error: 'origin' }, 403);
    const body = await readBody(req);
    const endpoint = pushEndpoint(body?.endpoint);
    const auth = typeof body?.keys?.auth === 'string' ? body.keys.auth : typeof body?.auth === 'string' ? body.auth : '';
    if (!endpoint || !B64URL.test(auth) || auth.length > 100) return json(res, { error: 'not a push endpoint' }, 400);
    const key = keyFor(endpoint);
    const raw = await redis(['GET', key]);
    if (!raw) return json(res, { ok: true });
    let stored = {};
    try { stored = JSON.parse(raw); } catch { stored = {}; }
    if (!safeEqual(stored.a || '', auth)) return json(res, { error: 'not a push endpoint' }, 403);
    await redis(['DEL', key]);
    return json(res, { ok: true });
  }

  if (req.method === 'GET') {
    const given = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const token = process.env.PUSH_ADMIN_TOKEN || '';
    if (!token || !safeEqual(given, token)) { res.statusCode = 404; res.end('Not found'); return; }
    const subscriptions = await listAll();
    return json(res, { count: subscriptions.length, subscriptions });
  }

  res.statusCode = 405;
  res.end();
}
