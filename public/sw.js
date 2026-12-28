const CACHE = 'laosha-shell-v27';
const SHELL = [
  '/',
  '/index.html',
  '/css/app.css',
  '/js/app.js',
  '/js/audio.js',
  '/js/mascot.js',
  '/js/icons.js',
  '/js/config.js',
  '/js/storage.js',
  '/js/platform.js',
  '/js/share.js',
  '/js/theme.js',
  '/js/tour.js',
  '/js/handwriting.js',
  '/js/arcade.js',
  '/js/arcade-fx.js',
  '/js/sfx.js',
  '/js/tones.js',
  '/js/lanterns.js',
  '/js/mahjong.js',
  '/js/marathon.js',
  '/shared/arcade.js',
  '/shared/tones-game.js',
  '/shared/marathon.js',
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
  '/shared/bulk-import.js',
  '/shared/pinyin-check.js',
  '/shared/deeplinks.js',
  '/shared/share-preview.js',
  '/shared/analytics.js',
  '/shared/entitlements.js',
  '/shared/reminders.js',
  '/shared/cram.js',
  '/shared/listening.js',
  '/shared/deck-quiz.js',
  '/shared/shortcuts.js',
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
  '/img/game-tones.svg',
  '/img/game-lanterns.jpg',
  '/img/game-mahjong.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(
        SHELL.map((url) => fetch(new Request(url, { cache: 'reload' })).then((res) => {
          if (!isCacheable(res)) throw new Error(`Precache failed: ${url} (${res.status})`);
          return cache.put(url, res);
        })),
      ))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
    )).then(() => self.clients.claim()),
  );
});

const NETWORK_TIMEOUT_MS = 3500;

function isApi(url) {
  return url.pathname.startsWith('/api/');
}

function isJsModule(url) {
  return url.pathname.endsWith('.js') && (
    url.pathname.startsWith('/js/')
    || url.pathname.startsWith('/shared/')
    || url.pathname.startsWith('/vendor/')
  );
}

function isCacheable(response) {
  return Boolean(response && response.ok && response.status === 200 && response.type === 'basic');
}

async function networkOnly(request) {
  return fetch(request);
}

async function cachedFallback(cache, request) {
  const cached = await cache.match(request);
  if (cached) return cached;
  if (request.mode === 'navigate') {
    return (await cache.match('/')) || (await cache.match('/index.html')) || null;
  }
  return null;
}

/* Для ES-модулей нельзя смешивать свежий app.js и старый кэш по таймауту 3.5 с:
   иначе на LTE ломается связывание импортов. В онлайне всегда ждём сеть (no-cache),
   а кэш текущей версии отдаём только при реальном обрыве сети (офлайн). */
async function networkFirstModule(request) {
  const cache = await caches.open(CACHE);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fresh = await fetch(new Request(request, { cache: 'no-cache' }));
      if (isCacheable(fresh) && request.method === 'GET') {
        cache.put(request, fresh.clone()).catch(() => {});
      }
      if (fresh && (fresh.ok || fresh.type === 'opaqueredirect')) return fresh;
    } catch {
      // retry once on transient network hiccup before falling back to cache
    }
  }
  const fallback = await cachedFallback(cache, request);
  if (fallback) return fallback;
  return fetch(request);
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const fallback = await cachedFallback(cache, request);

  const networkPromise = fetch(request).then((fresh) => {
    if (isCacheable(fresh) && request.method === 'GET') {
      cache.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  });

  if (!fallback) {
    return networkPromise;
  }

  let timer;
  try {
    const timedOut = Symbol('timeout');
    const winner = await Promise.race([
      networkPromise,
      new Promise((resolve) => { timer = setTimeout(() => resolve(timedOut), NETWORK_TIMEOUT_MS); }),
    ]);
    if (winner === timedOut) {
      // Не даём повторному открытию зависнуть: отдаём кэш, а сеть пусть дообновит кэш в фоне
      networkPromise.catch(() => {});
      return fallback;
    }
    if (winner && (winner.ok || winner.type === 'opaqueredirect')) return winner;
    return fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;

  if (isApi(url)) {
    event.respondWith(networkOnly(request));
    return;
  }

  if (isJsModule(url)) {
    event.respondWith(networkFirstModule(request));
    return;
  }

  event.respondWith(networkFirst(request));
});