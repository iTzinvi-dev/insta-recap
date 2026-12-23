// Scroll stats adapted from Scrollback (MIT, Scrollback contributors).
// Watch time is estimated from the gaps between recorded views. It is not a
// measurement of how long each video actually played.

const TAIL_MS = 20_000;
const MAX_GAP_MS = 180_000;
const SESSION_MS = 600_000;
const VISIT_MS = 30 * 60_000;
const SWIPE_M = 0.15;

const reelId = (url) => {
  const m = /^https?:\/\/(?:[\w-]+\.)*instagram\.com\/(?:reel|p|reels)\/([\w-]+)/i.exec(String(url || ''));
  return m ? m[1] : '';
};

export function estimateScroll(times) {
  const ts = [...new Set(times.filter((t) => t > 0))].sort((a, b) => a - b);
  if (!ts.length) return { minutes: 0, meters: 0, sessions: 0, longest: null };
  let ms = 0;
  let sessions = 1;
  let runStart = ts[0];
  let runVideos = 1;
  let best = { start: ts[0], end: ts[0], videos: 1 };
  for (let i = 0; i < ts.length; i++) {
    const next = ts[i + 1];
    const gap = next ? next - ts[i] : TAIL_MS;
    if (next && gap > SESSION_MS) {
      sessions++;
      if (runVideos > best.videos) best = { start: runStart, end: ts[i], videos: runVideos };
      runStart = next;
      runVideos = 1;
    } else if (next) runVideos++;
    ms += gap > 0 && gap <= MAX_GAP_MS ? gap : TAIL_MS;
  }
  if (runVideos > best.videos) best = { start: runStart, end: ts[ts.length - 1], videos: runVideos };
  return {
    minutes: Math.round(ms / 600) / 100,
    meters: Math.round(ts.length * SWIPE_M * 10) / 10,
    sessions,
    longest: best.videos > 1 ? { videos: best.videos, minutes: Math.max(1, Math.round((best.end - best.start) / 60000)) } : null,
  };
}

// A new visit starts when the same reel shows up again at least 30 minutes later.
export function mostRewatched(views) {
  const byId = new Map();
  for (const view of views) {
    const id = reelId(view.url);
    if (!id || !view.t) continue;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(view.t);
  }
  let best = null;
  for (const [id, stamps] of byId) {
    stamps.sort((a, b) => a - b);
    let visits = 1;
    for (let i = 1; i < stamps.length; i++) if (stamps[i] - stamps[i - 1] >= VISIT_MS) visits++;
    if (visits >= 2 && (!best || visits > best.visits)) best = { id, visits };
  }
  return best;
}

export function longestStreak(dayKeys) {
  const days = [...new Set(dayKeys)].sort();
  if (!days.length) return null;
  const index = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 864e5);
  };
  let best = { days: 1, start: days[0], end: days[0] };
  let run = 1;
  let start = days[0];
  for (let i = 1; i < days.length; i++) {
    if (index(days[i]) === index(days[i - 1]) + 1) run++;
    else { run = 1; start = days[i]; }
    if (run > best.days) best = { days: run, start, end: days[i] };
  }
  return best.days >= 3 ? best : null;
}

export function followBack(followers, following, handleOf) {
  const fans = new Set();
  for (const row of followers) {
    const handle = handleOf(row);
    if (handle) fans.add(handle.toLowerCase());
  }
  const missing = [];
  const seen = new Set();
  for (const row of following) {
    const handle = handleOf(row);
    if (!handle) continue;
    const key = handle.toLowerCase();
    if (seen.has(key) || fans.has(key)) continue;
    seen.add(key);
    missing.push(handle);
  }
  const followingCount = new Set(following.map(handleOf).filter(Boolean).map((h) => h.toLowerCase())).size;
  return {
    following: followingCount,
    mutual: Math.max(0, followingCount - missing.length),
    notBack: missing.length,
    examples: missing.slice(0, 3),
  };
}
