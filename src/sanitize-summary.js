// A Wrapped link (#w=…) is attacker-controlled JSON. Copy only the fields the
// story uses, coerce types, cap sizes, and drop anything that could become HTML
// or an unexpected network request.

import { safeMediaSrc } from './safe-url.js';

const MAX_STR = 500;
const MAX_TEXT = 2000;
const MONTHS = new Set(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);

const str = (v, max = MAX_STR) => String(v ?? '').slice(0, max);
const num = (v, fallback = 0) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const int = (v, fallback = 0) => Math.trunc(num(v, fallback));
const bool = (v) => v === true;
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

function nums(list, max, fill = 0) {
  const src = arr(list, max);
  const out = src.map((n) => num(n));
  while (out.length < Math.min(max, fill)) out.push(0);
  return out;
}

function namedCount(list, key, max) {
  return arr(list, max).map((item) => {
    const o = obj(item);
    return { [key]: str(o[key], 120), count: num(o.count) };
  }).filter((x) => x[key]);
}

function styleCounts(value) {
  const o = obj(value);
  const out = {};
  for (const [k, v] of Object.entries(o).slice(0, 80)) {
    if (k === 'slangTop' && v && typeof v === 'object') {
      const top = {};
      for (const group of ['localOld', 'localYoung', 'alpha', 'young', 'mid', 'old']) {
        top[group] = arr(v[group], 5).map((item) => {
          const row = obj(item);
          return { w: str(row.w, 40), n: num(row.n) };
        });
      }
      out.slangTop = top;
    } else if (typeof v === 'number' || typeof v === 'string') {
      out[str(k, 40)] = num(v);
    }
  }
  return out;
}

function thread(item) {
  const o = obj(item);
  return {
    name: str(o.name, 200),
    group: bool(o.group),
    total: num(o.total),
    sent: num(o.sent),
    received: num(o.received),
    reels: num(o.reels),
    nReplyMe: num(o.nReplyMe),
    nReplyThem: num(o.nReplyThem),
    replyMe: num(o.replyMe),
    replyThem: num(o.replyThem),
  };
}

