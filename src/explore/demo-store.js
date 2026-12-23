// A fictional dashboard for ?demo, built from the same demo year the story uses.
import { demoYear } from '../demo.js';

const monthKey = (year, i) => `${year}-${String(i + 1).padStart(2, '0')}`;
const ts = (year, month, day) => Math.floor(Date.UTC(year, month, day) / 1000);

export function demoExploreStore() {
  const D = demoYear();
  const year = D.year;
  const followers = ['maya.codes', 'jonas.frames', 'ines.runs', 'sam.notes', 'priya.makes', 'leo.walks'].map((username, i) => ({
    ts: ts(year, i, 4 + i), username, url: `https://www.instagram.com/${username}/`,
  }));
  const following = [...followers, { ts: ts(year, 6, 2), username: 'city.light.club', url: 'https://www.instagram.com/city.light.club/' }];
  const posts = D.posts.map((p, i) => ({
    ts: ts(year, i, 12),
    title: p.caption,
    uri: '',
    src: p.images[0],
    allMedia: p.images.map((src) => ({ uri: '', src, isVideo: false })),
    mediaCount: p.count,
    exif: { camera: 'Demo camera' },
  }));
  const stories = D.storyMedia.map((s, i) => ({
    ts: ts(year, i % 12, 8),
    title: '',
    uri: '',
    src: s.src,
    isVideo: false,
  }));
  return {
    demo: true,
    htmlOnly: false,
    summary: {
      profile: {
        username: D.profile.username,
        name: D.profile.name,
        bio: 'Fictional demo year. Nothing here is a real account.',
        website: '',
        profilePhoto: '',
        avatarSrc: D.profile.avatar,
      },
      stats: {
        reelsWatched: D.totals.reelsWatched || D.totals.watched,
        videosWatched: D.totals.watched,
        watchMinutes: D.scroll?.minutes || 0,
        likedPosts: D.totals.postsLiked,
        likedComments: D.totals.likedComments,
        storyLikes: D.totals.storyLikes,
        totalLikesGiven: D.totals.likes,
        commentsMade: D.totals.comments,
        followers: D.profile.followers,
        following: D.profile.following,
        blocked: 2,
        unfollowed: D.totals.unfollowed,
        postsMade: D.totals.posts,
        archivedPosts: 0,
        stories: D.totals.stories,
        storyInteractions: D.totals.polls + D.totals.quizzes,
        reposts: 0,
        profilePhotos: 1,
        savedPosts: D.totals.saved,
        closeFriends: D.profile.closeFriends,
        notFollowingBack: 1,
        youDontFollowBack: 0,
      },
      firsts: {
        firstPost: ts(year, 0, 19),
        firstLikedPost: ts(year, 0, 2),
        firstComment: ts(year, 0, 3),
        firstFollower: ts(year, 0, 4),
        firstFollowing: ts(year, 0, 5),
      },
    },
    timelines: {
      likedPosts: D.monthly.map((m, i) => ({ month: monthKey(year, i), count: m.likes })),
      comments: D.monthly.map((m, i) => ({ month: monthKey(year, i), count: Math.round(m.likes * 0.04) })),
      posts: D.monthly.map((m, i) => ({ month: monthKey(year, i), count: D.posts.filter((p) => p.date.startsWith(['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i])).length })),
      stories: D.storyMonths.map((count, i) => ({ month: monthKey(year, i), count })),
      followers: D.monthly.map((m, i) => ({ month: monthKey(year, i), count: 8 + i })),
      following: D.monthly.map((m, i) => ({ month: monthKey(year, i), count: 6 + (i % 4) })),
      savedPosts: D.monthly.map((m, i) => ({ month: monthKey(year, i), count: m.saved })),
    },
    likedPosts: D.creators.liked.map((c, i) => ({ ts: ts(year, i, 10), url: '', ownerName: '', ownerUsername: c.handle })),
    comments: D.threads.slice(0, 5).map((t, i) => ({ ts: ts(year, i, 11), comment: 'Looks great', mediaOwner: t.name.replace(/\s+/g, '.').toLowerCase(), type: 'post' })),
    followers,
    following,
    blocked: [{ ts: ts(year, 2, 1), username: 'spam.example', url: '' }],
    unfollowed: [{ ts: ts(year, 3, 9), username: 'old.follow', url: '' }],
    posts,
    savedPosts: D.creators.liked.slice(0, 4).map((c, i) => ({ ts: ts(year, i, 18), url: '', owner: c.handle })),
    closeFriends: followers.slice(0, 3),
    notFollowingBack: following.slice(-1),
    youDontFollowBack: [],
    archivedPosts: [],
    stories,
    storyInteractions: {
      items: [{ ts: ts(year, 4, 1), username: 'maya.codes', value: 'Yes', type: 'poll' }],
      total: 1, emoji: 0, polls: 1, questions: 0, quizzes: 0,
    },
    reposts: [],
    profilePhotos: [{ ts: ts(year, 0, 1), uri: '', src: D.profile.avatar, title: '' }],
    ads: {
      stats: { totalAdvertisers: 18, withDataFile: 7, withRemarketing: 9, withBoth: 3, adsViewed: 120, notInterested: 4, adCategories: D.adCategories.length, offMetaApps: 3 },
      categories: D.adCategories,
      advertisers: [
        { name: 'Demo Coffee Co', types: ['remarketing'] },
        { name: 'Trail Shoe Shop', types: ['data file'] },
        { name: 'City Pass', types: ['data file', 'remarketing'] },
      ],
      offMeta: [{ name: 'Demo Notes App', eventCount: 12, eventTypes: { VIEW: 8, PURCHASE: 4 }, lastEvent: ts(year, 10, 2) }],
    },
    src: null,
  };
}
