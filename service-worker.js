/**
 * Diet Skill V1.0 — Offline Service Worker
 *
 * Caches the complete application shell, nutrition modules, and all local food images.
 * Uses explicit cache versioning so updates cleanly refresh assets while preserving IndexedDB user data.
 */

const CACHE_VERSION = 'diet-skill-v1.2.0';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './manifest.json',
  './data/foods.js',
  './data/presets.js',
  './data/nutrition.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png',
  './assets/images/fallback.svg',
  './assets/images/chicken-leg.jpg',
  './assets/images/chicken-breast.jpg',
  './assets/images/rohu-fish.jpg',
  './assets/images/prawns.jpg',
  './assets/images/eggs.jpg',
  './assets/images/soya-chunks.jpg',
  './assets/images/chana-dal.jpg',
  './assets/images/moong-dal-yellow.jpg',
  './assets/images/whole-green-moong.jpg',
  './assets/images/moong-dal-green.jpg',
  './assets/images/toor-dal.jpg',
  './assets/images/masoor-dal-red.jpg',
  './assets/images/urad-dal-white.jpg',
  './assets/images/whole-masoor.jpg',
  './assets/images/urad-dal-black.jpg',
  './assets/images/whole-chole.jpg',
  './assets/images/rajma.jpg',
  './assets/images/kala-chana.jpg',
  './assets/images/basmati-rice.jpg',
  './assets/images/rava-suji.jpg',
  './assets/images/potatoes.jpg',
  './assets/images/brinjal.jpg',
  './assets/images/cabbage.jpg',
  './assets/images/spinach.jpg',
  './assets/images/cauliflower.jpg',
  './assets/images/green-beans.jpg',
  './assets/images/cucumber.jpg',
  './assets/images/tomatoes.jpg',
  './assets/images/capsicum.jpg',
  './assets/images/onion.jpg',
  './assets/images/mushrooms.jpg',
  './assets/images/broccoli.jpg',
  './assets/images/lettuce.jpg',
  './assets/images/apple.jpg',
  './assets/images/orange.jpg',
  './assets/images/banana.jpg',
  './assets/images/pomegranate.jpg',
  './assets/images/watermelon.jpg',
  './assets/images/grapes.jpg',
  './assets/images/mango.jpg',
  './assets/images/sesame-seeds.jpg',
  './assets/images/chia-seeds.jpg',
  './assets/images/peanuts.jpg',
  './assets/images/coconut.jpg',
  './assets/images/almonds.jpg',
  './assets/images/regular-curd.jpg',
  './assets/images/lemon.jpg',
  './assets/images/ginger.jpg',
  './assets/images/garlic.jpg',
  './assets/images/green-chilli.jpg',
  './assets/images/mint-leaves.jpg',
  './assets/images/coriander-leaves.jpg',
  './assets/images/coriander-mint-chutney.jpg',
  './assets/images/sunflower-oil.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window' }).then((clients) => {
          clients.forEach((client) => {
            client.postMessage({ type: 'CACHE_READY', version: CACHE_VERSION });
          });
        })
      )
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'CHECK_CACHE_READY') {
    caches.has(CACHE_VERSION).then((exists) => {
      if (exists && event.source) {
        event.source.postMessage({ type: 'CACHE_READY', version: CACHE_VERSION });
      }
    });
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: serve cached index.html when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => {
        if (cached) return cached;
        return fetch(request).catch(() => caches.match('./index.html'));
      })
    );
    return;
  }

  // Static assets & local food images: Cache-first with network fallback
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => {
          if (request.destination === 'image') {
            return caches.match('./assets/images/fallback.svg');
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
