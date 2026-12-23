// Explore dashboard: drop an export, or open the demo, and browse charts and lists.
// Data stays in this tab. Adapted from Journalism Relay's Instagram Data Visualizer (MIT).

import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/instrument-sans/index.css';
import './explore.css';
import { Chart } from 'chart.js/auto';
import { zipSource, fileSource, isZip, readDroppedEntries } from '../ingest/source.js';
import { htmlSource } from '../ingest/html.js';
import { processExport } from './processor.js';
import { demoExploreStore } from './demo-store.js';
import { esc, igProfileUrl, safeHttpUrl, safeIgUrl, fmtDate, fmtNumber } from './safe.js';
import { safeMediaSrc } from '../safe-url.js';
import { loadExportCache, saveExportCache, clearExportCache } from '../export-cache.js';

const $ = (id) => document.getElementById(id);
const PAGE = 40;
const mediaUrls = new Map();
let store = null;
let charts = [];

function show(name) {
  $('exLanding').hidden = name !== 'landing';
  $('exWork').hidden = name !== 'work';
  $('exDash').hidden = name !== 'dash';
}

function fail(msg) {
  show('landing');
  $('exErr').hidden = false;
  $('exErr').textContent = msg;
}

async function mediaSrc(uri, fallback) {
  const safeFallback = safeMediaSrc(fallback);
  if (safeFallback) return safeFallback;
  if (!uri || !store?.src) return '';
  if (mediaUrls.has(uri)) return mediaUrls.get(uri);
  const path = store.src.resolve?.(uri);
  if (!path) return '';
  try {
    const blob = await store.src.blob(path);
    if (!blob) return '';
    const url = safeMediaSrc(URL.createObjectURL(blob));
    if (url) mediaUrls.set(uri, url);
    return url;
  } catch { return ''; }
}

function userLink(username) {
  const href = igProfileUrl(username);
  const label = `@${esc(username || 'unknown')}`;
  return href ? `<a class="ex-user" href="${esc(href)}" target="_blank" rel="noopener">${label}</a>` : `<span class="ex-user">${label}</span>`;
}

function extLink(url, label) {
  const href = safeIgUrl(url);
  return href ? `<a class="ex-link" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>` : '';
}

function renderList(container, items, render, moreBtn, searchEl, match) {
  let filtered = items;
  let shown = 0;
  const draw = (reset) => {
    if (reset) { container.innerHTML = ''; shown = 0; }
    if (!filtered.length) {
      container.innerHTML = '<p class="ex-empty">Nothing in this list.</p>';
      if (moreBtn) moreBtn.hidden = true;
      return;
    }
    const batch = filtered.slice(shown, shown + PAGE);
    container.insertAdjacentHTML('beforeend', batch.map(render).join(''));
    shown += batch.length;
    if (moreBtn) moreBtn.hidden = shown >= filtered.length;
  };
  if (moreBtn) moreBtn.onclick = () => draw(false);
  if (searchEl) {
    searchEl.oninput = () => {
      const q = searchEl.value.toLowerCase().trim();
      filtered = q ? items.filter((item) => match(item, q)) : items;
      draw(true);
    };
  }
  draw(true);
}

function statCards(stats) {
  const watchHours = (stats.watchMinutes || 0) / 60;
  const hours = stats.watchMinutes >= 90
    ? `${watchHours < 100 && Math.round(watchHours * 10) / 10 !== Math.round(watchHours) ? Math.round(watchHours * 10) / 10 : Math.round(watchHours)} hr`
    : stats.watchMinutes >= 5 ? `${Math.round(stats.watchMinutes)} min` : '';
  return [
    [stats.reelsWatched || stats.videosWatched || '', stats.reelsWatched ? 'Reels watched' : 'Videos watched'],
    [hours, 'Hours watched'],
    [stats.likedPosts, 'Posts liked'],
    [stats.commentsMade, 'Comments made'],
    [stats.postsMade, 'Posts made'],
    [stats.stories, 'Stories'],
    [stats.savedPosts, 'Saved posts'],
    [stats.followers, 'Followers'],
    [stats.following, 'Following'],
    [stats.notFollowingBack, "Don't follow back"],
    [stats.youDontFollowBack, "You don't follow back"],
    [stats.closeFriends, 'Close friends'],
    [stats.unfollowed, 'Unfollowed'],
    [stats.totalLikesGiven, 'Total likes given'],
  ].filter(([n, l]) => (l !== 'Reels watched' && l !== 'Videos watched' && l !== 'Hours watched') || (n !== '' && n != null && n !== 0)).map(([n, l]) => `<div class="ex-stat"><b>${typeof n === 'number' ? fmtNumber(n) : esc(n)}</b><span>${l}</span></div>`).join('');
}

function makeChart(id, data, color) {
  const canvas = $(id);
  if (!canvas || !data?.length) return;
  charts.push(new Chart(canvas, {
    type: 'bar',
    data: {
      labels: data.map((d) => d.month),
      datasets: [{ data: data.map((d) => d.count), backgroundColor: color, borderRadius: 4 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 }, grid: { display: false } },
        y: { beginAtZero: true, grid: { color: '#14101114' } },
      },
    },
  }));
}

