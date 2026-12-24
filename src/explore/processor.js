// Browser port of Journalism Relay's Instagram Data Visualizer processor.
// Reads the same export Insta Recap already opened (zip, folder or HTML) and
// builds the dashboard datasets. Nothing is written to disk or sent anywhere.
// Original: https://github.com/journalismrelay/instagram-data-visualizer (MIT)

import { fix } from '../ingest/text.js';
import { estimateScroll } from '../ingest/scroll.js';

const NOT = /(^|\/)(threads|message_requests|broadcast|past_instagram_insights|__MACOSX)\//;
const sec = (t) => {
  const n = Number(t) || 0;
  return n > 1e11 ? Math.floor(n / 1000) : n;
};
const text = (s) => fix(String(s ?? ''));

function pathsOf(src, re) {
  return (src.paths || []).filter((p) => re.test(p) && !NOT.test(p)).sort();
}

async function readOne(src, re) {
  const p = pathsOf(src, re)[0];
  if (!p) return null;
  if (src.json) return src.json(p);
  try { return JSON.parse(await src.text(p)); } catch { return null; }
}

async function readAll(src, re) {
  const out = [];
  for (const p of pathsOf(src, re)) {
    const j = src.json ? await src.json(p) : await src.text(p).then((t) => { try { return JSON.parse(t); } catch { return null; } });
    if (j) out.push(j);
  }
  return out;
}

