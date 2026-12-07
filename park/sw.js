/* 안심주차 서비스워커 — 셸 캐시 + 웹 푸시 표시 (단일 심플 앱) */
/* v15: A안 개편(2026-12-07) — 미등록 QR 등록폼 · 차종 대표 이미지 · 원탭 이동요청 · 웹푸시 */
var CACHE = 'park-v15';
var SHELL = ['./', './index.html', './app.css', './app.js', './vendor/qrcode.js', './manifest.json', './img/hero-car.jpg', './img/visitor-car.jpg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL).catch(function () {}); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.indexOf('/park/api/') >= 0) return;
  if (u.origin !== location.origin) return;
  // 코드(app.css/app.js/index)는 네트워크 우선 — 폰에서 바로 새 버전이 뜨게
  var netFirst = /\/(app\.(css|js)|index\.html)$/.test(u.pathname) || u.pathname.slice(-1) === '/';
  if (netFirst) {
    e.respondWith(fetch(e.request).then(function (res) {
      var cp = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, cp); });
      return res;
    }).catch(function () { return caches.match(e.request).then(function (h) { return h || caches.match('./index.html'); }); }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (hit) {
    return hit || fetch(e.request).then(function (res) {
      var cp = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, cp); });
      return res;
    }).catch(function () { return caches.match('./index.html'); });
  }));
});
/* 웹 푸시 (서버가 VAPID로 보낼 때) */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || '안심주차', {
    body: d.body || '새로운 연락이 도착했습니다.',
    icon: '../icons/icon-192.png',
    badge: '../icons/icon-192.png',
    data: { url: d.url || './' },
    vibrate: [80, 40, 80]
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) { if (list[i].url.indexOf('/park/') >= 0) return list[i].focus(); }
    return clients.openWindow(url);
  }));
});
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'test') {
    self.registration.showNotification('안심주차 알림 테스트', { body: '이 알림이 보이면 설정이 정상입니다.', icon: '../icons/icon-192.png' });
  }
});
