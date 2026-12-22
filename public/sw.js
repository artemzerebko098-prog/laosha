const CACHE = 'laosha-shell-v13';
const SHELL = [
  '/',
  '/index.html',
  '/css/app.css',
  '/js/app.js',
  '/js/audio.js',
  '/js/mascot.js',
  '/js/icons.js',
  '/js/config.js',
  '/js/share.js',
  '/js/theme.js',
  '/js/tour.js',
  '/js/handwriting.js',
  '/js/arcade.js',
  '/js/arcade-fx.js',
  '/js/sfx.js',
  '/js/catcher.js',
  '/js/lanterns.js',
  '/js/mahjong.js',
  '/shared/arcade.js',
  '/shared/srs.js',
  '/shared/pinyin.js',
  '/shared/sentences.js',
  '/shared/progress.js',
  '/shared/clock.js',
  '/shared/streak.js',
  '/shared/quiz.js',
  '/shared/study.js',
  '/shared/today.js',
  '/shared/onboarding.js',
  '/shared/lesson-flow.js',
  '/shared/dictionary-filters.js',
  '/shared/games-setup.js',
  '/shared/hsk.js',
  '/shared/course.js',
  '/shared/assessments.js',
  '/shared/dialogues.js',
  '/shared/chapter-art.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/images/laosha-avatar.jpg',
  '/images/laosha-praise.jpg',
  '/img/laosha-tea.png',
  '/img/laosha-happy.png',
  '/img/laosha-support.png',
  '/img/laosha-write.png',
  '/img/laosha-teach.png',
  '/img/game-catch.jpg',
  '/img/game-lanterns.jpg',
  '/img/game-mahjong.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
    )).then(() => self.clients.claim()),
  );
});

function isApi(url) {
  return url.pathname.startsWith('/api/');
}

function isHtml(request, url) {
  return request.mode === 'navigate'
    || url.pathname === '/'
    || url.pathname.endsWith('.html');
}

async function networkOnly(request) {
  return fetch(request);
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && request.method === 'GET') {
      cache.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const fallback = await cache.match('/') || await cache.match('/index.html');
      if (fallback) return fallback;
    }
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isApi(url)) {
    event.respondWith(networkOnly(request));
    return;
  }

  if (isHtml(request, url) || url.pathname === '/sw.js' || url.pathname === '/manifest.webmanifest') {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(networkFirst(request));
});
