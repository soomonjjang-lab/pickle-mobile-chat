/* 안심주차 웹앱 — 똘마니2 (2026-12-03)
   방문자(/q/) · 차주(/d/) · 소통(AI봇+1:1) · 비교견적 · 무료 QR · 선물하기
   - 차주 판별은 URL 토큰 없이 기기 세션(park.v1.owner)으로만
   - 서버는 /park/api/* (pams-relay/park_routes.py). 서버가 없으면 기기 저장 모드로 동작 */
(function () {
  'use strict';

  /* ───────────── 상수 ───────────── */
  var DEFAULT_API = 'https://sunrise-deputy-usually-pharmacology.trycloudflare.com';
  var SITE = 'https://soomonjjang-lab.github.io/pickle-mobile-chat/park/';
  var SHORT = 'https://b.ddudun.kr';
  var CLAIM = 'https://b.ddudun.kr/claim';
  var VERSION = '2026-12-03.1';

  var INSURERS = [
    ['삼성화재', '1588-5114'], ['현대해상', '1588-5656'], ['KB손해보험', '1544-0114'],
    ['DB손해보험', '1588-0100'], ['메리츠화재', '1566-7711'], ['한화손해보험', '1566-8000'],
    ['롯데손해보험', '1588-3344'], ['흥국화재', '1688-1688'], ['MG손해보험', '1588-5959'],
    ['캐롯손해보험', '1566-0300'], ['하나손해보험', '1566-3000'], ['농협손해보험', '1644-9000'],
    ['AXA손해보험', '1566-1566'], ['AIG손해보험', '1544-2792'], ['기타', '']
  ];
  var QUICK = [
    { k: 'move', t: '출차 시 이동 요청', msg: '출차 예정이시면 잠시 차량을 이동해 주세요.', ic: 'car' },
    { k: 'double', t: '이중주차 이동 요청', msg: '이중주차로 차량이 나갈 수 없습니다. 잠시 이동해 주세요.', ic: 'cars' },
    { k: 'note', t: '차량 특이사항 안내', msg: '차량에 특이사항이 있어 안내드립니다. 확인 부탁드립니다.', ic: 'info' }
  ];
  var REPLIES = ['바로 이동하겠습니다', '10분 안에 이동합니다', '지금 출차 중입니다'];

  /* 폴백 지식(서버 보리 KB 연결 전) — 과실비율·보상 금액은 단정하지 않는다 */
  var FAQ = [
    { k: ['사고', '접수', '사고났', '추돌'], a: '사고 시 순서입니다.\n1) 비상등·삼각대, 가드레일 밖으로 대피\n2) 119(인명) / 112(분쟁)\n3) 상대 차량 번호·보험사, 현장·파손 사진\n4) 내 보험사 사고접수(24시간)\n5) 견인·대차는 보험사 안내로 진행\n\n과실비율·보상 금액은 현장 상황과 보험사 심사로 달라 단정하지 않습니다.' },
    { k: ['청구', '서류', '보험금'], a: '자동차보험 보험금 청구는 보험사별 서류가 조금씩 다릅니다.\n· 필요서류는 보험사 앱/홈페이지에서 확인\n· 진단서·견적서·사고사실확인원이 필요한 경우가 있습니다.\n· 간편 청구: b.ddudun.kr/claim 에서 청구서를 자동 작성해 팩스로 보낼 수 있습니다.' },
    { k: ['긴급', '출동', '견인', '배터리', '펑크'], a: '24시간 긴급출동은 가입 보험사 콜센터로 접수합니다.\n삼성화재 1588-5114 · 현대해상 1588-5656 · KB 1544-0114 · DB 1588-0100\n\n견인 거리·횟수, 배터리 충전 등은 가입 특약에 따라 다르므로 접수 시 확인하세요.' },
    { k: ['비교', '견적', '다이렉트', '갱신'], a: '자동차보험은 만기 전 갱신 견적으로 보험료 차이를 확인할 수 있습니다.\n이름·연락처·차량명만 남기면 담당 설계사가 비교견적을 안내합니다.\n운전자보험을 함께 비교하면 보장 공백을 확인하기 좋습니다.' },
    { k: ['운전자', '운전자보험'], a: '운전자보험은 자동차보험과 보장 범위가 다릅니다(형사·행정 비용 등).\n상품별 보장·면책이 다르므로 가입 전 약관 확인이 필요하고, 이 화면에서는 보장 여부를 단정하지 않습니다.' },
    { k: ['안심번호', '050'], a: '안심번호(050)는 실제 휴대폰 번호 대신 표시되는 대표번호입니다.\n· 통신사/안심번호 서비스에 가입해 차량 연락처를 050 번호로 바꿔 표기\n· QR 서비스는 번호를 아예 노출하지 않으므로, 스티커에 전화번호를 직접 인쇄할 때 유용합니다.' },
    { k: ['알림', '푸시', '안뜨'], a: '폰 알림이 안 뜰 때 확인하세요.\n1) 안심주차를 홈 화면에 추가(PWA) — iPhone은 iOS 16.4 이상\n2) 브라우저 알림 권한 허용\n3) 배터리 최적화/절전 예외\n4) 카카오톡 알림톡·050 문자는 발신 프로필·발신번호 등록 후 사용' },
    { k: ['개인정보', '동의', '수집'], a: '이름·연락처·차량명은 비교견적·상담 목적으로만 수집하고, 안내한 보유기간 후 파기합니다. 동의를 거부하면 상담을 받을 수 없습니다. 자세한 내용은 신청 화면의 동의문을 확인하세요.' },
    { k: ['QR', '큐알', '스티커', '사용'], a: '안심주차 QR 사용법\n1) 무료 QR 만들기에서 차량·연락처·보험사 등록\n2) 받은 QR을 유리 안쪽에 부착\n3) 방문자는 스캔 후 정형 메시지만 전송(번호 노출 없음)\n4) 차주는 알림을 받고 원터치로 답장' },
    { k: ['합의', '현장합의'], a: '현장 합의는 나중에 보상 범위가 달라질 수 있어 신중해야 합니다.\n보험사 접수 후 안내를 받고, 합의서 작성 전 담당자와 상의하세요.' }
  ];
  var DISCLAIMER = '※ 과실비율·보상 금액은 단정하지 않습니다. 정확한 판단은 보험사 심사와 전문가 확인이 필요합니다.';

  /* ───────────── 저장소 ───────────── */
  var LSKEY = 'park.v1';
  function load() {
    try { return JSON.parse(localStorage.getItem(LSKEY)) || {}; } catch (e) { return {}; }
  }
  var DB = load();
  DB.cars = DB.cars || {};      // code → car
  DB.owner = DB.owner || {};    // code → token
  DB.req = DB.req || [];        // [{id,code,type,msg,at,status,reply,replyAt,by}]
  DB.chat = DB.chat || [];      // [{role,text,at}]
  DB.mine = DB.mine || [];      // 내가 보낸 요청 코드 목록 (알림 탭)
  DB.push = DB.push || false;
  function save() { try { localStorage.setItem(LSKEY, JSON.stringify(DB)); } catch (e) {} }

  /* ───────────── 상태 ───────────── */
  var S = {
    view: 'home',      // home | visitor | driver
    code: null,        // 차량 코드
    tab: 'home',
    api: null,         // 확인된 서버 주소
    apiTried: false,
    car: null,
    busy: false
  };

  /* ───────────── 유틸 ───────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rnd(n) {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    var buf = new Uint8Array(n);
    (crypto.getRandomValues ? crypto.getRandomValues(buf) : buf.forEach(function (_, i) { buf[i] = Math.random() * 256; }));
    for (var i = 0; i < n; i++) s += a[buf[i] % a.length];
    return s;
  }
  function tok() {
    var b = new Uint8Array(24); (crypto.getRandomValues ? crypto.getRandomValues(b) : null);
    return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('') || String(Date.now());
  }
  function plateFmt(v) {
    v = String(v || '').replace(/\s+/g, '');
    var m = v.match(/^(\d{2,3})([가-힣])(\d{4})$/);
    return m ? m[1] + m[2] + ' ' + m[3] : v;
  }
  function phoneFmt(v) {
    v = String(v || '').replace(/[^0-9]/g, '');
    if (v.length === 11) return v.slice(0, 3) + '-' + v.slice(3, 7) + '-' + v.slice(7);
    if (v.length === 10) return v.slice(0, 3) + '-' + v.slice(3, 6) + '-' + v.slice(6);
    return v;
  }
  function ago(t) {
    var d = Date.now() - t;
    if (d < 60000) return '방금';
    if (d < 3600000) return Math.floor(d / 60000) + '분 전';
    if (d < 86400000) return Math.floor(d / 3600000) + '시간 전';
    return Math.floor(d / 86400000) + '일 전';
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }
  function insurerTel(name) {
    for (var i = 0; i < INSURERS.length; i++) if (INSURERS[i][0] === name) return INSURERS[i][1];
    return '';
  }
  function qrSvg(text, size) {
    try {
      var qr = qrcode(0, 'M'); qr.addData(text); qr.make();
      return qr.createSvgTag({ cellSize: 3, margin: 1, scalable: true });
    } catch (e) { return '<div style="font-size:9px;padding:6px">QR</div>'; }
  }
  function visitorUrl(code) { return SHORT + '/q/' + code; }
  function driverUrl(code) { return SHORT + '/d/' + code; }

  /* ───────────── API ───────────── */
  function setBase(u) { if (u && /^https?:\/\//.test(u)) { S.api = u.replace(/\/+$/, ''); localStorage.setItem('park.api', S.api); } }
  function bases() {
    var q = new URLSearchParams(location.search).get('api');
    var out = [];
    if (q) out.push(q);
    var last = localStorage.getItem('park.api'); if (last) out.push(last);
    out.push(DEFAULT_API);
    out.push(location.origin + location.pathname.replace(/\/[^/]*$/, ''));
    return out.filter(function (v, i, a) { return v && a.indexOf(v) === i; });
  }
  function discover(force) {
    if (S.api && !force) return Promise.resolve(S.api);
    if (S.apiTried && !force) return Promise.resolve(null);
    S.apiTried = true;
    var list = bases();
    return list.reduce(function (p, base) {
      return p.then(function (found) {
        if (found) return found;
        return fetch(base + '/park/api/health', { cache: 'no-store', mode: 'cors' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { if (j && j.ok) { setBase(base); return base; } return null; })
          .catch(function () { return null; });
      });
    }, Promise.resolve(null));
  }
  var ENDPOINT = { quote: '/park/api/quote', inquiry: '/park/api/inquiry', gift: '/park/api/gift', register: '/park/api/register' };
  function queueLead(lead, kind) {
    lead.kind = lead.kind || kind;
    lead.sent = false;
    DB.leads = DB.leads || [];
    DB.leads.push(lead);
    save();
    apiCall('POST', ENDPOINT[kind] || '/park/api/lead', lead).then(function (r) {
      if (r.ok) { lead.sent = true; save(); }
    });
  }
  function flushLeads() {
    if (!S.api || !DB.leads) return;
    DB.leads.filter(function (l) { return !l.sent && ENDPOINT[l.kind]; }).slice(0, 20).forEach(function (l) {
      apiCall('POST', ENDPOINT[l.kind], l).then(function (r) { if (r.ok) { l.sent = true; save(); } });
    });
  }

  function apiCall(method, path, body, timeout) {
    return discover().then(function (base) {
      if (!base) return { ok: false, offline: true };
      var ctl = new AbortController();
      var tm = setTimeout(function () { ctl.abort(); }, timeout || 8000);
      var opt = { method: method, cache: 'no-store', signal: ctl.signal, headers: {} };
      if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
      return fetch(base + path, opt).then(function (r) {
        clearTimeout(tm);
        return r.json().catch(function () { return {}; }).then(function (j) {
          return { ok: r.ok && j && j.ok !== false, data: j, status: r.status };
        });
      }).catch(function () { clearTimeout(tm); return { ok: false, offline: true }; });
    });
  }

  /* ───────────── 라우팅 ───────────── */
  function parseRoute() {
    var p = location.pathname.replace(/\/+$/, '');
    var m = p.match(/\/(?:park\/)?(q|d)\/([A-Za-z0-9]{4,16})$/);
    var q = new URLSearchParams(location.search);
    var h = (location.hash || '').replace(/^#\/?/, '');
    var hm = h.match(/^(q|d)\/([A-Za-z0-9]{4,16})$/);
    if (q.get('api')) setBase(q.get('api'));
    if (q.get('q')) { S.view = 'visitor'; S.code = q.get('q').toUpperCase(); }
    else if (q.get('d')) { S.view = 'driver'; S.code = q.get('d').toUpperCase(); }
    else if (m) { S.view = m[1] === 'q' ? 'visitor' : 'driver'; S.code = m[2].toUpperCase(); }
    else if (hm) { S.view = hm[1] === 'q' ? 'visitor' : 'driver'; S.code = hm[2].toUpperCase(); }
    else { S.view = 'home'; S.code = null; }
    S.tab = S.view === 'home' ? 'home' : 'home';
  }

  /* ───────────── 차량 조회 ───────────── */
  function getCar(code) {
    var c = DB.cars[code];
    if (c) return Promise.resolve(c);
    return apiCall('GET', '/park/api/car?code=' + encodeURIComponent(code)).then(function (r) {
      if (r.ok && r.data && r.data.car) {
        DB.cars[code] = r.data.car; save(); return r.data.car;
      }
      return null;
    });
  }

  /* ───────────── 화면 ───────────── */
  var ICON = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3.5 10.5 12 3.5l8.5 7v9a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1z" stroke-linejoin="round"/></svg>',
    car: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 15.5V12l1.8-4.2A2 2 0 0 1 7.6 6.5h8.8a2 2 0 0 1 1.8 1.3L20 12v3.5" stroke-linejoin="round"/><path d="M3 12h18" stroke-linecap="round"/><circle cx="7.3" cy="16.6" r="1.7"/><circle cx="16.7" cy="16.6" r="1.7"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z" stroke-linejoin="round"/><path d="M10 20a2 2 0 0 0 4 0" stroke-linecap="round"/></svg>',
    talk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 5.5h16v10H9l-5 3.5z" stroke-linejoin="round"/><path d="M8 9.5h8M8 12.5h5" stroke-linecap="round"/></svg>',
    my: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.9-3.4 3.7-5.2 7.2-5.2s6.3 1.8 7.2 5.2" stroke-linecap="round"/></svg>',
    shield: '<svg viewBox="0 0 40 44" class="logo" aria-hidden="true"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4d8dff"/><stop offset="1" stop-color="#0b3fb0"/></linearGradient></defs><path d="M20 1.5 37 7v14.5c0 9.6-7 17.4-17 21-10-3.6-17-11.4-17-21V7z" fill="url(#sg)"/><path d="M20 10.5 30 14v7.5c0 5.6-4 10.4-10 12.6-6-2.2-10-7-10-12.6V14z" fill="#fff" opacity=".18"/><path d="M15 22.5l3.4 3.4 6.6-7" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    carFront: '<svg viewBox="0 0 260 150" class="carpic" aria-hidden="true"><defs><linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#eef1f7"/><stop offset="1" stop-color="#d9dfea"/></linearGradient><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4457"/><stop offset="1" stop-color="#1b2231"/></linearGradient></defs><ellipse cx="130" cy="140" rx="96" ry="8" fill="#dfe4f0"/><path d="M40 96c2-10 8-18 16-22l16-9c10-6 22-9 34-9h48c12 0 24 3 34 9l16 9c8 4 14 12 16 22l3 14c1 5-2 9-7 9H44c-5 0-8-4-7-9z" fill="url(#cb)" stroke="#c9d0de" stroke-width="1.5"/><path d="M78 61c7-14 19-22 34-22h36c15 0 27 8 34 22z" fill="url(#cg)"/><path d="M86 62c6-11 15-17 26-17h36c11 0 20 6 26 17z" fill="#5c6a82" opacity=".55"/><path d="M52 84h156" stroke="#cfd6e3" stroke-width="1"/><rect x="44" y="88" width="52" height="12" rx="6" fill="#e8edf6" stroke="#cbd3e1"/><rect x="164" y="88" width="52" height="12" rx="6" fill="#e8edf6" stroke="#cbd3e1"/><path d="M58 78c8-3 22-5 34-5" stroke="#b9c2d3" stroke-width="2" stroke-linecap="round"/><path d="M168 73c12 0 26 2 34 5" stroke="#b9c2d3" stroke-width="2" stroke-linecap="round"/><path d="M20 104c-4 0-6 3-5 6l2 6c1 3 4 5 7 4l10-3-3-13z" fill="#ffffff" stroke="#c9d0de" stroke-width="1.5"/><path d="M240 104c4 0 6 3 5 6l-2 6c-1 3-4 5-7 4l-10-3 3-13z" fill="#ffffff" stroke="#c9d0de" stroke-width="1.5"/><path d="M118 96h24l-3 8h-18z" fill="#8f9bb0"/><circle cx="130" cy="118" r="0" fill="none"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h7v7H3zm2 2v3h3V5zM14 3h7v7h-7zm2 2v3h3V5zM3 14h7v7H3zm2 2v3h3v-3zM14 14h2v2h-2zm3 0h2v2h-2zm2 0h2v2h-2zm-5 3h2v2h-2zm3 1h2v2h-2zm2 1h2v2h-2zm-4 1h2v2h-2z"/></svg>',
    tel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3.5h3.5l1.8 4.4-2.3 1.6a12.5 12.5 0 0 0 5.5 5.5l1.6-2.3 4.4 1.8V18a2.5 2.5 0 0 1-2.7 2.5C9.5 19.8 4.2 14.5 3.5 6.2A2.5 2.5 0 0 1 5 3.5z" stroke-linejoin="round"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3.5" y="9" width="17" height="11.5" rx="2"/><path d="M3.5 13h17M12 9v11.5" stroke-linecap="round"/><path d="M12 9c-4.5 0-6-2-5-4s4-1 5 4c1-5 4-6 5-4s-.5 4-5 4z" stroke-linejoin="round"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 2.8h8l4 4v14.4H6z" stroke-linejoin="round"/><path d="M14 2.8v4h4M9 12h6M9 15.5h6" stroke-linecap="round"/></svg>',
    cars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2.5 13.5V11l1.4-3.4A2 2 0 0 1 5.8 6.4h4.4a2 2 0 0 1 1.9 1.2L13.5 11v2.5" stroke-linejoin="round"/><path d="M2 11h11.5" stroke-linecap="round"/><circle cx="5" cy="14.6" r="1.4"/><circle cx="11" cy="14.6" r="1.4"/><path d="M14.5 13.5V11l1.2-2.9a2 2 0 0 1 1.9-1.2h2.1a2 2 0 0 1 1.9 1.2L22 11v2.5" stroke-linejoin="round"/><circle cx="16" cy="14.6" r="1.4"/><circle cx="20.5" cy="14.6" r="1.4"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.6"/><path d="M12 10.8v5.2" stroke-linecap="round"/><circle cx="12" cy="8" r="1.05" fill="currentColor" stroke="none"/></svg>',
    bellSmall: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z" stroke-linejoin="round"/></svg>'
  };
  function ic(name) { return ICON[name] || ICON.info; }

  var TABS = [
    { k: 'home', t: '홈', i: 'home' }, { k: 'car', t: '내 차량', i: 'car' },
    { k: 'notif', t: '알림', i: 'bell' }, { k: 'talk', t: '소통', i: 'talk' },
    { k: 'my', t: '마이', i: 'my' }
  ];

  function topbar(title, sub) {
    return '<header class="topbar"><div>' + ICON.shield + '</div><div class="tt"><h1>' + esc(title) +
      '</h1><p>' + esc(sub) + '</p></div><button class="menu" data-act="menu" aria-label="메뉴">' +
      '<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></header>';
  }

  function tabbar() {
    var n = unread();
    return '<nav class="tabbar">' + TABS.map(function (t) {
      return '<div class="tabwrap"><button data-act="tab" data-tab="' + t.k + '" class="' + (S.tab === t.k ? 'on' : '') + '">' +
        ICON[t.i] + '<span>' + t.t + '</span>' +
        (t.k === 'notif' && n ? '<i class="dot"></i>' : '') + '</button></div>';
    }).join('') + '</nav>';
  }

  function ownCar() {
    var codes = Object.keys(DB.owner);
    for (var i = 0; i < codes.length; i++) if (DB.cars[codes[i]]) return DB.cars[codes[i]];
    return null;
  }
  function isOwner(code) { return !!DB.owner[code]; }
  function reqOf(code, by) {
    return DB.req.filter(function (r) { return r.code === code && (!by || r.by === by); })
      .sort(function (a, b) { return b.at - a.at; });
  }
  function unread() {
    if (!S.code) return 0;
    if (isOwner(S.code)) return reqOf(S.code, 'visitor').filter(function (r) { return r.status === 'sent'; }).length;
    return reqOf(S.code, 'visitor').filter(function (r) { return r.reply && !r.seenReply; }).length;
  }

  /* ── 방문자 홈 ── */
  function viewVisitor() {
    var c = S.car;
    if (!c) return unknownCar();
    var parked = c.status !== 'away';
    var myReq = reqOf(c.code, 'visitor')[0];
    return topbar('안심주차', '번호 노출 없이 안전하게 연락받으세요') +
      '<main>' +
      '<section class="card hero">' +
      '<div class="halo"></div>' + ICON.carFront +
      '<div class="plate"><span class="kr"><i>KOR</i>대한민국</span><span class="num">' + esc(plateFmt(c.plate)) + '</span></div>' +
      '<div><span class="chip ' + (parked ? '' : 'gray') + '">' + (parked ? '잠시 주차 중 · 연락 가능' : '출차 완료 · 연락 가능') + '</span></div>' +
      '<div class="qtitle">빠른 메시지 보내기</div>' +
      '<div class="quick">' + QUICK.map(function (q) {
        return '<button data-act="quick" data-type="' + q.k + '"><span style="color:#1f6bff">' + ic(q.ic) + '</span>' + q.t + '</button>';
      }).join('') + '</div>' +
      '<div class="btn-row"><button class="btn primary" data-act="quick" data-type="move" style="margin-top:4px">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z" stroke-linejoin="round"/><path d="M10 20a2 2 0 0 0 4 0" stroke-linecap="round"/></svg>' +
      '차주에게 이동 요청 보내기</button></div>' +
      '<button class="btn ghost" data-act="open-register" style="margin-top:10px">' + ICON.qr + ' 나도 무료 안심주차 QR 만들기</button>' +
      (myReq ? '<p class="tiny" style="margin-top:10px">보낸 요청 · ' + ago(myReq.at) +
        (myReq.reply ? ' · <b style="color:#0b6b3f">차주 답장: ' + esc(myReq.reply) + '</b>' : ' · 차주 확인 대기') + '</p>' : '') +
      '</section>' +
      slidesBlock() +
      quoteCard() +
      giftCard() +
      '</main>' + tabbar();
  }

  function slidesBlock() {
    return '<section class="sec-title"><h3>이런 것도 돼요</h3><span>옆으로 넘겨 보세요</span></section>' +
      '<div class="slides" id="slides">' +
      '<div class="slide a" data-act="open-quote"><div class="txt"><b>자동차 + 운전자보험<br>다이렉트 비교견적</b><span>만기 전 무료 비교 · 이름·연락처만 남기면 연락드려요</span><span class="go">무료 비교 신청 →</span></div><div class="ic">🚗</div></div>' +
      '<div class="slide b" data-act="open-claim"><div class="txt"><b>24시 긴급출동<br>& 간편 보험금 청구</b><span>내 보험사 콜센터 + 청구서 자동작성</span><span class="go">청구 바로가기 →</span></div><div class="ic">🛠️</div></div>' +
      '<div class="slide c" data-act="open-gift"><div class="txt"><b>지인에게<br>무료 안심주차 QR 선물</b><span>번호 노출 없이 연락받는 QR을 선물하세요</span><span class="go">선물하기 →</span></div><div class="ic">🎁</div></div>' +
      '</div><div class="dots" id="dots"><i class="on"></i><i></i><i></i></div>';
  }

  function quoteCard() {
    return '<section class="card tight" style="margin-top:14px">' +
      '<div style="display:flex;gap:12px;align-items:center">' +
      '<div style="width:44px;height:44px;border-radius:13px;background:#eaf1ff;display:grid;place-items:center;color:#1f6bff">' + ICON.doc + '</div>' +
      '<div style="flex:1"><b style="font-size:14px">자동차 · 운전자보험 무료 비교견적</b>' +
      '<p class="cap" style="margin-top:3px">이름·전화번호·차량명만 남기면 담당 설계사가 연락드립니다.</p></div>' +
      '<button class="btn sm ghost" style="width:auto;padding:0 14px;flex:0 0 auto" data-act="open-quote">신청</button>' +
      '</div></section>';
  }
  function giftCard() {
    return '<section class="card tight"><div style="display:flex;gap:12px;align-items:center">' +
      '<div style="width:44px;height:44px;border-radius:13px;background:#e7f6ee;display:grid;place-items:center;color:#0f9d58">' + ICON.gift + '</div>' +
      '<div style="flex:1"><b style="font-size:14px">지인에게 안심주차 QR 선물하기</b>' +
      '<p class="cap" style="margin-top:3px">받는 분 번호만 넣으면 초대 링크를 만들어 드려요.</p></div>' +
      '<button class="btn sm ghost" style="width:auto;padding:0 14px;flex:0 0 auto" data-act="open-gift">선물</button></div></section>';
  }

  /* ── 차주 홈 ── */
  function viewDriver() {
    var c = S.car;
    if (!c) return unknownCar();
    if (!isOwner(c.code)) return driverLogin(c);
    var parked = c.status !== 'away';
    var inbox = reqOf(c.code, 'visitor').filter(function (r) { return !r.hidden; });
    var tel = insurerTel(c.insurer);
    return topbar('안심주차 · 차주', plateFmt(c.plate) + ' · ' + (c.insurer || '보험사 미등록')) +
      '<main>' +
      '<section class="card ins">' +
      '<div style="display:flex;align-items:center;gap:8px"><span class="pulse"></span><span class="insname">' +
      esc(c.insurer || '보험사 미등록') + ' · 24시간 긴급출동</span></div>' +
      '<h2 style="margin:6px 0 2px">사고·고장 시 원터치</h2>' +
      '<p class="cap">가입 보험사 콜센터로 바로 연결됩니다. 견인·배터리·타이어는 가입 특약에 따라 다릅니다.</p>' +
      (tel ? '<a class="tel" href="tel:' + tel + '">' + ICON.tel + esc(tel) + '</a>'
        : '<button class="btn ghost" style="margin-top:12px" data-act="open-insurer">보험사 등록하고 번호 받기</button>') +
      '</section>' +
      '<div id="loginBox">' + loginBoxHtml(c.code) + '</div>' +
      '<section class="card">' +
      '<div class="qrbox"><div class="qr">' + qrSvg(visitorUrl(c.code), 110) + '</div>' +
      '<div class="meta"><b>내 안심주차 QR</b><p>' + esc(visitorUrl(c.code)) + '</p>' +
      '<div class="chip ' + (parked ? '' : 'gray') + '" style="margin-top:7px">' + (parked ? '주차 중' : '출차 완료') + '</div>' +
      '<div class="copyline"><button data-act="copy" data-text="' + esc(driverUrl(c.code)) + '">차주용 링크 복사</button>' +
      '<button data-act="status" data-status="' + (parked ? 'away' : 'parked') + '">' + (parked ? '출차로 바꾸기' : '주차로 바꾸기') + '</button></div>' +
      '</div></div></section>' +
      '<section class="card tight">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
      '<b style="font-size:14px">받은 이동 요청</b><span class="tiny">' + inbox.length + '건</span></div>' +
      (inbox.length ? inbox.map(reqCard).join('') : '<div class="empty" style="padding:16px 0">아직 받은 요청이 없어요.<br>방문자가 QR을 스캔하면 여기에 표시됩니다.</div>') +
      '</section>' +
      '<section class="card tight" style="border:1px solid #dbe7ff;background:linear-gradient(120deg,#f6f9ff,#fff)">' +
      '<div style="display:flex;gap:12px;align-items:center">' +
      '<div style="width:44px;height:44px;border-radius:13px;background:#eaf1ff;display:grid;place-items:center;color:#1f6bff">' + ICON.doc + '</div>' +
      '<div style="flex:1"><b style="font-size:14px">자동차 + 운전자보험 비교견적</b><p class="cap" style="margin-top:3px">만기 전 무료 비교 · 상담 신청</p></div>' +
      '<button class="btn sm primary" style="width:auto;padding:0 14px;flex:0 0 auto" data-act="open-quote">신청</button></div></section>' +
      '</main>' + tabbar();
  }

  function reqCard(r) {
    var q = QUICK.filter(function (x) { return x.k === r.type; })[0] || { t: '이동 요청' };
    return '<div class="req ' + (r.status === 'sent' ? 'new' : '') + '">' +
      '<div class="top"><b>' + esc(q.t) + '</b><time>' + ago(r.at) + '</time></div>' +
      '<p class="why">' + esc(r.msg) + '</p>' +
      (r.reply ? '<div style="margin-top:8px"><span class="reply-done">답장 · ' + esc(r.reply) + '</span></div>'
        : '<div class="replies">' + REPLIES.map(function (m) {
          return '<button data-act="reply" data-id="' + r.id + '" data-msg="' + esc(m) + '">' + m + '</button>';
        }).join('') + '</div>') +
      '</div>';
  }

  /* ── 랜딩 ── */
  function viewHome() {
    var mine = ownCar();
    return topbar('안심주차', '번호 노출 없이 안전하게 연락받으세요') +
      '<main>' +
      '<section class="card" style="background:linear-gradient(140deg,#1f6bff,#0b3fb0);color:#fff;border:0">' +
      '<div style="display:flex;gap:14px;align-items:center">' +
      '<div style="width:74px;height:74px;border-radius:18px;background:rgba(255,255,255,.16);display:grid;place-items:center;flex:0 0 auto">' +
      '<div style="width:38px;color:#fff">' + ICON.shield.replace('class="logo"', 'class="logo" style="width:38px;color:#fff"') + '</div></div>' +
      '<div><b style="font-size:18px;letter-spacing:-.03em">내 차 QR 하나로<br>이동 요청·긴급출동·비교견적</b>' +
      '<p style="margin:6px 0 0;font-size:12px;opacity:.82;line-height:1.5">유리 안쪽에 붙이는 55×55mm 스티커.<br>전화번호는 노출되지 않습니다.</p></div></div>' +
      '<button class="btn" style="margin-top:16px;background:#fff;color:#0b3fb0" data-act="open-register">무료로 내 안심주차 QR 만들기</button>' +
      (mine ? '<button class="btn" style="margin-top:8px;background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.4)" data-act="open-mine" data-code="' + mine.code + '">내 QR 열기 (' + esc(plateFmt(mine.plate)) + ')</button>' : '') +
      '</section>' +
      '<section class="card tight"><div class="quick" style="grid-template-columns:repeat(3,1fr)">' +
      '<button data-act="demo"><span style="color:#1f6bff">' + ic('car') + '</span>방문자 화면<br>체험</button>' +
      '<button data-act="open-quote"><span style="color:#1f6bff">' + ic('cars') + '</span>비교견적<br>신청</button>' +
      '<button data-act="open-gift"><span style="color:#1f6bff">' + ic('info') + '</span>QR<br>선물하기</button>' +
      '</div></section>' +
      '<section class="sec-title"><h3>안심주차가 하는 일</h3></section>' +
      '<section class="card"><ol class="steps">' +
      '<li><b>번호 노출 없이 연락</b> — 방문자는 QR을 찍고 정형 메시지만 보냅니다.</li>' +
      '<li><b>차주는 원터치 답장</b> — “바로 이동하겠습니다” 같은 정형 답장으로 끝납니다.</li>' +
      '<li><b>사고·고장 때 바로</b> — 내 보험사 24시간 긴급출동과 청구서 자동작성으로 연결.</li>' +
      '<li><b>만기 전 비교견적</b> — 자동차+운전자보험을 한 번에 무료 비교.</li>' +
      '</ol></section>' +
      '<div class="center tiny" style="padding:6px 0 4px">안심주차 v' + VERSION + ' · <button class="linky" data-act="guide-notify">알림 안 오는 문제 해결</button></div>' +
      '</main>' + tabbar();
  }

  /* ── 내 차량 탭 ── */
  function viewCar() {
    var c = S.code ? S.car : ownCar();
    if (c && !isOwner(c.code)) {
      return topbar('내 차량', '차주 전용 화면은 기기 인증 후 열립니다') + '<main>' +
        '<section class="card center"><div style="font-size:34px">🔒</div><h2 style="margin-top:8px">차주 전용입니다</h2>' +
        '<p class="cap">이 QR의 차주 폰에서만 열 수 있습니다. 새 기기라면 인증을 요청하세요.</p>' +
        '<button class="btn primary" style="margin-top:14px" data-act="login-request">이 기기로 차주 인증 요청</button></section>' +
        '<section class="card tight"><b style="font-size:14px">아직 내 차가 없나요?</b>' +
        '<p class="cap" style="margin:4px 0 10px">차량번호·연락처·보험사만 넣으면 무료 QR을 만들어 드립니다.</p>' +
        '<button class="btn ghost" data-act="open-register">무료 안심주차 QR 만들기</button></section></main>' + tabbar();
    }
    if (!c) {
      return topbar('내 차량', '등록된 차량이 없습니다') + '<main>' +
        '<section class="card center"><div style="font-size:34px">🚗</div><h2 style="margin-top:8px">내 차 QR을 만들어 보세요</h2>' +
        '<p class="cap">55×55mm 양면 스티커로 발주할 수 있는 QR을 무료로 만들어 드립니다.</p>' +
        '<button class="btn primary" style="margin-top:14px" data-act="open-register">무료 안심주차 QR 만들기</button></section>' +
        '<section class="card tight"><b style="font-size:14px">이미 QR이 있나요?</b><p class="cap" style="margin:4px 0 10px">차주 폰에서 받은 차주용 링크(/d/)를 열면 이 기기에 세션이 저장됩니다.</p>' +
        '<button class="btn ghost" data-act="open-driver-input">차주용 링크 열기</button></section></main>' + tabbar();
    }
    var tel = insurerTel(c.insurer);
    return topbar('내 차량', plateFmt(c.plate)) + '<main>' +
      '<section class="card"><div class="qrbox"><div class="qr">' + qrSvg(visitorUrl(c.code), 110) + '</div>' +
      '<div class="meta"><b>' + esc(plateFmt(c.plate)) + '</b><p>' + esc(c.insurer || '보험사 미등록') + '</p>' +
      '<p style="margin-top:4px">방문자용 · ' + esc(visitorUrl(c.code)) + '</p>' +
      '<div class="copyline"><button data-act="copy" data-text="' + esc(visitorUrl(c.code)) + '">방문자 링크</button>' +
      '<button data-act="copy" data-text="' + esc(driverUrl(c.code)) + '">차주 링크</button></div></div></div>' +
      '<hr class="sep"><div class="kv"><span>연락처</span><b>' + esc(phoneFmt(c.phone)) + '</b></div>' +
      '<div class="kv"><span>가입 보험사</span><b>' + esc(c.insurer || '미등록') + (tel ? ' · ' + tel : '') + '</b></div>' +
      '<div class="kv"><span>주차 상태</span><b>' + (c.status === 'away' ? '출차 완료' : '주차 중') + '</b></div>' +
      '<button class="btn ghost sm" style="margin-top:10px" data-act="open-insurer">보험사·연락처 변경</button></section>' +
      '<section class="card tight"><div style="display:flex;justify-content:space-between;align-items:center">' +
      '<b style="font-size:14px">소모품 관리</b><span class="tiny">교체 시기를 기록해 두세요</span></div>' +
      '<div id="wear"></div></section>' +
      '<section class="card tight"><b style="font-size:14px">스티커 발주</b>' +
      '<p class="cap" style="margin:4px 0 10px">55×55mm 완전 불투명 양면(유리 안쪽 부착용). 인쇄소에 전달할 시안 파일을 받으세요.</p>' +
      '<button class="btn ghost" data-act="sticker-info">발주 사양·시안 보기</button></section>' +
      '</main>' + tabbar();
  }

  function wearBlock(c) {
    var items = [
      ['엔진오일', 365], ['타이어', 1095], ['브레이크 패드', 730], ['와이퍼', 365]
    ];
    var rec = c.wear || {};
    return items.map(function (it) {
      var d = rec[it[0]];
      var left = d ? Math.ceil((d + it[1] * 86400000 - Date.now()) / 86400000) : null;
      return '<div class="kv"><span>' + it[0] + ' <span class="tiny">(' + (it[1] / 30 | 0) + '개월)</span></span>' +
        '<b>' + (d ? (left > 0 ? left + '일 남음' : '교체 시기') : '<button class="linky" data-act="wear" data-item="' + it[0] + '" data-days="' + it[1] + '">오늘로 기록</button>') + '</b></div>';
    }).join('');
  }

  /* ── 알림 탭 ── */
  function viewNotif() {
    var c = S.code ? S.car : ownCar();
    var list = [];
    if (c) {
      if (isOwner(c.code)) list = reqOf(c.code, 'visitor');
      else list = reqOf(c.code, 'visitor');
    }
    return topbar('알림', '이동 요청과 답장') + '<main>' +
      '<section class="card tight">' +
      (list.length ? list.map(function (r) {
        var q = QUICK.filter(function (x) { return x.k === r.type; })[0] || { t: '요청' };
        return '<div class="item"><div class="ico">' + ic('bell') + '</div><div class="bd"><b>' + esc(q.t) + '</b>' +
          '<p>' + esc(r.msg) + (r.reply ? '<br><b style="color:#0b6b3f">차주 답장 · ' + esc(r.reply) + '</b>' : '') + '</p></div>' +
          '<time>' + ago(r.at) + '</time></div>';
      }).join('') : '<div class="empty">알림이 없습니다.<br>' + (c ? '방문자가 QR을 찍으면 여기에 표시됩니다.' : '내 QR을 먼저 만들어 보세요.') + '</div>') +
      '</section>' +
      '<section class="card tight"><b style="font-size:14px">폰 알림이 안 뜬다면</b>' +
      '<p class="cap" style="margin:4px 0 10px">홈 화면 추가(PWA)·알림 권한·배터리 예외 3가지를 확인하세요.</p>' +
      '<button class="btn ghost sm" data-act="guide-notify">알림 설정 안내</button></section>' +
      '</main>' + tabbar();
  }

  /* ── 소통 탭 ── */
  function viewTalk() {
    var msgs = DB.chat.slice(-40);
    return topbar('소통', 'AI 상담 · 담당자 1:1 문의') + '<main>' +
      '<section class="card tight">' +
      '<div class="chat" id="chat">' +
      (msgs.length ? msgs.map(function (m) {
        return '<div class="bub ' + (m.role === 'me' ? 'me' : 'bot') + '">' + esc(m.text) +
          (m.role !== 'me' && m.src ? '<span class="src">' + esc(m.src) + '</span>' : '') + '</div>';
      }).join('') : '<div class="bub bot">안녕하세요, 안심주차 도우미입니다.\n사고 대처, 보험금 청구, 긴급출동, 비교견적을 안내해 드려요.\n\n' + esc(DISCLAIMER) + '</div>') +
      '</div>' +
      '<div class="chips">' + ['사고 났을 때 순서', '보험금 청구 서류', '긴급출동 번호', '자동차보험 비교', '알림이 안 와요', '안심번호(050)'].map(function (t) {
        return '<button data-act="chip" data-q="' + esc(t) + '">' + t + '</button>';
      }).join('') + '</div>' +
      '<div class="chatbar"><input id="chatIn" placeholder="궁금한 점을 물어보세요" maxlength="200" autocomplete="off">' +
      '<button data-act="send-chat" aria-label="보내기">↑</button></div>' +
      '</section>' +
      '<section class="card tight"><b style="font-size:14px">담당자에게 1:1 상담 남기기</b>' +
      '<p class="cap" style="margin:4px 0 10px">AI가 답하지 못한 견적·보장 문의는 남겨 주시면 순서대로 연락드립니다.</p>' +
      '<button class="btn primary sm" data-act="open-inquiry">1:1 상담 남기기</button></section>' +
      '</main>' + tabbar();
  }

  /* ── 마이 탭 ── */
  function viewMy() {
    var c = ownCar();
    return topbar('마이', '설정과 안내') + '<main>' +
      '<section class="card">' +
      '<div class="kv"><span>내 차량</span><b>' + (c ? esc(plateFmt(c.plate)) + ' · ' + esc(c.code) : '없음') + '</b></div>' +
      '<div class="kv"><span>기기 로그인</span><b>' + (c ? '유지 중 (재로그인 없음)' : '없음') + '</b></div>' +
      '<div class="kv"><span>데이터 연결</span><b>' + (S.api ? '서버 연결' : '기기 저장 모드') + '</b></div>' +
      '</section>' +
      '<section class="card tight"><b style="font-size:14px">알림 받는 방법</b>' +
      '<p class="cap" style="margin:4px 0 10px">웹 푸시 · 카카오 알림톡 · 050 안내번호 구조를 안내합니다.</p>' +
      '<button class="btn ghost sm" data-act="guide-notify">웹 푸시 설정</button>' +
      '<button class="btn ghost sm" style="margin-top:8px" data-act="guide-050">안심번호(050) 활용법</button></section>' +
      '<section class="card tight"><b style="font-size:14px">약관·개인정보</b>' +
      '<p class="cap" style="margin:4px 0 10px">수집 항목·목적·보유기간과 제3자 제공 범위를 확인하세요.</p>' +
      '<button class="btn ghost sm" data-act="guide-privacy">개인정보 처리 안내</button></section>' +
      (c ? '<section class="card tight"><button class="btn ghost sm" data-act="logout">이 기기에서 차주 로그아웃</button></section>' : '') +
      '<p class="center tiny">안심주차 v' + VERSION + ' · 뚜둔랩스</p>' +
      '</main>' + tabbar();
  }

  /* ── 공통 화면 ── */
  function unknownCar() {
    return topbar('안심주차', 'QR 정보를 확인할 수 없습니다') + '<main>' +
      '<section class="card center"><div style="font-size:34px">🔍</div>' +
      '<h2 style="margin-top:8px">QR 정보를 찾을 수 없습니다</h2>' +
      '<p class="cap">스티커가 훼손되었거나 아직 등록 전일 수 있어요. 차주에게 직접 연락해 주세요.</p>' +
      '<button class="btn primary" style="margin-top:14px" data-act="home">안심주차 홈으로</button></section></main>' + tabbar();
  }

  function driverLogin(c) {
    pollLogin(c.code);
    return topbar('안심주차 · 차주', plateFmt(c.plate)) + '<main>' +
      '<section class="card center"><div style="font-size:34px">🔐</div>' +
      '<h2 style="margin-top:8px">차주 전용 화면</h2>' +
      '<p class="cap">이 QR의 차주로 등록된 폰에서만 열립니다.<br>URL에는 로그인 정보가 담기지 않습니다.</p>' +
      '<button class="btn primary" style="margin-top:14px" data-act="login-request">이 기기로 인증 요청</button>' +
      '<button class="btn ghost sm" style="margin-top:8px" data-act="home">방문자 화면으로</button></section>' +
      (DB.pending && DB.pending[c.code] ? '<div class="notice">인증 요청을 보냈습니다. 차주 폰에서 승인하면 자동으로 열립니다.</div>' : '') +
      '</main>' + tabbar();
  }

  /* ── 시트 ── */
  function sheet(html) {
    var w = $('sheet'); $('sheetBody').innerHTML = '<div class="grab"></div>' + html;
    w.classList.add('on'); document.body.style.overflow = 'hidden';
  }
  function closeSheet() { $('sheet').classList.remove('on'); document.body.style.overflow = ''; }

  function sheetQuote(prefill) {
    prefill = prefill || {};
    sheet('<h2>자동차 + 운전자보험 비교견적</h2>' +
      '<p class="cap">이름·전화번호·차량명만 있으면 됩니다. 담당 설계사가 비교견적을 안내합니다.</p>' +
      '<div class="field"><label>이름</label><input id="qName" placeholder="홍길동" value="' + esc(prefill.name || '') + '"></div>' +
      '<div class="field"><label>전화번호</label><input id="qPhone" inputmode="tel" placeholder="010-0000-0000" value="' + esc(prefill.phone || '') + '"></div>' +
      '<div class="field"><label>차량명</label><input id="qCar" placeholder="예) 아반떼 CN7 2021" value="' + esc(prefill.car || '') + '"></div>' +
      '<div class="field"><label>희망 보험</label><div class="seg" id="qType">' +
      ['자동차', '운전자', '둘 다'].map(function (t, i) { return '<button data-act="seg" data-seg="' + t + '" class="' + (i === 2 ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div></div>' +
      consent('quote') +
      '<button class="btn primary" id="quoteGo" data-act="quote-submit">비교견적 신청하기</button>' +
      '<p class="tiny center" style="margin-top:9px">신청 즉시 담당자에게 전달됩니다. 영업일 기준 1~2일 내 연락드려요.</p>');
  }

  function consent(kind) {
    var txt = kind === 'quote'
      ? '· 수집·이용 항목: 성명, 휴대폰번호, 차량명, 희망 보험종목\n· 이용 목적: 자동차·운전자보험 비교견적 및 상담\n· 보유·이용 기간: 상담 종료 후 1년\n· 동의 거부 권리: 동의를 거부할 수 있으며, 이 경우 비교견적 상담이 제한됩니다.\n\n· 제3자 제공: 보험회사 및 제휴 보험대리점(상담·견적 목적), 제공 항목은 위 수집 항목과 동일하며 상담 종료 후 1년 보관'
      : '· 수집·이용 항목: 차량번호, 휴대폰번호, 가입 보험사\n· 이용 목적: 안심주차 QR 발급·운영, 이동 요청 알림, 보험 상담 연계\n· 보유·이용 기간: QR 서비스 해지 시까지\n· 동의 거부 권리: 동의를 거부할 수 있으며, 이 경우 QR 발급이 제한됩니다.\n\n· 제3자 제공: QR 서비스 운영 대행사 및 제휴 보험대리점(보험 상담 목적)\n· 제공 항목: 차량번호, 휴대폰번호, 가입 보험사';
    return '<div class="agree"><input type="checkbox" id="agree_' + kind + '">' +
      '<p><b>[필수] 개인정보 수집·이용 및 제3자 제공 동의</b>' +
      (kind === 'quote' ? '비교견적 상담을 위해 아래 정보를 수집·이용합니다.' : '안심주차 QR 발급·운영을 위해 아래 정보를 수집·이용합니다.') +
      '<a class="more" data-act="terms" data-kind="' + kind + '">자세히 보기</a></p></div>' +
      '<div class="terms" id="terms_' + kind + '">' + esc(txt) + '</div>';
  }

  function sheetRegister() {
    sheet('<h2>무료 안심주차 QR 만들기</h2>' +
      '<p class="cap">차량번호·연락처·보험사만 넣으면 방문자용/차주용 QR 두 개가 만들어집니다.</p>' +
      '<div class="field"><label>차량번호</label><input id="rPlate" placeholder="12가 3456"></div>' +
      '<div class="field"><label>연락처 (차주)</label><input id="rPhone" inputmode="tel" placeholder="010-0000-0000"></div>' +
      '<div class="field"><label>가입 보험사</label><select id="rIns">' +
      '<option value="">선택해 주세요</option>' + INSURERS.map(function (x) { return '<option>' + x[0] + '</option>'; }).join('') + '</select></div>' +
      consent('register') +
      '<button class="btn primary" data-act="register-submit">무료 QR 만들기</button>' +
      '<p class="tiny" style="margin-top:10px">QR은 유리 안쪽에 붙이는 55×55mm 완전 불투명 양면 스티커로 발주할 수 있습니다. 발주용 시안은 발급 후 안내해 드립니다.</p>');
  }

  function sheetGift() {
    sheet('<h2>지인에게 안심주차 QR 선물</h2>' +
      '<p class="cap">받는 분 번호만 넣으면 초대 링크를 만들어 드립니다. 문자 발송은 확인 후 진행됩니다.</p>' +
      '<div class="field"><label>받는 분</label><input id="gName" placeholder="이름"></div>' +
      '<div class="field"><label>받는 분 연락처</label><input id="gPhone" inputmode="tel" placeholder="010-0000-0000"></div>' +
      '<div class="field"><label>메시지 (선택)</label><input id="gMsg" placeholder="안심주차 QR 선물이에요" value="안심주차 QR 선물이에요"></div>' +
      '<button class="btn primary" data-act="gift-submit">선물 링크 만들기</button>');
  }

  function sheetInquiry() {
    sheet('<h2>담당자에게 1:1 상담</h2>' +
      '<p class="cap">AI가 답하지 못한 견적·보장 문의를 남겨 주세요. 순서대로 연락드립니다.</p>' +
      '<div class="field"><label>이름</label><input id="iName" placeholder="홍길동"></div>' +
      '<div class="field"><label>연락처</label><input id="iPhone" inputmode="tel" placeholder="010-0000-0000"></div>' +
      '<div class="field"><label>문의 내용</label><textarea id="iQ" placeholder="예) 운전자보험 보장 공백 확인하고 싶어요"></textarea></div>' +
      consent('quote') +
      '<button class="btn primary" data-act="inquiry-submit">상담 남기기</button>');
  }

  function sheetInsurer() {
    var c = S.car || ownCar() || {};
    sheet('<h2>보험사·연락처 변경</h2>' +
      '<p class="cap">가입 보험사를 등록하면 차주 화면 상단에 24시간 긴급출동 번호가 바로 뜹니다.</p>' +
      '<div class="field"><label>가입 보험사</label><select id="insSel">' + INSURERS.map(function (x) {
        return '<option' + (x[0] === c.insurer ? ' selected' : '') + '>' + x[0] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>차주 연락처</label><input id="insPhone" inputmode="tel" value="' + esc(phoneFmt(c.phone || '')) + '"></div>' +
      '<button class="btn primary" data-act="insurer-save">저장</button>');
  }

  function sheetSticker() {
    var c = S.car || ownCar() || { code: 'DEMO01', plate: '12가 3456' };
    sheet('<h2>스티커 발주 사양</h2>' +
      '<p class="cap">인쇄소에 그대로 전달하세요. 이 사양에서 벗어나면 유리 안쪽에서 스캔이 안 됩니다.</p>' +
      '<img src="img/sticker-preview.png" alt="55×55mm 양면 QR 스티커 시안" style="width:100%;border-radius:14px;margin-bottom:12px;border:1px solid #e8ebf3">' +
      '<div class="card tight" style="box-shadow:none;background:#f8fafd;margin:0 0 12px">' +
      '<div class="kv"><span>규격</span><b>55 × 55 mm (모서리 R3)</b></div>' +
      '<div class="kv"><span>구조</span><b>앞면 투명 리무버블 점착 + 중앙 완전 불투명 차광층 + 뒷면 인쇄</b></div>' +
      '<div class="kv"><span>앞면(방문자)</span><b>배면 거울 반전 인쇄 · QR 28mm 이상</b></div>' +
      '<div class="kv"><span>뒷면(차주)</span><b>정면 인쇄 · QR 28mm 이상</b></div>' +
      '<div class="kv"><span>QR 내용</span><b>' + esc(visitorUrl(c.code)) + ' / ' + esc(driverUrl(c.code)) + '</b></div></div>' +
      '<div class="notice">주의: 앞면은 유리에 붙는 면이므로 <b>거울 반전</b>으로 인쇄해야 밖에서 바르게 보입니다. 차광층이 없으면 앞뒤 QR이 겹쳐 인식되지 않습니다.</div>' +
      '<button class="btn ghost" data-act="copy" data-text="' + esc(visitorUrl(c.code)) + '">방문자 QR 링크 복사</button>' +
      '<a class="btn ghost" style="margin-top:8px" href="sticker/preview_sheet.png" target="_blank" rel="noopener">미리보기 크게 보기</a>' +
      '<a class="btn ghost" style="margin-top:8px" href="sticker/sticker_front_55x55_print.png" target="_blank" rel="noopener">앞면 인쇄본(반전) 내려받기</a>' +
      '<a class="btn ghost" style="margin-top:8px" href="sticker/sticker_back_55x55_print.png" target="_blank" rel="noopener">뒷면 인쇄본 내려받기</a>' +
      '<p class="tiny" style="margin-top:10px">벡터(SVG)·PDF 원본은 저장소 <b>docs/park-sticker/</b> 에 있습니다.</p>');
  }

  function sheetNotify() {
    sheet('<h2>폰 알림이 안 뜰 때</h2>' +
      '<p class="cap">웹앱은 브라우저·OS 설정에 따라 알림이 막히는 경우가 많습니다. 아래 순서로 해결하세요.</p>' +
      '<ol class="steps">' +
      '<li><b>홈 화면에 추가(PWA)</b> — iPhone은 공유 → 홈 화면에 추가(iOS 16.4 이상), Android는 Chrome 메뉴 → 앱 설치. 브라우저 탭 상태보다 알림 수신률이 훨씬 높습니다.</li>' +
      '<li><b>알림 권한 허용</b> — 아래 버튼으로 권한을 켜고, 차단되어 있으면 브라우저 설정에서 해제하세요.</li>' +
      '<li><b>배터리 최적화 예외</b> — Android 설정 → 배터리 → 절전 예외에 Chrome/설치한 앱 추가.</li>' +
      '<li><b>알림톡·문자 백업</b> — 중요한 이동 요청은 카카오 알림톡 또는 050 문자로도 받도록 발송 프로필을 등록합니다(사업자 발신번호 필요).</li>' +
      '</ol>' +
      '<button class="btn primary" data-act="push-on">이 기기에서 알림 켜기</button>' +
      '<p class="tiny center" style="margin-top:10px">알림 발송 서버(사무실 PC)가 켜져 있어야 백그라운드 알림이 도착합니다.</p>');
  }

  function sheet050() {
    sheet('<h2>안심번호(050) 이렇게 쓰세요</h2>' +
      '<p class="cap">안심번호는 실제 휴대폰 번호 대신 표시되는 대표번호입니다.</p>' +
      '<ol class="steps">' +
      '<li><b>스티커에 번호를 인쇄할 때</b> — QR이 아닌 전화번호를 병기한다면 실제 번호 대신 050 안심번호를 넣으세요. 통신사 안심번호 서비스나 050 대표번호 서비스에 가입하면 됩니다.</li>' +
      '<li><b>발신번호로 쓸 때</b> — 이동 요청 문자·알림톡의 발신번호를 050으로 두면 차주 개인번호가 노출되지 않습니다(사업자 발신번호 등록 필요).</li>' +
      '<li><b>QR 서비스에서는</b> — 애초에 번호를 노출하지 않으므로 안심번호가 없어도 안전합니다. 번호를 꼭 보여줘야 하는 주차 스티커에만 병기하세요.</li>' +
      '</ol>' +
      '<div class="notice">050 서비스는 통신사·대행사별 요금과 개통 조건이 다릅니다. 개통 전 견적을 확인하세요.</div>');
  }

  function sheetPrivacy() {
    sheet('<h2>개인정보 처리 안내</h2>' +
      '<div class="terms on">' +
      esc('수집 항목: 차량번호, 휴대폰번호, 이름(신청 시), 가입 보험사\n이용 목적: 안심주차 QR 발급·운영, 이동 요청 알림, 보험 비교견적 상담\n보유 기간: QR 서비스 해지 시까지 / 상담 종료 후 1년\n제3자 제공: QR 운영 대행, 제휴 보험대리점(상담 목적)\n위탁: 서버 운영(자체 서버)\n\n이용자는 언제든지 조회·정정·삭제·처리정지를 요청할 수 있고, 동의를 거부하면 QR 발급·상담이 제한됩니다.') +
      '</div><button class="btn ghost" data-act="close">닫기</button>');
  }

  /* ───────────── 액션 ───────────── */
  function render() {
    if (S.tab === 'home') {
      $('app').innerHTML = S.view === 'visitor' ? viewVisitor() : S.view === 'driver' ? viewDriver() : viewHome();
    }
    else if (S.tab === 'car') $('app').innerHTML = viewCar();
    else if (S.tab === 'notif') $('app').innerHTML = viewNotif();
    else if (S.tab === 'talk') $('app').innerHTML = viewTalk();
    else if (S.tab === 'my') $('app').innerHTML = viewMy();
    else $('app').innerHTML = viewHome();
    var ch = $('chat'); if (ch) ch.scrollTop = ch.scrollHeight;
    var slides = $('slides');
    if (slides && !slides._bound) {
      slides._bound = true;
      slides.addEventListener('scroll', function () {
        var i = Math.round(slides.scrollLeft / (slides.firstElementChild.offsetWidth + 10));
        var d = $('dots'); if (d) [].forEach.call(d.children, function (el, k) { el.className = k === i ? 'on' : ''; });
      }, { passive: true });
    }
    if (S.tab === 'car') {
      var cc = S.car || ownCar();
      var w = $('wear');
      if (w && cc && isOwner(cc.code)) { S.car = cc; w.innerHTML = wearBlock(cc); pullLogins(cc.code); }
    }
  }

  function boot() {
    if (!DB.cars.DEMO01) {   // 어디서든 열리는 체험용 차량
      DB.cars.DEMO01 = { code: 'DEMO01', plate: '12가 3456', phone: '01000000000',
        insurer: '삼성화재', status: 'parked', wear: {}, demo: true };
      save();
    }
    parseRoute();
    discover().then(function () { flushLeads(); });
    if (S.code) {
      getCar(S.code).then(function (c) {
        S.car = c; render();
        if (c && isOwner(c.code)) pullInbox();
        else if (c && S.view === 'driver') pollLogin(c.code);
      });
    }
    render();
    if (S.tab === 'talk') { /* chat */ }
  }

  function pollLogin(code) {
    var reqs = DB.loginReq || {};
    if (!reqs[code]) return;
    apiCall('GET', '/park/api/login-status?id=' + encodeURIComponent(reqs[code].id)).then(function (r) {
      if (r.ok && r.data && r.data.status === 'approved' && r.data.token) {
        DB.owner[code] = r.data.token;
        delete DB.loginReq[code]; save();
        toast('차주 인증이 승인되었습니다');
        render();
      } else if (r.ok && r.data && r.data.status === 'denied') {
        delete DB.loginReq[code]; save();
        toast('인증이 거절되었습니다'); render();
      }
    });
  }

  function pullLogins(code) {
    if (!code || !isOwner(code)) return;
    apiCall('GET', '/park/api/logins?code=' + encodeURIComponent(code) + '&token=' + encodeURIComponent(DB.owner[code] || ''))
      .then(function (r) {
        if (!r.ok || !r.data) return;
        DB.logins = DB.logins || {};
        DB.logins[code] = r.data.logins || [];
        save();
        var box = $('loginBox');
        if (box) box.innerHTML = loginBoxHtml(code);
      });
  }
  function loginBoxHtml(code) {
    var items = (DB.logins && DB.logins[code]) || [];
    if (!items.length) return '';
    return '<div class="notice" style="margin-bottom:12px"><b>새 기기 로그인 요청</b><br>' +
      items.map(function (x) {
        return '· ' + new Date(x.at).toLocaleString('ko-KR') + ' 요청 ' +
          '<button class="linky" data-act="approve-login" data-id="' + esc(x.id) + '" data-ok="1">승인</button> / ' +
          '<button class="linky" data-act="approve-login" data-id="' + esc(x.id) + '" data-ok="0">거절</button>';
      }).join('<br>') + '</div>';
  }

  function pullInbox() {
    if (!S.code || !isOwner(S.code)) return;
    apiCall('GET', '/park/api/inbox?code=' + encodeURIComponent(S.code) + '&token=' + encodeURIComponent(DB.owner[S.code] || ''))
      .then(function (r) {
        if (!r.ok || !r.data || !r.data.requests) return;
        var changed = false;
        r.data.requests.forEach(function (x) {
          var have = DB.req.filter(function (a) { return a.id === x.id; })[0];
          if (!have) { DB.req.push(x); changed = true; }
          else if (x.reply && !have.reply) { have.reply = x.reply; changed = true; }
        });
        if (changed) { save(); render(); }
      });
  }

  function sendRequest(type) {
    var c = S.car; if (!c) return;
    var q = QUICK.filter(function (x) { return x.k === type; })[0];
    var body = { code: c.code, type: type, msg: q.msg };
    var rec = {
      id: rnd(10).toLowerCase(), code: c.code, type: type, msg: q.msg,
      at: Date.now(), status: 'sent', by: 'visitor'
    };
    DB.req.push(rec); DB.mine.push({ code: c.code, at: rec.at }); save();
    apiCall('POST', '/park/api/request', body).then(function (r) {
      if (r.ok && r.data && r.data.id) { rec.id = r.data.id; save(); }
    });
    if (navigator.vibrate) navigator.vibrate(30);
    sheet('<h2 style="text-align:center;margin-top:6px">요청을 보냈습니다</h2>' +
      '<p class="cap center">' + esc(q.msg) + '<br><br>차주가 확인하면 답장이 도착합니다.</p>' +
      '<div class="okbox center">번호는 차주에게도 표시되지 않습니다.</div>' +
      '<button class="btn primary" data-act="close">확인</button>');
    render();
  }

  function reply(id, msg) {
    var r = DB.req.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    r.reply = msg; r.replyAt = Date.now(); save();
    apiCall('POST', '/park/api/reply', { id: id, token: DB.owner[r.code] || '', reply: msg });
    toast('답장을 보냈습니다');
    render();
  }

  function setStatus(st) {
    if (!S.car) return;
    S.car.status = st; DB.cars[S.car.code] = S.car; save();
    apiCall('POST', '/park/api/status', { code: S.car.code, token: DB.owner[S.car.code] || '', status: st });
    toast(st === 'away' ? '출차 완료로 바꿨습니다' : '주차 중으로 바꿨습니다');
    render();
  }

  function register() {
    var plate = plateFmt($('rPlate').value);
    var phone = $('rPhone').value.replace(/[^0-9]/g, '');
    var ins = $('rIns').value;
    var ok = $('agree_register').checked;
    if (!/^\d{2,3}[가-힣]\d{4}$/.test(plate.replace(/\s/g, ''))) return toast('차량번호를 확인해 주세요');
    if (phone.length < 10) return toast('연락처를 확인해 주세요');
    if (!ins) return toast('가입 보험사를 선택해 주세요');
    if (!ok) return toast('[필수] 동의에 체크해 주세요');
    var code = rnd(6), token = tok();
    var car = { code: code, plate: plate, phone: phone, insurer: ins, status: 'parked', createdAt: Date.now(), wear: {} };
    DB.cars[code] = car; DB.owner[code] = token; save();
    DB.leads = DB.leads || [];
    var regLead = { id: rnd(10).toLowerCase(), kind: 'register', code: code, token: token, plate: plate, phone: phone, insurer: ins, at: Date.now(), sent: false };
    DB.leads.push(regLead); save();
    apiCall('POST', '/park/api/register', regLead).then(function (r) { if (r.ok) { regLead.sent = true; save(); } });
    closeSheet(); S.view = 'driver'; S.code = code; S.car = car;
    history.replaceState(null, '', location.pathname + '?d=' + code);
    render();
    sheet('<h2 style="text-align:center">QR이 만들어졌습니다 🎉</h2>' +
      '<div class="center" style="margin:8px 0 4px"><div style="display:inline-block;padding:10px;border:1px solid #e8ebf3;border-radius:14px;width:150px">' + qrSvg(visitorUrl(code), 130) + '</div></div>' +
      '<p class="cap center">방문자용 ' + esc(visitorUrl(code)) + '<br>차주용 ' + esc(driverUrl(code)) + '</p>' +
      '<div class="okbox">이 기기는 차주 폰으로 기억됩니다. 다음부터는 QR을 찍지 않아도 <b>홈 화면 아이콘</b>으로 바로 열립니다.</div>' +
      '<button class="btn primary" data-act="copy" data-text="' + esc(visitorUrl(code)) + '">방문자 링크 복사</button>' +
      '<button class="btn ghost" style="margin-top:8px" data-act="sticker-info">스티커 발주 사양 보기</button>');
  }

  function saveQuote() {
    var name = $('qName').value.trim(), phone = $('qPhone').value.replace(/[^0-9]/g, '');
    var car = $('qCar').value.trim();
    var type = ($('qType').querySelector('.on') || {}).textContent || '둘 다';
    var ok = $('agree_quote').checked;
    if (!name) return toast('이름을 입력해 주세요');
    if (phone.length < 10) return toast('전화번호를 확인해 주세요');
    if (!car) return toast('차량명을 입력해 주세요');
    if (!ok) return toast('[필수] 동의에 체크해 주세요');
    var lead = { id: rnd(10).toLowerCase(), name: name, phone: phone, car: car, type: type, at: Date.now() };
    queueLead(lead, 'quote');
    closeSheet();
    sheet('<h2 style="text-align:center">신청이 접수되었습니다</h2>' +
      '<p class="cap center">' + esc(name) + ' 님 · ' + esc(type) + '보험 비교<br>담당자가 확인 후 연락드립니다.</p>' +
      (S.api ? '<div class="okbox">영업일 기준 1~2일 내 연락드려요. 급하시면 소통 탭에서 1:1 상담을 남겨 주세요.</div>'
             : '<div class="notice">지금은 서버 연결 전이라 <b>이 기기에 저장</b>되었습니다. 서버가 연결되면 자동으로 전송됩니다.</div>') +
      '<button class="btn primary" data-act="close">확인</button>');
  }

  function saveInquiry() {
    var name = $('iName').value.trim(), phone = $('iPhone').value.replace(/[^0-9]/g, '');
    var q = $('iQ').value.trim(), ok = $('agree_quote').checked;
    if (!phone || phone.length < 10) return toast('연락처를 확인해 주세요');
    if (!q) return toast('문의 내용을 입력해 주세요');
    if (!ok) return toast('[필수] 동의에 체크해 주세요');
    var lead = { id: rnd(10).toLowerCase(), name: name, phone: phone, q: q, at: Date.now() };
    queueLead(lead, 'inquiry');
    closeSheet();
    sheet('<h2 style="text-align:center">상담을 남겼습니다</h2><p class="cap center">확인 후 순서대로 연락드립니다.</p>' +
      '<button class="btn primary" data-act="close">확인</button>');
  }

  function saveGift() {
    var n = $('gName').value.trim(), p = $('gPhone').value.replace(/[^0-9]/g, ''), m = $('gMsg').value.trim();
    if (!n) return toast('받는 분 이름을 입력해 주세요');
    if (p.length < 10) return toast('받는 분 연락처를 확인해 주세요');
    var token = rnd(6);
    var lead = { id: rnd(10).toLowerCase(), to: n, phone: p, msg: m, token: token, at: Date.now() };
    queueLead(lead, 'gift');
    var link = SITE + '?gift=' + token;
    closeSheet();
    sheet('<h2 style="text-align:center">선물 링크를 만들었습니다 🎁</h2>' +
      '<p class="cap center">' + esc(n) + ' 님께 아래 링크를 보내면 QR을 만들 수 있어요.</p>' +
      '<div class="copyline"><input value="' + esc(link) + '" readonly><button data-act="copy" data-text="' + esc(link) + '">복사</button></div>' +
      '<div class="notice" style="margin-top:12px">문자 자동 발송은 아직 꺼져 있습니다. 링크를 복사해 직접 보내시거나 담당자에게 발송을 요청하세요.</div>' +
      '<button class="btn primary" data-act="close">확인</button>');
  }

  /* 봇 */
  function botAnswer(q) {
    var low = q.replace(/\s+/g, '');
    var best = null, score = 0;
    FAQ.forEach(function (f) {
      var s = 0;
      f.k.forEach(function (k) { if (low.indexOf(k) >= 0) s += k.length; });
      if (s > score) { score = s; best = f; }
    });
    return best ? best.a + '\n\n' + DISCLAIMER : '질문을 조금 더 구체적으로 적어 주세요.\n예) “사고 났을 때 순서”, “보험금 청구 서류”, “긴급출동 번호”, “자동차보험 비교견적”\n\n' + DISCLAIMER;
  }
  function sendChat(text) {
    text = (text || '').trim(); if (!text) return;
    DB.chat.push({ role: 'me', text: text, at: Date.now() }); save();
    var inp = $('chatIn'); if (inp) inp.value = '';
    render();
    apiCall('POST', '/park/api/ask', { q: text }).then(function (r) {
      var ans = (r.ok && r.data && r.data.answer) ? r.data.answer : botAnswer(text);
      var src = (r.ok && r.data && r.data.source) ? r.data.source : '안심주차 기본 안내';
      DB.chat.push({ role: 'bot', text: ans, src: src, at: Date.now() }); save(); render();
    }).catch(function () {
      DB.chat.push({ role: 'bot', text: botAnswer(text), src: '안심주차 기본 안내', at: Date.now() }); save(); render();
    });
  }

  function pushOn() {
    if (!('Notification' in window)) return toast('이 브라우저는 알림을 지원하지 않습니다');
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') return toast('알림이 차단되었습니다. 브라우저 설정에서 허용해 주세요');
      DB.push = true; save();
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'test' });
      }
      new Notification('안심주차', { body: '알림이 켜졌습니다. 이동 요청이 오면 알려드릴게요.' });
      toast('알림을 켰습니다');
      closeSheet();
    });
  }

  /* ───────────── 이벤트 ───────────── */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var a = el.getAttribute('data-act');
    if (S.busy && a.indexOf('submit') > 0) return;
    switch (a) {
      case 'tab': S.tab = el.getAttribute('data-tab'); render(); window.scrollTo(0, 0); break;
      case 'home': S.view = 'home'; S.code = null; S.tab = 'home';
        history.replaceState(null, '', location.pathname); render(); break;
      case 'menu':
        sheet('<h2>안심주차</h2><p class="cap">번호 노출 없이 안전하게 연락받는 주차 QR 서비스</p>' +
          '<button class="btn ghost" data-act="open-register">무료 QR 만들기</button>' +
          '<button class="btn ghost" style="margin-top:8px" data-act="open-quote">비교견적 신청</button>' +
          '<button class="btn ghost" style="margin-top:8px" data-act="guide-notify">알림 설정</button>' +
          '<button class="btn ghost" style="margin-top:8px" data-act="guide-privacy">개인정보 안내</button>'); break;
      case 'quick': sendRequest(el.getAttribute('data-type')); break;
      case 'reply': reply(el.getAttribute('data-id'), el.getAttribute('data-msg')); break;
      case 'status': setStatus(el.getAttribute('data-status')); break;
      case 'open-quote': sheetQuote(ownCar() ? { name: '', phone: ownCar().phone, car: '' } : {}); break;
      case 'open-register': sheetRegister(); break;
      case 'open-gift': sheetGift(); break;
      case 'open-inquiry': sheetInquiry(); break;
      case 'open-insurer': sheetInsurer(); break;
      case 'open-claim': location.href = CLAIM; break;
      case 'open-driver-input':
        sheet('<h2>차주용 링크 열기</h2><p class="cap">차주용 링크(/d/코드)를 붙여넣으세요.</p>' +
          '<div class="field"><input id="dIn" placeholder="https://b.ddudun.kr/d/ABC123"></div>' +
          '<button class="btn primary" data-act="driver-open">열기</button>'); break;
      case 'driver-open':
        var v = ($('dIn').value || '').trim();
        var m = v.match(/\/d\/([A-Za-z0-9]{4,16})/);
        if (!m) return toast('차주용 링크를 확인해 주세요');
        closeSheet(); location.href = SITE + '?d=' + m[1].toUpperCase(); break;
      case 'open-mine':
        var mc = el.getAttribute('data-code');
        location.href = SITE + '?d=' + mc; break;
      case 'terms':
        var t = $('terms_' + el.getAttribute('data-kind')); if (t) t.classList.toggle('on'); break;
      case 'seg':
        [].forEach.call(el.parentNode.children, function (b) { b.classList.remove('on'); });
        el.classList.add('on'); break;
      case 'register-submit': register(); break;
      case 'quote-submit': saveQuote(); break;
      case 'inquiry-submit': saveInquiry(); break;
      case 'gift-submit': saveGift(); break;
      case 'insurer-save':
        var car = S.car || ownCar(); if (!car) return;
        car.insurer = $('insSel').value;
        var ph = $('insPhone').value.replace(/[^0-9]/g, '');
        if (ph) car.phone = ph;
        DB.cars[car.code] = car; S.car = car; save();
        apiCall('POST', '/park/api/car-update', { code: car.code, token: DB.owner[car.code] || '', insurer: car.insurer, phone: car.phone });
        closeSheet(); toast('저장했습니다'); render(); break;
      case 'sticker-info': sheetSticker(); break;
      case 'guide-notify': sheetNotify(); break;
      case 'guide-050': sheet050(); break;
      case 'guide-privacy': sheetPrivacy(); break;
      case 'push-on': pushOn(); break;
      case 'copy':
        var txt = el.getAttribute('data-text');
        (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
          .then(function () { toast('복사했습니다'); })
          .catch(function () {
            var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta);
            ta.select(); document.execCommand('copy'); document.body.removeChild(ta); toast('복사했습니다');
          }); break;
      case 'close': closeSheet(); break;
      case 'chip': sendChat(el.getAttribute('data-q')); break;
      case 'send-chat': sendChat($('chatIn').value); break;
      case 'wear':
        var cc = S.car || ownCar(); if (!cc) return;
        cc.wear = cc.wear || {}; cc.wear[el.getAttribute('data-item')] = Date.now();
        DB.cars[cc.code] = cc; S.car = cc; save(); render(); toast('기록했습니다'); break;
      case 'logout':
        var oc = S.code || (ownCar() ? ownCar().code : null);
        if (oc && DB.owner[oc]) { delete DB.owner[oc]; save(); toast('로그아웃했습니다'); }
        else toast('로그인된 기기가 없습니다');
        S.view = 'home'; S.code = null; S.tab = 'home'; history.replaceState(null, '', location.pathname); render(); break;
      case 'approve-login':
        var lid = el.getAttribute('data-id'), ok = el.getAttribute('data-ok') === '1';
        var cc2 = S.car || ownCar(); if (!cc2) return;
        apiCall('POST', '/park/api/login-approve', { code: cc2.code, token: DB.owner[cc2.code] || '', id: lid, approve: ok });
        if (DB.logins && DB.logins[cc2.code]) DB.logins[cc2.code] = DB.logins[cc2.code].filter(function (x) { return x.id !== lid; });
        save(); toast(ok ? '승인했습니다' : '거절했습니다'); render(); break;
      case 'login-request':
        if (!S.car) return;
        DB.pending = DB.pending || {}; DB.pending[S.car.code] = Date.now();
        DB.loginReq = DB.loginReq || {};
        DB.loginReq[S.car.code] = { at: Date.now() }; save();
        apiCall('POST', '/park/api/login', { code: S.car.code, phone: '' }).then(function (r) {
          if (r.ok && r.data && r.data.id) { DB.loginReq[S.car.code].id = r.data.id; save(); }
        });
        toast('인증 요청을 보냈습니다. 차주 폰 승인 후 열립니다.'); render(); break;
      case 'demo':
        var dcode = 'DEMO01';
        DB.cars[dcode] = DB.cars[dcode] || { code: dcode, plate: '12가 3456', phone: '01000000000', insurer: '삼성화재', status: 'parked', wear: {} };
        DB.owner[dcode] = DB.owner[dcode] || 'demo-owner';
        save(); location.href = SITE + '?q=' + dcode; break;
      case 'close-sheet-bg': closeSheet(); break;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'chatIn') { e.preventDefault(); sendChat(e.target.value); }
  });
  document.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'sheetBg') closeSheet();
  });
  document.addEventListener('scroll', function () {
    var s = $('slides'); if (!s) return;
  }, { passive: true });

  /* 시작 */
  document.addEventListener('DOMContentLoaded', function () {
    boot();
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () { });
    }
  });
})();