async function renderDashboard() {
  charts.forEach((c) => c.destroy());
  charts = [];
  const p = store.summary.profile || {};
  $('exName').textContent = p.name || 'Your account';
  $('exUser').textContent = p.username ? `@${p.username}` : '';
  $('exBio').textContent = p.bio || '';
  const web = safeHttpUrl(p.website);
  $('exWeb').hidden = !web;
  if (web) { $('exWeb').href = web; $('exWeb').textContent = web.replace(/^https?:\/\//, ''); }
  const photo = await mediaSrc(p.profilePhoto, p.avatarSrc);
  const photoSrc = safeMediaSrc(photo);
  $('exPhoto').hidden = !photoSrc;
  if (photoSrc) $('exPhoto').src = photoSrc;
  $('exPhotoBtn').hidden = !(store.profilePhotos || []).length;
  $('exHtmlBanner').hidden = !store.htmlOnly;
  $('exPlay').href = store.demo ? '/?demo' : '/';
  $('exStats').innerHTML = statCards(store.summary.stats);
  $('exFirsts').innerHTML = [
    ['First post', store.summary.firsts.firstPost],
    ['First like', store.summary.firsts.firstLikedPost],
    ['First comment', store.summary.firsts.firstComment],
    ['First follower', store.summary.firsts.firstFollower],
  ].filter((x) => x[1]).map(([l, ts]) => `<div><b>${l}</b><span>${fmtDate(ts)}</span></div>`).join('');

  const t = store.timelines;
  makeChart('chart-likes', t.likedPosts, '#ff4a1c');
  makeChart('chart-comments', t.comments, '#2233ff');
  makeChart('chart-posts', t.posts, '#0d4a37');
  makeChart('chart-stories', t.stories, '#ff4a1c');
  makeChart('chart-followers', t.followers, '#2233ff');
  makeChart('chart-following', t.following, '#0d4a37');
  makeChart('chart-saved', t.savedPosts, '#ff4a1c');

  const connItems = () => store[$('connTabs').querySelector('.active')?.dataset.list] || [];
  const drawConn = () => renderList($('connList'), connItems(), (item) => `<div class="ex-row">${userLink(item.username)}<span>${fmtDate(item.ts)}</span></div>`, $('connMore'), $('connSearch'), (item, q) => (item.username || '').toLowerCase().includes(q));
  drawConn();
  $('connTabs').onclick = (e) => {
    const btn = e.target.closest('[data-list]');
    if (!btn) return;
    $('connTabs').querySelectorAll('.ex-subtab').forEach((b) => b.classList.toggle('active', b === btn));
    drawConn();
  };

  renderList($('commentList'), store.comments, (item) => `<div class="ex-row col">${userLink(item.mediaOwner)}<span class="ex-badge">${esc(item.type)}</span><p>${esc(item.comment)}</p><span>${fmtDate(item.ts)}</span></div>`, $('commentMore'), $('commentSearch'), (item, q) => `${item.comment} ${item.mediaOwner}`.toLowerCase().includes(q));
  renderList($('likeList'), store.likedPosts, (item) => `<div class="ex-row">${userLink(item.ownerUsername)}${extLink(item.url, 'view post')}<span>${fmtDate(item.ts)}</span></div>`, $('likeMore'), $('likeSearch'), (item, q) => (item.ownerUsername || '').toLowerCase().includes(q));
  renderList($('savedList'), store.savedPosts, (item) => `<div class="ex-row">${userLink(item.owner)}${extLink(item.url, 'view post')}<span>${fmtDate(item.ts)}</span></div>`, $('savedMore'), $('savedSearch'), (item, q) => (item.owner || '').toLowerCase().includes(q));

  const posts = store.posts || [];
  $('postsGrid').innerHTML = '';
  for (const post of posts.slice(0, 24)) {
    const src = await mediaSrc(post.uri, post.src);
    $('postsGrid').insertAdjacentHTML('beforeend', `<article class="ex-card">${src ? `<img src="${esc(src)}" alt="">` : ''}<p>${esc(post.title || '(no caption)')}</p><small>${fmtDate(post.ts)}</small></article>`);
  }

  $('storyStats').innerHTML = [
    [store.stories.length, 'Stories'],
    [store.storyInteractions.total, 'Interactions'],
    [store.storyInteractions.polls, 'Polls'],
    [store.storyInteractions.quizzes, 'Quizzes'],
  ].map(([n, l]) => `<div class="ex-stat"><b>${fmtNumber(n)}</b><span>${l}</span></div>`).join('');
  $('storiesGrid').innerHTML = '';
  for (const s of (store.stories || []).slice(0, 18)) {
    const src = await mediaSrc(s.uri, s.src);
    $('storiesGrid').insertAdjacentHTML('beforeend', `<article class="ex-card">${src ? `<img src="${esc(src)}" alt="">` : ''}<p>${esc(s.title || 'Story')}</p><small>${fmtDate(s.ts)}</small></article>`);
  }
  $('storyInts').innerHTML = (store.storyInteractions.items || []).slice(0, 40).map((i) => `<div class="ex-row">${userLink(i.username)}<span class="ex-badge">${esc(i.type)}</span><span>${esc(i.value)}</span><span>${fmtDate(i.ts)}</span></div>`).join('');

  const ads = store.ads || { stats: {}, categories: [], advertisers: [], offMeta: [] };
  $('adsStats').innerHTML = [
    [ads.stats.totalAdvertisers, 'Advertisers'],
    [ads.stats.withDataFile, 'Have your data'],
    [ads.stats.withRemarketing, 'Remarketing'],
    [ads.stats.offMetaApps, 'Off-Meta apps'],
  ].map(([n, l]) => `<div class="ex-stat"><b>${fmtNumber(n)}</b><span>${l}</span></div>`).join('');
  $('adsCats').innerHTML = (ads.categories || []).map((c) => `<span>${esc(c)}</span>`).join('');
  $('offMeta').innerHTML = (ads.offMeta || []).map((o) => `<div class="ex-row"><b>${esc(o.name)}</b><span>${fmtNumber(o.eventCount)} events</span><span>${fmtDate(o.lastEvent)}</span></div>`).join('');
  renderList($('advList'), ads.advertisers || [], (a) => `<div class="ex-row"><b>${esc(a.name)}</b><span>${esc((a.types || []).join(', '))}</span></div>`, $('advMore'), $('advSearch'), (a, q) => (a.name || '').toLowerCase().includes(q));

  if (store.htmlOnly) {
    document.querySelectorAll('.ex-tab').forEach((tab) => {
      tab.hidden = !['overview', 'connections'].includes(tab.dataset.tab);
    });
  } else {
    document.querySelectorAll('.ex-tab').forEach((tab) => { tab.hidden = false; });
  }
  show('dash');
}

async function openFiles(files, items) {
  $('exErr').hidden = true;
  show('work');
  $('exWorkH').textContent = 'Opening your export';
  try {
    const flags = await Promise.all((files || []).map(isZip));
    const zips = (files || []).filter((_, i) => flags[i]);
    let src = zips.length ? await zipSource(zips) : fileSource(items || files.map((file) => ({ path: file.webkitRelativePath || file.name, file })));
    const isHtml = !src.paths.some((p) => p.endsWith('.json')) && src.paths.some((p) => p.endsWith('.html'));
    if (isHtml) src = htmlSource(src);
    $('exWorkH').textContent = 'Building your dashboard';
    store = await processExport(src, ({ message }) => { $('exWorkP').textContent = `Reading ${message}…`; });
    store.htmlOnly = isHtml;
    await saveExportCache({ files, items });
    await renderDashboard();
  } catch (e) {
    console.error(e);
    fail('That export could not be read. Try the zip Instagram sent, or all of its parts together.');
  }
}

$('exPick').onclick = () => $('exFile').click();
$('exPickDir').onclick = () => $('exDir').click();
$('exFile').onchange = () => { const f = [...$('exFile').files]; $('exFile').value = ''; if (f.length) openFiles(f); };
$('exDir').onchange = () => {
  const items = [...$('exDir').files].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
  $('exDir').value = '';
  if (items.length) openFiles(null, items);
};
$('exDemo').onclick = async () => { store = demoExploreStore(); await renderDashboard(); };
$('exAgain').onclick = async () => { store = null; await clearExportCache(); show('landing'); };
$('exTabs').onclick = (e) => {
  const tab = e.target.closest('[data-tab]');
  if (!tab) return;
  $('exTabs').querySelectorAll('.ex-tab').forEach((b) => b.classList.toggle('active', b === tab));
  document.querySelectorAll('.ex-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tab.dataset.tab}`));
};
$('exPhotoBtn').onclick = async () => {
  $('exPhotoGrid').innerHTML = '';
  for (const p of store.profilePhotos || []) {
    const src = await mediaSrc(p.uri, p.src);
    if (src) $('exPhotoGrid').insertAdjacentHTML('beforeend', `<article class="ex-card"><img src="${esc(src)}" alt=""><small>${fmtDate(p.ts)}</small></article>`);
  }
  $('exModal').hidden = false;
};
$('exModalClose').onclick = () => { $('exModal').hidden = true; };
$('exModal').onclick = (e) => { if (e.target === $('exModal')) $('exModal').hidden = true; };

const drop = $('exDrop');
drop.addEventListener('dragover', (e) => e.preventDefault());
drop.addEventListener('drop', async (e) => {
  e.preventDefault();
  const entries = [...(e.dataTransfer.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.some((x) => x.isDirectory)) {
    const items = await readDroppedEntries(entries);
    if (items.length) openFiles(null, items);
    return;
  }
  if (e.dataTransfer.files.length) openFiles([...e.dataTransfer.files]);
});

async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.has('demo')) {
    store = demoExploreStore();
    await renderDashboard();
    return;
  }
  if (q.get('from') === 'recap') {
    const cached = await loadExportCache();
    if (cached) {
      await openFiles(cached.files.length ? cached.files : null, cached.items.length ? cached.items : null);
    }
  }
}
boot();
