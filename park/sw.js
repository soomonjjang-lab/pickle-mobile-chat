/* 안심주차 서비스워커 — 셸 캐시 + 웹 푸시 표시 (단일 심플 앱) */
/* v18: 페이지(index)는 HTTP 캐시를 건너뛰고 매번 원본 확인(no-cache) — 새 app.js 버전이 바로 반영 */
/* v19: 알림 탭 주소를 항상 이 서비스워커 scope(…/park/) 기준으로 정규화 — 서버가 '/park/?code=…'
         같은 사이트 루트 경로를 보내도 GitHub Pages 하위 경로에서 404가 나지 않게 */
/* v20: 알림 소리·진동 — silent:false·renotify:true·requireInteraction:true·vibrate [200,100,200] */
/* v22: 차주 받은 이동요청 개별·전체 삭제 — POST /park/api/request/delete, 기기 숨김+재전송 큐 */
/* v21: 운전석(/d/) QR 차주 화면 — 내 보험사 확인·다이렉트 비교견적 우선 배치, 비교견적 시트 payload(code·plate·carType·source) */
var CACHE = 'park-v22';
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
/* 앱은 GitHub Pages 하위 경로(/pickle-mobile-chat/park/)에서 열리므로,
   서버가 보내는 '/park/?code=…'(사이트 루트 기준) 주소나 다른 호스트(b.ddudun.kr) 주소를
   그대로 열면 404가 난다. 어떤 url이 와도 이 scope(…/park/) 안의 주소로만 정규화한다. */
function appBase() { return self.registration.scope; }   /* …/park/ */
function codeOf(d, raw) {
  var c = (d && d.code) ? String(d.code) : '';
  if (c) return c;
  if (!raw) return '';
  try {
    var u = new URL(raw, appBase());
    c = u.searchParams.get('code') || '';
    if (!c) {
      var m = u.pathname.match(/\/(?:park|q|d)\/([A-Za-z0-9]{4,16})\/?$/);
      if (m) c = m[1];
    }
  } catch (e1) {}
  return c;
}
function pushTarget(d) {
  var base = appBase();
  var raw = (d && d.url) ? String(d.url) : '';
  var code = codeOf(d, raw);
  if (code) {
    var view = 'owner';
    try {
      var q = new URL(raw || base, base).searchParams.get('view');
      if (q) view = q;
    } catch (e2) {}
    return base + '?code=' + encodeURIComponent(code.toUpperCase()) + '&view=' + encodeURIComponent(view);
  }
  if (raw) {
    try {
      var u2 = new URL(raw, base), b2 = new URL(base);
      if (u2.origin === b2.origin && u2.pathname.indexOf(b2.pathname) === 0) return u2.href;
    } catch (e3) {}
  }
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
    silent: false,
    requireInteraction: true,
    data: { url: pushTarget(d), code: d.code || '', id: d.id || '', type: d.type || '' },
    vibrate: [200, 100, 200]
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var base = appBase();
  var url = pushTarget(e.notification.data || {});
  if (url.indexOf(base) !== 0) url = base;        /* scope 밖 주소는 열지 않는다 */
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url && list[i].url.indexOf(base) === 0) {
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
    self.registration.showNotification('안심주차 알림 테스트', { body: '이 알림이 보이면 설정이 정상입니다.', icon: '../icons/icon-192.png', silent: false, vibrate: [200, 100, 200] });
  }
});
