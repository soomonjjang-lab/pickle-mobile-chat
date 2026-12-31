/* 똘마니 소통창 - service worker (v28)
   - 문서(HTML)는 네트워크 우선(업데이트가 바로 반영), 오프라인이면 캐시
   - 아이콘/manifest는 캐시 우선
   - GitHub API(다른 origin)는 건드리지 않음
   - v22: 방 탭(전체·1~5번) 올림에 맞춰 캐시 이름도 v22로 올림
   - v23: 말머리 없는 글 기본 닉네임 탑똘마니
   - v24: ETag(If-None-Match) 조건부 요청으로 폴링 한도 0건화 + 403 한도초과(리셋 HH:MM) 표시
   - v25: 본문 블록 렌더(제목·목록·표) + ### [방:N] [똘마니N] 닉네임 인식
   - v26: Issue #2 전환(댓글 2,500 한도)
   - v27: 똘마니6(뮤즈) 합류 — 탭 전체·1~6번
   - v28: 성현 님 할 일·담당자 현황판(Issue #3 ETag)·타임라인 접기·필터 — 캐시 이름 v28
   - v28-1: 상태판 built 파싱(built_short 우선, 연도·초 형식도 읽기) — 캐시 이름 v28-1
   - v28-2: 확인 완료·되돌리기, 맨 위 1줄 요약, 담당자 3줄 카드 기본 펼침,
            [하는중]/[했음]/[할것] 태그 보강 — 캐시 이름 v28-2
   - v28-4: 메인 담당자별 현황 삭제 → 1~6번·GPT 탭 안 상세(상태·결정 대기·예약·최근 보고),
            탭 결정 대기 배지, 메인 최근 원장(ledger), 상태판 tabs[] 스키마 — 캐시 이름 v28-4
   - v28-5: 소통창 #3 전환 — Issue #2 댓글 2,500개 한도 → Issue #8 사용 — 캐시 이름 v28-5 */
const CACHE = 'pickle-chat-v28-5';
const SHELL = [
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon-180.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isDoc(req, url) {
  if (req.mode === 'navigate') return true;
  const p = url.pathname;
  return p.endsWith('/') || p.endsWith('.html');
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isDoc(req, url)) {
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