export function sanitizeSummary(raw) {
  const S = obj(raw);
  if (!S.year && S.year !== 0) throw new Error('unsupported link');
  const year = int(S.year);
  if (year < 2000 || year > 2100) throw new Error('unsupported link');

  const profile = obj(S.profile);
  const totalsIn = obj(S.totals);
  const totals = {};
  for (const k of [
    'likes', 'reelsLiked', 'postsLiked', 'watched', 'reelsWatched', 'saved', 'storyViews', 'storyLikes',
    'emojiReactions', 'polls', 'quizzes', 'comments', 'likedComments', 'postsSeen', 'adsSeen',
    'linksOpened', 'stories', 'posts', 'musicSaved', 'searches', 'dmSent', 'dmReceived',
    'dmTotal', 'reelsSent', 'reelsReceived', 'threads', 'unfollowed', 'voiceNotes',
    'photosSent', 'laughs', 'lateNightSent', 'activeDays',
  ]) totals[k] = num(totalsIn[k]);

  const creatorsIn = obj(S.creators);
  const loyalIn = creatorsIn.loyal && typeof creatorsIn.loyal === 'object' ? creatorsIn.loyal : null;
  const tagsIn = obj(S.tags);
  const emojiIn = obj(S.emoji);
  const cameraIn = obj(S.camera);
  const windowsIn = obj(S.windows);
  const windows = {};
  for (const [k, v] of Object.entries(windowsIn).slice(0, 20)) {
    const w = obj(v);
    windows[str(k, 40)] = { days: num(w.days), from: str(w.from, 40) };
  }

  const firstIn = S.firstMessage && typeof S.firstMessage === 'object' ? S.firstMessage : null;
  const streakIn = S.streak && typeof S.streak === 'object' ? S.streak : null;
  const funnyIn = S.funniest && typeof S.funniest === 'object' ? S.funniest : null;
  const styleIn = obj(S.style);

  return {
    year,
    tz: str(S.tz, 80) || 'UTC',
    days: Math.max(1, Math.min(400, int(S.days, 365))),
    partialLast: bool(S.partialLast),
    profile: {
      username: str(profile.username, 80),
      name: str(profile.name, 120),
      bio: str(profile.bio, 300),
      avatar: safeMediaSrc(profile.avatar) || null,
      followers: num(profile.followers),
      following: num(profile.following),
      closeFriends: num(profile.closeFriends),
      newFollows: num(profile.newFollows),
      newFollowers: num(profile.newFollowers),
    },
    totals,
    monthly: arr(S.monthly, 12).map((row) => {
      const o = obj(row);
      const m = MONTHS.has(o.m) ? o.m : 'Jan';
      return { m, likes: num(o.likes), dms: num(o.dms), stories: num(o.stories), saved: num(o.saved), all: num(o.all) };
    }),
    hourly: Array.from({ length: 24 }, (_, h) => {
      const o = obj(arr(S.hourly, 24)[h]);
      return { h, all: num(o.all), dms: num(o.dms), likes: num(o.likes) };
    }),
    weekday: arr(S.weekday, 7).map((row) => {
      const o = obj(row);
      return { d: str(o.d, 12), n: num(o.n) };
    }),
    windows,
    peakHour: Math.max(0, Math.min(23, int(S.peakHour))),
    quietHour: Math.max(0, Math.min(23, int(S.quietHour))),
    nightShare: Math.max(0, Math.min(1, num(S.nightShare))),
    allEvents: num(S.allEvents),
    busiestDay: S.busiestDay && typeof S.busiestDay === 'object'
      ? { date: str(S.busiestDay.date, 20), n: num(S.busiestDay.n) }
      : null,
    busiestDmDay: S.busiestDmDay && typeof S.busiestDmDay === 'object'
      ? { date: str(S.busiestDmDay.date, 20), n: num(S.busiestDmDay.n) }
      : null,
    dmDaily: nums(S.dmDaily, 400),
    creators: {
      liked: namedCount(creatorsIn.liked, 'handle', 8),
      watched: namedCount(creatorsIn.watched, 'handle', 8),
      saved: namedCount(creatorsIn.saved, 'handle', 6),
      stories: namedCount(creatorsIn.stories, 'handle', 6),
      storyLiked: namedCount(creatorsIn.storyLiked, 'handle', 5),
      loyal: loyalIn ? { handle: str(loyalIn.handle, 80), months: num(loyalIn.months), likes: num(loyalIn.likes) } : null,
      distinctLiked: num(creatorsIn.distinctLiked),
    },
    tags: {
      feed: namedCount(tagsIn.feed, 'tag', 14),
      saved: namedCount(tagsIn.saved, 'tag', 12),
    },
    threads: arr(S.threads, 8).map(thread),
    groups: num(S.groups),
    starts: { mine: num(obj(S.starts).mine), all: num(obj(S.starts).all) },
    streak: streakIn ? { name: str(streakIn.name, 200), days: num(streakIn.days) } : null,
    funniest: funnyIn ? { name: str(funnyIn.name, 200), laughs: num(funnyIn.laughs) } : null,
    emoji: {
      dm: namedCount(emojiIn.dm, 'e', 8),
      comments: namedCount(emojiIn.comments, 'e', 5),
      reactions: namedCount(emojiIn.reactions, 'e', 5),
      stories: namedCount(emojiIn.stories, 'e', 5),
      emojiOnlyComments: num(emojiIn.emojiOnlyComments),
    },
    words: namedCount(S.words, 'w', 20),
    style: { me: styleCounts(styleIn.me), circle: styleCounts(styleIn.circle) },
    firstMessage: firstIn ? {
      month: Math.max(0, Math.min(11, int(firstIn.month))),
      day: Math.max(1, Math.min(31, int(firstIn.day, 1))),
      time: str(firstIn.time, 16),
      weekday: str(firstIn.weekday, 20),
      text: str(firstIn.text, MAX_TEXT),
    } : null,
    camera: { back: num(cameraIn.back), front: num(cameraIn.front) },
    storyMonths: nums(S.storyMonths, 12, 12).slice(0, 12),
    unfollowMonths: S.unfollowMonths ? nums(S.unfollowMonths, 12, 12).slice(0, 12) : null,
    searches: arr(S.searches, 10).map((s) => str(s, 80)),
    topSearches: namedCount(S.topSearches, 'q', 8),
    topics: arr(S.topics, 12).map((t) => str(t, 80)).filter(Boolean),
    scroll: (() => {
      const s = obj(S.scroll);
      const streak = s.streak && typeof s.streak === 'object' ? s.streak : null;
      const longest = s.longest && typeof s.longest === 'object' ? s.longest : null;
      const rewatched = s.rewatched && typeof s.rewatched === 'object' ? s.rewatched : null;
      return {
        minutes: Math.max(0, num(s.minutes)),
        meters: Math.max(0, num(s.meters)),
        sessions: Math.max(0, int(s.sessions)),
        watchDays: Math.max(0, int(s.watchDays)),
        peakHour: s.peakHour == null ? null : Math.max(0, Math.min(23, int(s.peakHour))),
        peakWeekday: str(s.peakWeekday, 8),
        peakMonth: str(s.peakMonth, 8),
        busiestDay: s.busiestDay && typeof s.busiestDay === 'object' ? { date: str(s.busiestDay.date, 20), n: Math.max(0, int(s.busiestDay.n)) } : null,
        longest: longest ? { videos: Math.max(0, int(longest.videos)), minutes: Math.max(0, int(longest.minutes)) } : null,
        streak: streak ? { days: Math.max(0, int(streak.days)), start: str(streak.start, 20), end: str(streak.end, 20) } : null,
        rewatched: rewatched ? { visits: Math.max(0, int(rewatched.visits)), id: str(rewatched.id, 40) } : null,
      };
    })(),
    followBack: (() => {
      const f = obj(S.followBack);
      return {
        following: Math.max(0, int(f.following)),
        mutual: Math.max(0, int(f.mutual)),
        notBack: Math.max(0, int(f.notBack)),
        examples: arr(f.examples, 3).map((h) => str(h, 40)).filter((h) => /^[A-Za-z0-9._]{1,30}$/.test(h)),
      };
    })(),
    music: arr(S.music, 8).map((m) => {
      const o = obj(m);
      return { title: str(o.title, 200), artist: str(o.artist, 200) };
    }),
    adCategories: arr(S.adCategories, 40).map((c) => str(c, 120)),
    places: arr(S.places, 20).map((c) => str(c, 120)),
    linkDomains: namedCount(S.linkDomains, 'd', 5),
    storyMedia: arr(S.storyMedia, 18).map((s) => {
      const o = obj(s);
      return { uri: '', src: safeMediaSrc(o.src) || null, date: str(o.date, 20) };
    }).filter((s) => s.src),
    posts: arr(S.posts, 12).map((p) => {
      const o = obj(p);
      return {
        date: str(o.date, 20),
        caption: str(o.caption, MAX_TEXT),
        count: num(o.count),
        uris: [],
        images: arr(o.images, 6).map(safeMediaSrc).filter(Boolean),
      };
    }),
  };
}
