/* 안심주차 서비스워커 — 셸 캐시 + 웹 푸시 표시 (단일 심플 앱) */
/* v18: 페이지(index)는 HTTP 캐시를 건너뛰고 매번 원본 확인(no-cache) — 새 app.js 버전이 바로 반영 */
var CACHE = 'park-v18';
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
    var isDoc = u.pathname.slice(-1) === '/' || /\/index\.html$/.test(u.pathname);
    var ask = e.request;
    if (isDoc) {                       /* 페이지 HTML 은 HTTP 캐시를 건너뛰고 원본 확인 */
      try { ask = new Request(e.request.url, { cache: 'reload', credentials: 'same-origin' }); } catch (e1) { ask = e.request; }
    }
    e.respondWith(fetch(ask).then(function (res) {
      if (res && res.ok) {
        var cp = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, cp); });
      }
      return res;
    }).catch(function () { return caches.match(e.request).then(function (h) { return h || caches.match('./index.html'); }); }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (hit) {
    if (hit) return hit;
    return fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var cp = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, cp); });
      }
      return res;
    }).catch(function () { return caches.match('./index.html'); });
  }));
});

/* ───────── 웹 푸시 (서버 payload: {title, body, tag, code, id, type, url, at}) ───────── */
function pushTarget(d) {
  var base = self.registration.scope;             /* …/park/ */
  if (d && d.url) { try { return new URL(d.url, base).href; } catch (e1) {} }
  if (d && d.code) return base + '?code=' + encodeURIComponent(d.code) + '&view=owner';
  return base;
}
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  var title = d.title || '안심주차';
  var body = d.body || (d.type === 'move' ? '차주님, 차량 이동 요청이 도착했어요.' : '새로운 연락이 도착했습니다.');
  e.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: '../icons/icon-192.png',
    badge: '../icons/icon-192.png',
    tag: d.tag || ('park-' + (d.id || Date.now())),
    renotify: true,
    data: { url: pushTarget(d), code: d.code || '', id: d.id || '', type: d.type || '' },
    vibrate: [80, 40, 80]
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf('/park/') >= 0) {
        var win = list[i];
        return win.focus().then(function () {
          if (url && win.navigate && win.url !== url) return win.navigate(url).catch(function () {});
          return win;
        });
      }
    }
    return clients.openWindow(url);
  }));
});
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'test') {
    self.registration.showNotification('안심주차 알림 테스트', { body: '이 알림이 보이면 설정이 정상입니다.', icon: '../icons/icon-192.png' });
  }
});