function tsToMonth(ts) {
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function bucketByMonth(timestamps) {
  const buckets = {};
  for (const ts of timestamps) {
    if (!ts) continue;
    const m = tsToMonth(ts);
    buckets[m] = (buckets[m] || 0) + 1;
  }
  return Object.entries(buckets).sort((a, b) => a[0].localeCompare(b[0])).map(([month, count]) => ({ month, count }));
}

function pack(items) {
  const timestamps = items.map((i) => i.ts).filter(Boolean);
  return {
    items,
    timeline: bucketByMonth(timestamps),
    total: items.length,
    firstTimestamp: timestamps.length ? Math.min(...timestamps) : null,
  };
}

function ownerFrom(item) {
  for (const lv of item?.label_values || []) {
    if (lv.title !== 'Owner' || !lv.dict) continue;
    for (const d of lv.dict) for (const entry of d.dict || []) {
      if (entry.label === 'Username') return text(entry.value || '');
    }
  }
  return '';
}

function urlFrom(item) {
  for (const lv of item?.label_values || []) if (lv.label === 'URL') return lv.href || lv.value || '';
  return item?.string_list_data?.[0]?.href || '';
}

async function buildProfile(src) {
  const raw = await readOne(src, /(^|\/)personal_information\.json$/);
  if (!raw) return {};
  const info = raw.profile_user?.[0]?.string_map_data || {};
  return {
    username: text(info.Username?.value || ''),
    name: text(info.Name?.value || ''),
    bio: text(info.Bio?.value || ''),
    website: text(info.Website?.value || ''),
    privateAccount: info['Private Account']?.value === 'True',
    profilePhoto: raw.profile_user?.[0]?.media_map_data?.['Profile Photo']?.uri || '',
  };
}

function watchHref(item) {
  const labeled = item?.label_values?.find((entry) => entry.label === 'URL');
  return labeled?.href || labeled?.value || item?.string_list_data?.[0]?.href || item?.href || '';
}

function watchTs(item) {
  const stamp = item?.timestamp || item?.string_list_data?.[0]?.timestamp
    || Object.values(item?.string_map_data || {}).find((value) => value?.timestamp)?.timestamp;
  return sec(stamp) * 1000;
}

async function buildWatched(src) {
  const files = await readAll(src, /(^|\/)(videos_watched|reels_watched|reels_viewed)\.json$/);
  const rows = [];
  for (const raw of files) {
    const list = Array.isArray(raw) ? raw : Object.values(raw || {}).find(Array.isArray) || [];
    rows.push(...list);
  }
  const reels = rows.filter((item) => /instagram\.com\/reels?\//i.test(watchHref(item))).length;
  return {
    watched: rows.length,
    reelsWatched: reels,
    minutes: estimateScroll(rows.map(watchTs).filter(Boolean)).minutes,
  };
}

async function buildLikedPosts(src) {
  const files = await readAll(src, /(^|\/)(liked_posts|liked_reels)\.json$/);
  const arr = files.flatMap((raw) => (Array.isArray(raw) ? raw : []));
  return pack(arr.map((item) => ({
    ts: sec(item.timestamp),
    url: urlFrom(item),
    ownerName: '',
    ownerUsername: ownerFrom(item),
  })));
}

async function buildLikedComments(src) {
  const raw = await readOne(src, /(^|\/)liked_comments\.json$/);
  const arr = raw?.likes_comment_likes || [];
  const items = [];
  for (const entry of arr) {
    for (const sld of entry.string_list_data || []) {
      items.push({ ts: sec(sld.timestamp), url: sld.href || '', username: text(entry.title || '') });
    }
  }
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildStoryLikes(src) {
  const raw = await readOne(src, /(^|\/)story_likes\.json$/);
  const arr = Array.isArray(raw) ? raw : [];
  return pack(arr.map((item) => ({
    ts: sec(item.timestamp),
    url: urlFrom(item),
    ownerUsername: ownerFrom(item),
  })).sort((a, b) => b.ts - a.ts));
}

async function buildComments(src) {
  const pages = await readAll(src, /(^|\/)(post_comments(_\d+)?|comments)\.json$/);
  const reelsRaw = await readOne(src, /(^|\/)reels_comments\.json$/);
  const items = [];
  for (const raw of pages) {
    for (const c of Array.isArray(raw) ? raw : []) {
      const smd = c.string_map_data || {};
      items.push({
        ts: sec(smd.Time?.timestamp),
        comment: text(smd.Comment?.value || ''),
        mediaOwner: text(smd['Media Owner']?.value || ''),
        type: 'post',
      });
    }
  }
  for (const c of reelsRaw?.comments_reels_comments || []) {
    const smd = c.string_map_data || {};
    items.push({
      ts: sec(smd.Time?.timestamp),
      comment: text(smd.Comment?.value || ''),
      mediaOwner: text(smd['Media Owner']?.value || ''),
      type: 'reel',
    });
  }
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildFollowers(src) {
  const pages = await readAll(src, /(^|\/)followers(_\d+)?\.json$/);
  const items = [];
  for (const raw of pages) {
    for (const f of Array.isArray(raw) ? raw : []) {
      for (const sld of f.string_list_data || []) {
        items.push({ ts: sec(sld.timestamp), username: text(sld.value || ''), url: sld.href || '' });
      }
    }
  }
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildFollowing(src) {
  const raw = await readOne(src, /(^|\/)following\.json$/);
  const items = (raw?.relationships_following || []).map((f) => {
    const sld = f.string_list_data?.[0] || {};
    return { ts: sec(sld.timestamp), username: text(f.title || ''), url: sld.href || '' };
  });
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildBlocked(src) {
  const raw = await readOne(src, /(^|\/)blocked_profiles\.json$/);
  const items = (raw?.relationships_blocked_users || []).map((f) => {
    const sld = f.string_list_data?.[0] || {};
    return { ts: sec(sld.timestamp), username: text(f.title || ''), url: sld.href || '' };
  });
  items.sort((a, b) => b.ts - a.ts);
  return { items, total: items.length };
}

async function buildUnfollowed(src) {
  const raw = await readOne(src, /(^|\/)recently_unfollowed_(profiles|accounts)\.json$/);
  const items = [];
  for (const f of raw?.relationships_unfollowed_users || []) {
    for (const sld of f.string_list_data || []) {
      items.push({ ts: sec(sld.timestamp), username: text(sld.value || f.title || ''), url: sld.href || '' });
    }
  }
  items.sort((a, b) => b.ts - a.ts);
  return { items, total: items.length };
}

function extractExif(media) {
  const exif = media?.media_metadata?.photo_metadata?.exif_data?.[0];
  if (!exif) return null;
  const out = {};
  if (exif.lens_model) out.camera = text(exif.lens_model);
  else if (exif.lens_make) out.camera = text(exif.lens_make);
  if (exif.iso) out.iso = exif.iso;
  if (exif.focal_length) out.focalLength = `${exif.focal_length}mm`;
  if (exif.date_time_original) out.taken = exif.date_time_original;
  return Object.keys(out).length ? out : null;
}

async function buildPosts(src) {
  const pages = await readAll(src, /(^|\/)posts(_\d+)?\.json$/);
  const raw = pages.flatMap((p) => (Array.isArray(p) ? p : []));
  const items = raw.map((p) => {
    const allMedia = p.media || [];
    const media = allMedia[0] || {};
    const firstImage = allMedia.find((m) => /\.(jpe?g|png|webp)$/i.test(m.uri || ''));
    return {
      ts: sec(media.creation_timestamp),
      title: text(media.title || p.title || ''),
      uri: firstImage?.uri || media.uri || '',
      allMedia: allMedia.map((m) => ({ uri: m.uri || '', isVideo: /\.(mp4|mov)$/i.test(m.uri || '') })),
      mediaCount: allMedia.length,
      exif: extractExif(media),
    };
  });
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildArchivedPosts(src) {
  const raw = await readOne(src, /(^|\/)archived_posts\.json$/);
  const items = (raw?.ig_archived_post_media || []).map((p) => {
    const media = p.media?.[0] || {};
    return {
      ts: sec(media.creation_timestamp),
      title: text(media.title || ''),
      uri: media.uri || '',
      mediaCount: (p.media || []).length,
      exif: extractExif(media),
    };
  });
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildSavedPosts(src) {
  const files = await readAll(src, /(^|\/)(saved_posts|saved_reels)\.json$/);
  const rows = files.flatMap((raw) => (Array.isArray(raw) ? raw : (raw?.saved_saved_media || [])));
  const items = rows.map((s) => {
    const smd = s.string_map_data?.['Saved on'] || {};
    return { ts: sec(smd.timestamp || s.timestamp), url: smd.href || urlFrom(s), owner: text(s.title || ownerFrom(s) || '') };
  });
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildCloseFriends(src) {
  const raw = await readOne(src, /(^|\/)close_friends\.json$/);
  const items = (raw?.relationships_close_friends || []).map((f) => {
    const sld = f.string_list_data?.[0] || {};
    return { ts: sec(sld.timestamp), username: text(sld.value || f.title || ''), url: sld.href || '' };
  });
  return { items, total: items.length };
}

async function buildStories(src) {
  const raw = await readOne(src, /(^|\/)(media\/)?stories\.json$/);
  const items = (raw?.ig_stories || []).map((s) => ({
    ts: sec(s.creation_timestamp),
    title: text(s.title || ''),
    uri: s.uri || '',
    isVideo: /\.(mp4|mov)$/i.test(s.uri || ''),
  }));
  items.sort((a, b) => b.ts - a.ts);
  return pack(items);
}

async function buildStoryInteractions(src) {
  const emojiRaw = await readOne(src, /(^|\/)emoji_sliders\.json$/);
  const pollsRaw = await readOne(src, /(^|\/)polls\.json$/);
  const questionsRaw = await readOne(src, /(^|\/)questions\.json$/);
  const quizzesRaw = await readOne(src, /(^|\/)quizzes\.json$/);
  const extract = (arr, type) => {
    const items = [];
    for (const entry of arr || []) {
      for (const sld of entry.string_list_data || []) {
        items.push({ ts: sec(sld.timestamp), username: text(entry.title || ''), value: text(sld.value || ''), type });
      }
    }
    return items;
  };
  const all = [
    ...extract(emojiRaw?.story_activities_emoji_sliders, 'emoji'),
    ...extract(pollsRaw?.story_activities_polls, 'poll'),
    ...extract(questionsRaw?.story_activities_questions, 'question'),
    ...extract(quizzesRaw?.story_activities_quizzes, 'quiz'),
  ].sort((a, b) => b.ts - a.ts);
  const count = (arr) => (arr || []).reduce((n, e) => n + (e.string_list_data?.length || 0), 0);
  return {
    items: all,
    total: all.length,
    emoji: count(emojiRaw?.story_activities_emoji_sliders),
    polls: count(pollsRaw?.story_activities_polls),
    questions: count(questionsRaw?.story_activities_questions),
    quizzes: count(quizzesRaw?.story_activities_quizzes),
  };
}

async function buildReposts(src) {
  const raw = await readOne(src, /(^|\/)reposts\.json$/);
  if (!Array.isArray(raw)) return { items: [], total: 0 };
  const findIn = (obj, label) => {
    if (!obj) return '';
    if (obj.label === label) return obj.value || obj.href || '';
    if (Array.isArray(obj.dict)) for (const d of obj.dict) { const r = findIn(d, label); if (r) return r; }
    if (Array.isArray(obj)) for (const d of obj) { const r = findIn(d, label); if (r) return r; }
    return '';
  };
  const items = raw.map((item) => {
    let textVal = '', url = '', ownerUsername = '', ownerName = '';
    for (const lv of item.label_values || []) {
      if (lv.label === 'Text') textVal = text(lv.value || '');
      if (lv.title === 'Media') {
        url = findIn(lv, 'URL');
        ownerUsername = text(findIn(lv, 'Username'));
        ownerName = text(findIn(lv, 'Name'));
      }
    }
    return { ts: sec(item.timestamp), text: textVal, url, ownerUsername, ownerName };
  }).sort((a, b) => b.ts - a.ts);
  return { items, total: items.length };
}

async function buildProfilePhotos(src) {
  const raw = await readOne(src, /(^|\/)profile_photos\.json$/);
  const seen = new Set();
  const items = [];
  for (const p of raw?.ig_profile_picture || []) {
    if (p.uri && !seen.has(p.uri)) {
      seen.add(p.uri);
      items.push({ ts: sec(p.creation_timestamp), uri: p.uri, title: text(p.title || '') });
    }
  }
  const pi = await readOne(src, /(^|\/)personal_information\.json$/);
  const piUri = pi?.profile_user?.[0]?.media_map_data?.['Profile Photo']?.uri;
  if (piUri && !seen.has(piUri)) {
    items.push({ ts: sec(pi.profile_user[0].media_map_data['Profile Photo'].creation_timestamp), uri: piUri, title: '' });
  }
  items.sort((a, b) => b.ts - a.ts);
  return { items, total: items.length };
}

async function buildAds(src) {
  const raw = await readOne(src, /(^|\/)advertisers_using_your_activity_or_information\.json$/);
  const advertisers = raw?.ig_custom_audiences_all_types || [];
  const dataFile = advertisers.filter((a) => a.has_data_file_custom_audience);
  const remarketing = advertisers.filter((a) => a.has_remarketing_custom_audience);
  const both = advertisers.filter((a) => a.has_data_file_custom_audience && a.has_remarketing_custom_audience);
  const advertiserList = advertisers.map((a) => {
    const types = [];
    if (a.has_data_file_custom_audience) types.push('data file');
    if (a.has_remarketing_custom_audience) types.push('remarketing');
    if (a.has_in_person_store_visit) types.push('in-store visit');
    return { name: text(a.advertiser_name || ''), types };
  }).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  const catsRaw = await readOne(src, /(^|\/)other_categories_used_to_reach_you\.json$/);
  let categories = [];
  for (const lv of catsRaw?.label_values || []) if (lv.vec) categories = lv.vec.map((v) => text(v.value || '')).filter(Boolean);

  const adsViewed = await readOne(src, /(^|\/)ads_viewed\.json$/);
  const notIntRaw = await readOne(src, /(^|\/)posts_you're_not_interested_in\.json$/);
  const offRaw = await readOne(src, /(^|\/)your_activity_off_meta_technologies\.json$/);
  const offMeta = [];
  for (const entry of offRaw?.apps_and_websites_off_meta_activity || []) {
    const events = entry.events || [];
    const eventTypes = {};
    for (const e of events) eventTypes[e.type || 'UNKNOWN'] = (eventTypes[e.type || 'UNKNOWN'] || 0) + 1;
    offMeta.push({
      name: text(entry.name || ''),
      eventCount: events.length,
      eventTypes,
      lastEvent: events.reduce((max, e) => Math.max(max, sec(e.timestamp)), 0),
    });
  }
  offMeta.sort((a, b) => b.lastEvent - a.lastEvent);

  return {
    stats: {
      totalAdvertisers: advertisers.length,
      withDataFile: dataFile.length,
      withRemarketing: remarketing.length,
      withBoth: both.length,
      adsViewed: Array.isArray(adsViewed) ? adsViewed.length : 0,
      notInterested: (notIntRaw?.impressions_history_posts_not_interested || []).length,
      adCategories: categories.length,
      offMetaApps: offMeta.length,
    },
    categories,
    advertisers: advertiserList,
    offMeta,
  };
}

export async function processExport(src, onProgress = () => {}) {
  const steps = [
    ['profile', buildProfile],
    ['watched', buildWatched],
    ['likedPosts', buildLikedPosts],
    ['likedComments', buildLikedComments],
    ['storyLikes', buildStoryLikes],
    ['comments', buildComments],
    ['followers', buildFollowers],
    ['following', buildFollowing],
    ['blocked', buildBlocked],
    ['unfollowed', buildUnfollowed],
    ['posts', buildPosts],
    ['savedPosts', buildSavedPosts],
    ['closeFriends', buildCloseFriends],
    ['archivedPosts', buildArchivedPosts],
    ['stories', buildStories],
    ['storyInteractions', buildStoryInteractions],
    ['reposts', buildReposts],
    ['profilePhotos', buildProfilePhotos],
    ['ads', buildAds],
  ];
  const results = {};
  for (let i = 0; i < steps.length; i++) {
    onProgress({ step: i + 1, total: steps.length, message: steps[i][0] });
    results[steps[i][0]] = await steps[i][1](src);
  }

  const followerSet = new Set(results.followers.items.map((f) => f.username));
  const followingSet = new Set(results.following.items.map((f) => f.username));
  const notFollowingBack = results.following.items.filter((f) => f.username && !followerSet.has(f.username));
  const youDontFollowBack = results.followers.items.filter((f) => f.username && !followingSet.has(f.username));

  const summary = {
    profile: results.profile,
    stats: {
      reelsWatched: results.watched.reelsWatched || results.watched.watched,
      videosWatched: results.watched.watched,
      watchMinutes: results.watched.minutes,
      likedPosts: results.likedPosts.total,
      likedComments: results.likedComments.total,
      storyLikes: results.storyLikes.total,
      totalLikesGiven: results.likedPosts.total + results.likedComments.total + results.storyLikes.total,
      commentsMade: results.comments.total,
      followers: results.followers.total,
      following: results.following.total,
      blocked: results.blocked.total,
      unfollowed: results.unfollowed.total,
      postsMade: results.posts.total,
      archivedPosts: results.archivedPosts.total,
      stories: results.stories.total,
      storyInteractions: results.storyInteractions.total,
      reposts: results.reposts.total,
      profilePhotos: results.profilePhotos.total,
      savedPosts: results.savedPosts.total,
      closeFriends: results.closeFriends.total,
      notFollowingBack: notFollowingBack.length,
      youDontFollowBack: youDontFollowBack.length,
    },
    firsts: {
      firstLikedPost: results.likedPosts.firstTimestamp,
      firstLikedComment: results.likedComments.firstTimestamp,
      firstComment: results.comments.firstTimestamp,
      firstFollower: results.followers.firstTimestamp,
      firstFollowing: results.following.firstTimestamp,
      firstPost: results.posts.firstTimestamp,
    },
  };

  return {
    htmlOnly: src.format === 'html',
    summary,
    timelines: {
      likedPosts: results.likedPosts.timeline,
      likedComments: results.likedComments.timeline,
      storyLikes: results.storyLikes.timeline,
      comments: results.comments.timeline,
      followers: results.followers.timeline,
      following: results.following.timeline,
      posts: results.posts.timeline,
      savedPosts: results.savedPosts.timeline,
      stories: results.stories.timeline,
    },
    likedPosts: results.likedPosts.items,
    likedComments: results.likedComments.items,
    storyLikes: results.storyLikes.items,
    comments: results.comments.items,
    followers: results.followers.items,
    following: results.following.items,
    blocked: results.blocked.items,
    unfollowed: results.unfollowed.items,
    posts: results.posts.items,
    savedPosts: results.savedPosts.items,
    closeFriends: results.closeFriends.items,
    notFollowingBack,
    youDontFollowBack,
    archivedPosts: results.archivedPosts.items,
    stories: results.stories.items,
    storyInteractions: results.storyInteractions,
    reposts: results.reposts.items,
    profilePhotos: results.profilePhotos.items,
    ads: results.ads,
    src,
  };
}
