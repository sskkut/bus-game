/* ============================================================
   Service Worker — PWA化（オフラインでも遊べるようにする）
   方式: キャッシュファースト
     1. インストール時に必要なファイルを全部キャッシュする
     2. 以降はキャッシュから即返す（＝オフラインOK・爆速起動）
   ゲームを更新したら CACHE_NAME の数字を上げること
   ============================================================ */

const CACHE_NAME = 'bus-game-v3';

// キャッシュしておくファイル一覧
const FILES = [
  './',
  './index.html',
  './style.css',
  './game.js',
  './wash.js',
  './menu.js',
  './audio.js',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

// インストール時: まとめてキャッシュ
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

// 有効化時: 古いバージョンのキャッシュを掃除
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// リクエスト時: キャッシュにあればそれを返す。なければネットへ
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
