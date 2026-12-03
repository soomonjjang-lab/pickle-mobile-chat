/* 안심주차 웹앱 — 똘마니2 (2026-12-03 · v2 디자인 전면 개편)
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
  var VERSION = '2026-12-03.3';

  var INSURERS = [
    ['삼성화재', '1588-5114'], ['현대해상', '1588-5656'], ['KB손해보험', '1544-0114'],
    ['DB손해보험', '1588-0100'], ['메리츠화재', '1566-7711'], ['한화손해보험', '1566-8000'],
    ['롯데손해보험', '1588-3344'], ['흥국화재', '1688-1688'], ['MG손해보험', '1588-5959'],
    ['캐롯손해보험', '1566-0300'], ['하나손해보험', '1566-3000'], ['농협손해보험', '1644-9000'],
    ['AXA손해보험', '1566-1566'], ['AIG손해보험', '1544-2792'], ['기타', '']
  ];
  var QUICK = [
    { k: 'move', t: '출차 시 이동 요청', s: '나갈 때 잠시 차를 빼 달라고 알려요', msg: '출차 예정이시면 잠시 차량을 이동해 주세요.', ic: 'car' },
    { k: 'double', t: '이중주차 이동 요청', s: '앞뒤로 막혀 있을 때', msg: '이중주차로 차량이 나갈 수 없습니다. 잠시 이동해 주세요.', ic: 'cars' },
    { k: 'note', t: '차량 특이사항 안내', s: '접촉·파손·긴급 상황 안내', msg: '차량에 특이사항이 있어 안내드립니다. 확인 부탁드립니다.', ic: 'info' }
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
    { k: ['QR', '큐알', '스티커', '사용'], a: '안심주차 QR 사용법\n1) 무료 QR 만들기에서 차량·연락처·보험사 등록 (이름·주소를 남기면 실물 스티커를 무료로 우편 발송)\n2) 받은 QR을 유리 안쪽에 부착\n3) 방문자는 스캔 후 정형 메시지만 전송(번호 노출 없음)\n4) 차주는 알림을 받고 원터치로 답장' },
    { k: ['합의', '현장합의'], a: '현장 합의는 나중에 보상 범위가 달라질 수 있어 신중해야 합니다.\n보험사 접수 후 안내를 받고, 합의서 작성 전 담당자와 상의하세요.' }
  ];
  var DISCLAIMER = '※ 과실비율·보상 금액은 단정하지 않습니다. 정확한 판단은 보험사 심사와 전문가 확인이 필요합니다.';

  /* ───────────── 저장소 ───────────── */
  var LSKEY = 'park.v1';
  function load() {
    try { return JSON.parse(localStorage.getItem(LSKEY)) || {}; } catch (e) { return {}; }
  }
  var DB = load();
  DB.cars = DB.cars || {};
  DB.owner = DB.owner || {};
  DB.req = DB.req || [];
  DB.chat = DB.chat || [];
  DB.mine = DB.mine || [];
  DB.push = DB.push || false;
  function save() { try { localStorage.setItem(LSKEY, JSON.stringify(DB)); } catch (e) {} }

  /* ───────────── 상태 ───────────── */
  var S = { view: 'home', code: null, tab: 'home', api: null, apiTried: false, car: null, busy: false };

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
  function qrSvg(text) {
    try {
      var qr = qrcode(0, 'M'); qr.addData(text); qr.make();
      return qr.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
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
    S.tab = 'home';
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

  /* ───────────── 아이콘 ───────────── */
  var I = {
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 20 5.6v7.1c0 4.9-3.4 8.6-8 10.3-4.6-1.7-8-5.4-8-10.3V5.6z"/><path d="m8.8 12.1 2.3 2.3 4.3-4.6"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 10.4 12 3.6l8.4 6.8v9a1.4 1.4 0 0 1-1.4 1.4H5a1.4 1.4 0 0 1-1.4-1.4z"/><path d="M9.4 20.8v-6h5.2v6"/></svg>',
    car: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16.2V12l1.8-4.3A2 2 0 0 1 7.6 6.4h8.8a2 2 0 0 1 1.8 1.3L20 12v4.2"/><path d="M4 12h16"/><path d="M6.5 7.1h11"/><circle cx="7.4" cy="16.9" r="1.7"/><circle cx="16.6" cy="16.9" r="1.7"/></svg>',
    cars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 14.2V12l1.3-3.2a1.8 1.8 0 0 1 1.7-1.1h4.1a1.8 1.8 0 0 1 1.7 1.1l1.2 2.9v2.5"/><path d="M2.4 12h10.8"/><circle cx="5" cy="15.1" r="1.3"/><circle cx="10.8" cy="15.1" r="1.3"/><path d="M14.6 14.2V12l1-2.5a1.8 1.8 0 0 1 1.7-1.1h2a1.8 1.8 0 0 1 1.7 1.1l1 2.5v2.5"/><circle cx="16.2" cy="15.1" r="1.3"/><circle cx="20.6" cy="15.1" r="1.3"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 16.6V11a5.8 5.8 0 1 1 11.6 0v5.6l1.6 2.1H4.6z"/><path d="M10 20.2a2.1 2.1 0 0 0 4 0"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 12.2c0 4.2-3.8 7.6-8.4 7.6-1 0-2-.2-2.9-.5L4 21l1.5-3.7a7.1 7.1 0 0 1-2-4.9C3.5 8 7.3 4.6 12 4.6s8.4 3.4 8.4 7.6z"/><path d="M8.6 10.6h6.8M8.6 13.8h4.4"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.9 20c.8-3.5 3.6-5.5 7.1-5.5s6.3 2 7.1 5.5"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5.2 3.6h3.4l1.7 4.3-2.2 1.5a12.4 12.4 0 0 0 5.5 5.5l1.5-2.2 4.3 1.7v3.4a2.4 2.4 0 0 1-2.6 2.4C9.4 19.8 4.2 14.6 3.8 6.2A2.4 2.4 0 0 1 5.2 3.6z"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="14.2" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="3.2" y="14.2" width="6.6" height="6.6" rx="1.4"/><path d="M14.2 14.4h2.6v2.6h-2.6zM18.6 18.4h2.2v2.2h-2.2zM14.2 20.6h2.2M10.6 10.6h2.8"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="8.8" width="17.2" height="11.6" rx="2.2"/><path d="M3.4 13.2h17.2M12 8.8v11.6"/><path d="M12 8.8c-4.4 0-5.9-2-4.9-3.9s3.9-.9 4.9 3.9c1-4.8 3.9-5.8 4.9-3.9s-.5 3.9-4.9 3.9z"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 2.8h7.6l4.2 4.2v14.2H6.2z"/><path d="M13.6 2.8v4.4h4.4M9.2 12.2h5.6M9.2 15.8h5.6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.4 5.6 6.4 6.4-6.4 6.4"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.6 4.6 4.6L19 7"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 8.6h3l1.6-2.4h8l1.6 2.4h3v10.6H3.4z"/><circle cx="12" cy="13.6" r="3.3"/></svg>',
    wrench: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15.2 3.6a5.2 5.2 0 0 0-4.4 7.7L4.2 18a2 2 0 1 0 2.8 2.8l6.7-6.6a5.2 5.2 0 0 0 6.5-6.9l-3.2 3.2-2.7-.7-.7-2.7z"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3.4 1.9 4.9 4.9 1.9-4.9 1.9-1.9 4.9-1.9-4.9L5.2 10.2l4.9-1.9z"/><path d="M18.4 16.4l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 10.9v5.1"/><circle cx="12" cy="8" r="1.05" fill="currentColor" stroke="none"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8.6" y="8.6" width="11.8" height="11.8" rx="2.4"/><path d="M15.4 5.6H6.2a2 2 0 0 0-2 2v9.2"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6v11.2M7.6 10.6 12 15l4.4-4.4"/><path d="M4.6 19.4h14.8"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/></svg>',
    ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13.6 4.4h6v6"/><path d="M19.6 4.4 11 13"/><path d="M19.4 14v5a1.6 1.6 0 0 1-1.6 1.6H5a1.6 1.6 0 0 1-1.6-1.6V6.2A1.6 1.6 0 0 1 5 4.6h5"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.6" y="10.2" width="14.8" height="10.2" rx="2.6"/><path d="M8.2 10.2V7.8a3.8 3.8 0 0 1 7.6 0v2.4"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.6V12l3 1.8"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 3.6 10.6 13.4"/><path d="M20.4 3.6 14 20.4l-3.4-7L3.6 10z"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
  };
  function ic(n, cls) {
    var s = I[n] || I.info;
    if (cls) s = s.replace('<svg ', '<svg class="' + cls + '" ');
    return s;
  }

  /* ───────────── 공통 조각 ───────────── */
  function topbar(title, sub, opts) {
    opts = opts || {};
    return '<header class="topbar">' +
      '<div class="brand">' +
      '<div class="mark">' + ic('shield') + '</div>' +
      '<div style="min-width:0"><h1>' + esc(title) + '</h1><p>' + esc(sub) + '</p></div>' +
      '</div>' +
      (opts.back ? '<button class="iconbtn" data-act="home" aria-label="홈으로">' + ic('home') + '</button>' : '') +
      '<button class="iconbtn" data-act="menu" aria-label="메뉴">' + ic('menu') + '</button>' +
      '</header>';
  }

  var TABS = [
    { k: 'home', t: '홈', i: 'home' }, { k: 'car', t: '내 차량', i: 'car' },
    { k: 'notif', t: '알림', i: 'bell' }, { k: 'talk', t: '소통', i: 'chat' },
    { k: 'my', t: '마이', i: 'user' }
  ];
  function tabbar() {
    var n = unread();
    return '<nav class="tabbar">' + TABS.map(function (t) {
      return '<button data-act="tab" data-tab="' + t.k + '" class="' + (S.tab === t.k ? 'on' : '') + '">' +
        (S.tab === t.k ? ic(t.i) : ic(t.i)) + '<span>' + t.t + '</span>' +
        (t.k === 'notif' && n ? '<i class="dot"></i>' : '') + '</button>';
    }).join('') + '</nav>';
  }

  /* 실제 차량 사진 위에 상태·번호판 칩을 얹는 공통 블록 */
  function carShot(src, alt, plate, status, cls, eager) {
    var on = status !== 'away';
    return '<div class="car-shot ' + (cls || '') + '">' +
      '<img src="' + src + '" alt="' + esc(alt) + '" width="1200" height="800"' +
      (eager ? ' fetchpriority="high"' : ' loading="lazy"') + '>' +
      '<span class="live-chip"><i></i>' + (on ? '주차 중 · 연락 가능' : '출차 완료 · 연락 가능') + '</span>' +
      (plate ? '<span class="plate-chip">' + esc(plate) + '</span>' : '') +
      '</div>';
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

  /* ───────────── 방문자 화면 ───────────── */
  function viewVisitor() {
    var c = S.car;
    if (!c) return unknownCar();
    var parked = c.status !== 'away';
    var myReq = reqOf(c.code, 'visitor')[0];
    return topbar('안심주차', '방문자 · 번호 노출 없이 연락') +
      '<main>' +
      '<section class="card navy vcard" style="padding:16px 16px 18px">' +
      '<div class="row between mb-8"><span class="vlabel">안심주차 QR</span>' +
      '<span class="tiny" style="color:rgba(255,255,255,.5)">NO. ' + esc(c.code) + '</span></div>' +
      carShot('img/visitor-car.jpg', '아파트 주차장에 주차된 실제 차량', plateFmt(c.plate), c.status, 'wide') +
      '<h2 class="h-card mt-14" style="font-size:17px">이 차주에게<br>바로 알림을 보낼 수 있어요</h2>' +
      '<p class="cap-sm mt-6" style="color:rgba(255,255,255,.66)">내 번호는 차주에게 표시되지 않고, 정형 메시지로만 전달됩니다.</p>' +
      '</section>' +

      '<section class="card">' +
      '<div class="row between" style="margin-bottom:12px"><b style="font-size:14.5px;letter-spacing:-.02em">빠른 메시지</b>' +
      '<span class="tiny">탭 한 번이면 전송</span></div>' +
      '<div class="qgrid">' + QUICK.map(function (q) {
        return '<button class="qmsg" data-act="quick" data-type="' + q.k + '">' +
          '<span class="qi">' + ic(q.ic) + '</span>' +
          '<span class="qt"><b>' + q.t + '</b><span>' + q.s + '</span></span>' +
          '<span class="arrow">' + ic('arrow') + '</span></button>';
      }).join('') + '</div>' +
      '<button class="btn primary mt-12" data-act="quick" data-type="move">' + ic('bell') + '차주에게 이동 요청 보내기</button>' +
      '<p class="tiny center mt-8">번호·이름은 전송되지 않습니다.</p>' +
      '</section>' +

      (myReq ? '<section class="card flat">' +
        '<div class="row between"><b style="font-size:13.5px">보낸 요청</b><span class="tiny">' + ago(myReq.at) + '</span></div>' +
        (myReq.reply
          ? '<div class="okbox mt-10" style="margin-bottom:0">' + ic('check') + ' 차주 답장 · <b>' + esc(myReq.reply) + '</b></div>'
          : '<p class="cap-sm mt-8">차주가 확인하면 답장이 도착합니다.</p>') +
        '</section>' : '') +

      '<section class="card flat">' +
      '<div class="row"><span style="margin:0;background:var(--blue-l);color:var(--blue-d);width:40px;height:40px;border-radius:13px;display:grid;place-items:center;flex:0 0 auto">' + ic('doc') + '</span>' +
      '<div class="grow"><b style="font-size:13.5px;letter-spacing:-.02em">자동차·운전자보험 무료 비교</b>' +
      '<p class="cap-sm" style="margin-top:2px">만기 전 보험료 차이를 확인해 보세요.</p></div>' +
      '<button class="btn xs soft" data-act="open-quote">신청</button></div></section>' +

      '<button class="btn ghost" data-act="open-register" style="margin-top:2px">' + ic('qr') + '나도 무료 안심주차 QR 만들기</button>' +
      '<p class="center tiny mt-12">안심주차 v' + VERSION + ' · 뚜둔랩스</p>' +
      '</main>' + tabbar();
  }

  /* ───────────── 차주 화면 ───────────── */
  function viewDriver() {
    var c = S.car;
    if (!c) return unknownCar();
    if (!isOwner(c.code)) return driverLogin(c);
    var parked = c.status !== 'away';
    var inbox = reqOf(c.code, 'visitor').filter(function (r) { return !r.hidden; });
    var tel = insurerTel(c.insurer);
    return topbar('안심주차 · 차주', plateFmt(c.plate) + ' · ' + (c.insurer || '보험사 미등록') + (c.demo ? ' · 체험용' : '')) +
      '<main>' +
      '<section class="card navy">' +
      '<div class="row between"><span class="chip on-glass"><span class="dot-live" style="background:#3DDC97"></span>' +
      esc(c.insurer || '보험사 미등록') + ' · 24시간</span>' +
      '<span class="tiny" style="color:rgba(255,255,255,.5)">긴급출동</span></div>' +
      '<h2 class="h-card mt-12" style="font-size:18px">사고·고장 났을 때<br>원터치로 연결</h2>' +
      '<p class="cap-sm mt-6" style="color:rgba(255,255,255,.66)">가입 보험사 콜센터로 바로 걸립니다. 견인·배터리·타이어는 가입 특약에 따라 다릅니다.</p>' +
      (tel
        ? '<a class="btn white mt-14" href="tel:' + tel + '">' + ic('phone') + '<span style="font-size:18px;font-weight:800;letter-spacing:.02em">' + esc(tel) + '</span></a>'
        : '<button class="btn glassbtn mt-14" data-act="open-insurer">보험사 등록하고 번호 받기</button>') +
      '</section>' +
      '<div id="loginBox">' + loginBoxHtml(c.code) + '</div>' +

      '<section class="card">' +
      carShot('img/inside-car.jpg', '운전석에서 본 차량 실내', plateFmt(c.plate), c.status, 'sm') +
      '<div class="row between" style="margin:14px 0 12px">' +
      '<b style="font-size:14.5px;letter-spacing:-.02em">내 안심주차 QR</b>' +
      '<span class="chip ' + (parked ? 'mint' : 'gray') + '">' + (parked ? '주차 중' : '출차 완료') + '</span></div>' +
      '<div class="qrbox"><div class="qr">' + qrSvg(visitorUrl(c.code)) + '</div>' +
      '<div class="meta"><b>' + esc(plateFmt(c.plate)) + '</b>' +
      '<p>' + esc(visitorUrl(c.code)) + '</p>' +
      '<p class="tiny" style="margin-top:4px">방문자가 스캔하는 주소</p></div></div>' +
      '<div class="btn-row mt-12">' +
      '<button class="btn ghost sm" data-act="copy" data-text="' + esc(driverUrl(c.code)) + '">' + ic('copy') + '차주용 링크</button>' +
      '<button class="btn soft sm" data-act="status" data-status="' + (parked ? 'away' : 'parked') + '">' +
      (parked ? '출차로 바꾸기' : '주차로 바꾸기') + '</button></div>' +
      '</section>' +

      '<section class="card">' +
      '<div class="row between" style="margin-bottom:12px">' +
      '<div class="row" style="gap:7px"><b style="font-size:14.5px;letter-spacing:-.02em">받은 이동 요청</b>' +
      (inbox.filter(function (r) { return r.status === 'sent'; }).length
        ? '<span class="badge-n">' + inbox.filter(function (r) { return r.status === 'sent'; }).length + '</span>' : '') +
      '</div><span class="tiny">' + inbox.length + '건</span></div>' +
      (inbox.length ? inbox.slice(0, 6).map(reqCard).join('')
        : '<div class="empty"><b>아직 받은 요청이 없어요</b>방문자가 QR을 스캔하면 여기에 표시됩니다.</div>') +
      '</section>' +

      '<section class="card flat">' +
      '<div class="row"><span style="width:40px;height:40px;border-radius:13px;background:var(--mint-l);color:var(--mint-d);display:grid;place-items:center;flex:0 0 auto">' + ic('qr') + '</span>' +
      '<div class="grow"><b style="font-size:13.5px;letter-spacing:-.02em">유리 부착 스티커 발주</b>' +
      '<p class="cap-sm" style="margin-top:2px">55×55mm 양면 시안·인쇄용 PDF를 바로 받으세요.</p></div>' +
      '<button class="btn xs ghost" data-act="sticker-info">보기</button></div></section>' +

      '<section class="card flat">' +
      '<div class="row"><span style="width:40px;height:40px;border-radius:13px;background:var(--blue-l);color:var(--blue-d);display:grid;place-items:center;flex:0 0 auto">' + ic('doc') + '</span>' +
      '<div class="grow"><b style="font-size:13.5px;letter-spacing:-.02em">자동차 다이렉트 비교견적 보기</b>' +
      '<p class="cap-sm" style="margin-top:2px">만기 전 무료 비교 · 담당 설계사 상담</p></div>' +
      '<button class="btn xs primary" data-act="open-quote">신청</button></div></section>' +
      '</main>' + tabbar();
  }

  function reqCard(r) {
    var q = QUICK.filter(function (x) { return x.k === r.type; })[0] || { t: '이동 요청' };
    return '<div class="req ' + (r.status === 'sent' ? 'new' : '') + '">' +
      '<div class="top"><b>' + esc(q.t) + '</b><time>' + ago(r.at) + '</time></div>' +
      '<p class="why">' + esc(r.msg) + '</p>' +
      (r.reply
        ? '<div style="margin-top:9px"><span class="reply-done">' + ic('check') + '답장 · ' + esc(r.reply) + '</span></div>'
        : '<div class="replies">' + REPLIES.map(function (m) {
          return '<button data-act="reply" data-id="' + r.id + '" data-msg="' + esc(m) + '">' + m + '</button>';
        }).join('') + '</div>') +
      '</div>';
  }

  /* ───────────── 홈(랜딩) ───────────── */
  function viewHome() {
    var mine = ownCar();
    if (mine && mine.code === 'DEMO01') mine = null;  /* 체험용 차량은 '내 QR 열기'에 노출하지 않는다 */
    return topbar('안심주차', '번호 노출 없이 안전하게') +
      '<main>' +
      '<section class="card navy hero photo">' +
      '<div class="hero-media">' +
      '<img src="img/hero-car.jpg" alt="실내 주차장에 주차된 실제 차량" width="1200" height="800" fetchpriority="high">' +
      '<span class="live-chip"><i></i>주차 중 · 연락 가능</span>' +
      '<span class="plate-chip">12가 3456</span>' +
      '</div>' +
      '<div class="hero-body">' +
      '<span class="eyebrow"><i></i>무료 · 1분이면 끝</span>' +
      '<h1 class="h-hero">번호 노출 없이<br>주차 연락, QR로 안전하게</h1>' +
      '<p class="lead">유리 안쪽에 붙이는 55×55mm 스티커 하나로<br>이동 요청 · 24시 긴급출동 · 보험 비교까지.</p>' +
      '<div class="cta">' +
      '<button class="btn white" data-act="open-register">' + ic('qr') + '무료로 내 QR 만들기</button>' +
      '<div class="cta-two">' +
      '<button class="btn glassbtn" data-act="demo">' + ic('camera') + '방문자 화면</button>' +
      '<button class="btn glassbtn" data-act="demo-driver">' + ic('car') + '운전석 화면</button>' +
      '</div>' +
      (mine ? '<button class="btn glassbtn" data-act="open-mine" data-code="' + esc(mine.code) + '">' + ic('car') + '내 QR 열기 · ' + esc(plateFmt(mine.plate)) + '</button>' : '') +
      '</div>' +
      '<div class="stats"><div><b>번호 비노출</b><span>정형 메시지만 전송</span></div>' +
      '<div><b>24시간</b><span>보험사 긴급출동</span></div>' +
      '<div><b>완전 무료</b><span>QR 발급·스티커 발송</span></div></div>' +
      '</div></section>' +

      '<section class="sec"><h3>바로 시작하기</h3></section>' +
      '<div class="qgrid">' +
      '<button class="qmsg" data-act="sticker-info"><span class="qi">' + ic('qr') + '</span>' +
      '<span class="qt"><b>실물 스티커 시안 보기</b><span>55×55mm 양면 · 인쇄용 PDF</span></span><span class="arrow">' + ic('arrow') + '</span></button>' +
      '<button class="qmsg" data-act="open-quote"><span class="qi" style="background:var(--mint-l);color:var(--mint-d)">' + ic('doc') + '</span>' +
      '<span class="qt"><b>자동차·운전자보험 비교견적</b><span>이름·연락처만 남기면 상담</span></span><span class="arrow">' + ic('arrow') + '</span></button>' +
      '<button class="qmsg" data-act="open-gift"><span class="qi" style="background:var(--amber-l);color:#B54708">' + ic('gift') + '</span>' +
      '<span class="qt"><b>지인에게 QR 선물하기</b><span>초대 링크를 만들어 전달</span></span><span class="arrow">' + ic('arrow') + '</span></button>' +
      '</div>' +

      '<section class="sec"><h3>이런 것도 돼요</h3><span>옆으로 넘겨보세요</span></section>' +
      slidesBlock() +

      '<section class="sec"><h3>이렇게 작동해요</h3><span>3단계</span></section>' +
      '<ol class="steps">' +
      '<li><span class="n">1</span><b>QR 부착</b><p>받은 스티커를 유리 안쪽에 붙입니다.</p></li>' +
      '<li><span class="n">2</span><b>스캔·전송</b><p>방문자는 정형 메시지만 보냅니다.</p></li>' +
      '<li><span class="n">3</span><b>원터치 답장</b><p>“바로 이동하겠습니다”로 끝.</p></li>' +
      '</ol>' +


      '<section class="card mt-14">' +
      '<div class="feat"><span class="fi">' + ic('lock') + '</span><div><b>번호 노출 없는 연락</b>' +
      '<p>실제 휴대폰 번호 대신 QR과 정형 메시지로만 연결됩니다.</p></div></div>' +
      '<div class="feat mint"><span class="fi">' + ic('phone') + '</span><div><b>사고·고장 때 바로</b>' +
      '<p>가입 보험사 24시간 긴급출동으로 원터치 연결.</p></div></div>' +
      '<div class="feat amber"><span class="fi">' + ic('doc') + '</span><div><b>보험금 청구도 한 번에</b>' +
      '<p>청구서 자동작성·팩스 전송까지 이어집니다.</p></div></div>' +
      '<div class="feat"><span class="fi">' + ic('spark') + '</span><div><b>만기 전 비교견적</b>' +
      '<p>자동차 + 운전자보험을 한 번에 무료 비교.</p></div></div>' +
      '</section>' +

      '<p class="center tiny mt-8">안심주차 v' + VERSION + ' · 뚜둔랩스 · ' +
      '<button class="linky" data-act="guide-notify">알림 안 오는 문제</button></p>' +
      '</main>' + tabbar();
  }

  function slidesBlock() {
    return '<div class="slides" id="slides">' +
      '<div class="slide a" data-act="open-quote"><span class="tag">FREE QUOTE</span>' +
      '<div><b>자동차 + 운전자보험<br>무료 비교견적</b><span class="s">이름·연락처만 남기면 담당 설계사가 비교해 드려요.</span></div>' +
      '<span class="go">비교 신청' + ic('arrow') + '</span></div>' +
      '<div class="slide b" data-act="open-claim"><span class="tag">24H EMERGENCY</span>' +
      '<div><b>긴급출동 · 보험금 청구<br>한 화면에서</b><span class="s">보험사 콜센터 연결과 청구서 자동작성.</span></div>' +
      '<span class="go">청구 바로가기' + ic('arrow') + '</span></div>' +
      '<div class="slide c" data-act="open-gift"><span class="tag">GIFT</span>' +
      '<div><b>지인에게<br>안심주차 QR 선물</b><span class="s">번호 노출 없이 연락받는 QR을 선물하세요.</span></div>' +
      '<span class="go">선물하기' + ic('arrow') + '</span></div>' +
      '</div><div class="dots" id="dots"><i class="on"></i><i></i><i></i></div>';
  }

  /* ───────────── 내 차량 탭 ───────────── */
  function viewCar() {
    var c = S.code ? S.car : ownCar();
    if (c && !isOwner(c.code)) {
      return topbar('내 차량', '차주 전용 화면') + '<main>' +
        '<section class="card center" style="padding:30px 20px">' +
        '<div style="width:60px;height:60px;border-radius:20px;background:var(--blue-l);color:var(--blue-d);display:grid;place-items:center;margin:0 auto 14px">' +
        '<div style="width:28px">' + ic('lock') + '</div></div>' +
        '<h2 class="h-card">차주 전용입니다</h2>' +
        '<p class="cap mt-8">이 QR의 차주 폰에서만 열립니다.<br>새 기기라면 인증을 요청하세요.</p>' +
        '<button class="btn primary mt-14" data-act="login-request">이 기기로 차주 인증 요청</button></section>' +
        '<section class="card"><b class="h-card">아직 내 차가 없나요?</b>' +
        '<p class="cap mt-6 mb-8">차량번호·연락처·보험사만 넣으면 무료 QR을 만들어 드립니다.</p>' +
        '<button class="btn ghost sm" data-act="open-register">무료 안심주차 QR 만들기</button></section></main>' + tabbar();
    }
    if (!c) {
      return topbar('내 차량', '등록된 차량이 없습니다') + '<main>' +
        '<section class="card navy center" style="padding:28px 20px">' +
        '<div style="width:64px;height:64px;border-radius:20px;background:rgba(255,255,255,.1);color:#fff;display:grid;place-items:center;margin:0 auto 14px">' +
        '<div style="width:30px">' + ic('car') + '</div></div>' +
        '<h2 class="h-card" style="font-size:18px;color:#fff">내 차 QR을 만들어 보세요</h2>' +
        '<p class="cap mt-8" style="color:rgba(255,255,255,.68)">55×55mm 양면 스티커로 발주할 수 있는<br>QR을 무료로 만들어 드립니다.</p>' +
        '<button class="btn white mt-14" data-act="open-register">무료 QR 만들기</button></section>' +
        '<section class="card"><b class="h-card">이미 QR이 있나요?</b>' +
        '<p class="cap mt-6 mb-8">차주 폰에서 받은 차주용 링크(/d/)를 열면 이 기기에 세션이 저장됩니다.</p>' +
        '<button class="btn ghost sm" data-act="open-driver-input">차주용 링크 열기</button></section></main>' + tabbar();
    }
    var tel = insurerTel(c.insurer);
    return topbar('내 차량', plateFmt(c.plate)) + '<main>' +
      '<section class="card navy">' +
      '<div class="row between mb-8"><div><div class="tiny" style="color:rgba(255,255,255,.55)">내 차량</div>' +
      '<div class="mt-6"><span class="plate sm"><span class="kr"><i>KOR</i>대한민국</span><span class="num">' + esc(plateFmt(c.plate)) + '</span></span></div></div>' +
      '<span class="chip on-glass">' + (c.status === 'away' ? '출차 완료' : '주차 중') + '</span></div>' +
      carShot('img/hero-car.jpg', '내 차량 실사 사진', '', c.status, 'wide') +
      '<div class="row between mt-12"><div class="grow"><b style="font-size:13px;color:#fff">' + esc(c.insurer || '보험사 미등록') + (tel ? ' · ' + tel : '') + '</b>' +
      '<p class="tiny" style="color:rgba(255,255,255,.5);margin-top:2px">' + esc(phoneFmt(c.phone)) + '</p></div>' +
      '<a class="btn xs white" href="tel:' + (tel || '') + '" ' + (tel ? '' : 'data-act="open-insurer" ') + 'style="width:auto">' + ic('phone') + (tel ? '전화' : '등록') + '</a></div>' +
      '</section>' +

      '<section class="card">' +
      '<div class="row between" style="margin-bottom:12px"><b style="font-size:14.5px;letter-spacing:-.02em">QR 링크</b>' +
      '<span class="tiny">' + esc(c.code) + '</span></div>' +
      '<div class="qrbox"><div class="qr">' + qrSvg(visitorUrl(c.code)) + '</div>' +
      '<div class="meta"><b>방문자용</b><p>' + esc(visitorUrl(c.code)) + '</p>' +
      '<div class="copyline"><button data-act="copy" data-text="' + esc(visitorUrl(c.code)) + '">' + ic('copy') + '복사</button>' +
      '<button data-act="copy" data-text="' + esc(driverUrl(c.code)) + '">차주 링크</button></div></div></div>' +
      '<hr class="sep">' +
      '<div class="kv"><span>연락처</span><b>' + esc(phoneFmt(c.phone)) + '</b></div>' +
      '<div class="kv"><span>가입 보험사</span><b>' + esc(c.insurer || '미등록') + (tel ? ' · ' + tel : '') + '</b></div>' +
      '<div class="kv"><span>주차 상태</span><b>' + (c.status === 'away' ? '출차 완료' : '주차 중') + '</b></div>' +
      '<button class="btn ghost sm mt-10" data-act="open-insurer">보험사·연락처 변경</button></section>' +

      '<section class="card"><div class="row between" style="margin-bottom:4px">' +
      '<b style="font-size:14.5px;letter-spacing:-.02em">소모품 관리</b><span class="tiny">교체 시기 기록</span></div>' +
      '<div id="wear"></div></section>' +

      '<section class="card flat">' +
      '<div class="row"><span style="width:40px;height:40px;border-radius:13px;background:var(--mint-l);color:var(--mint-d);display:grid;place-items:center;flex:0 0 auto">' + ic('qr') + '</span>' +
      '<div class="grow"><b style="font-size:13.5px;letter-spacing:-.02em">스티커 발주</b>' +
      '<p class="cap-sm" style="margin-top:2px">55×55mm 완전 불투명 양면(유리 안쪽 부착용)</p></div>' +
      '<button class="btn xs ghost" data-act="sticker-info">시안</button></div></section>' +
      '</main>' + tabbar();
  }

  function wearBlock(c) {
    var items = [['엔진오일', 365], ['타이어', 1095], ['브레이크 패드', 730], ['와이퍼', 365]];
    var rec = c.wear || {};
    return items.map(function (it) {
      var d = rec[it[0]];
      var left = d ? Math.ceil((d + it[1] * 86400000 - Date.now()) / 86400000) : null;
      return '<div class="kv"><span>' + it[0] + ' <span class="tiny">(' + (it[1] / 30 | 0) + '개월)</span></span>' +
        '<b>' + (d ? (left > 0 ? left + '일 남음' : '<span style="color:#B54708">교체 시기</span>') : '<button class="linky" data-act="wear" data-item="' + it[0] + '" data-days="' + it[1] + '">오늘로 기록</button>') + '</b></div>';
    }).join('');
  }

  /* ───────────── 알림 탭 ───────────── */
  function viewNotif() {
    var c = S.code ? S.car : ownCar();
    var list = c ? reqOf(c.code, 'visitor') : [];
    return topbar('알림', '이동 요청과 답장') + '<main>' +
      '<section class="card">' +
      '<div class="row between" style="margin-bottom:12px"><b style="font-size:14.5px;letter-spacing:-.02em">최근 알림</b>' +
      '<span class="tiny">' + list.length + '건</span></div>' +
      (list.length ? list.slice(0, 20).map(function (r) {
        var q = QUICK.filter(function (x) { return x.k === r.type; })[0] || { t: '요청' };
        return '<div class="item"><div class="ico">' + ic('bell') + '</div><div class="bd"><b>' + esc(q.t) + '</b>' +
          '<p>' + esc(r.msg) + (r.reply ? '<br><b style="color:var(--mint-d)">차주 답장 · ' + esc(r.reply) + '</b>' : '') + '</p></div>' +
          '</div>';
      }).join('') : '<div class="empty"><b>알림이 없습니다</b>' + (c ? '방문자가 QR을 찍으면 여기에 표시됩니다.' : '내 QR을 먼저 만들어 보세요.') + '</div>') +
      '</section>' +
      '<section class="card flat">' +
      '<div class="row"><div class="grow"><b style="font-size:13.5px">폰 알림이 안 뜬다면</b>' +
      '<p class="cap-sm" style="margin-top:2px">홈 화면 추가(PWA) · 알림 권한 · 배터리 예외 3가지를 확인하세요.</p></div></div>' +
      '<button class="btn ghost sm mt-10" data-act="guide-notify">알림 설정 안내</button></section>' +
      '</main>' + tabbar();
  }

  /* ───────────── 소통 탭 ───────────── */
  function viewTalk() {
    var msgs = DB.chat.slice(-40);
    return topbar('소통', 'AI 상담 · 담당자 1:1 문의') + '<main>' +
      '<section class="card">' +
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
      '<button data-act="send-chat" aria-label="보내기">' + ic('send') + '</button></div>' +
      '</section>' +
      '<section class="card flat">' +
      '<b class="h-card" style="font-size:13.5px">담당자에게 1:1 상담 남기기</b>' +
      '<p class="cap-sm mt-6 mb-8">AI가 답하지 못한 견적·보장 문의는 남겨 주시면 순서대로 연락드립니다.</p>' +
      '<button class="btn primary sm" data-act="open-inquiry">1:1 상담 남기기</button></section>' +
      '</main>' + tabbar();
  }

  /* ───────────── 마이 탭 ───────────── */
  function viewMy() {
    var c = ownCar();
    return topbar('마이', '설정과 안내') + '<main>' +
      '<section class="card">' +
      '<div class="row" style="gap:13px"><div style="width:46px;height:46px;border-radius:15px;background:var(--blue-l);color:var(--blue-d);display:grid;place-items:center;flex:0 0 auto">' +
      '<div style="width:22px">' + ic('user') + '</div></div>' +
      '<div class="grow"><b style="font-size:14.5px;letter-spacing:-.02em">' + (c ? esc(plateFmt(c.plate)) : '등록된 차량 없음') + '</b>' +
      '<p class="cap-sm" style="margin-top:2px">' + (c ? esc(c.insurer || '보험사 미등록') + ' · ' + esc(c.code) : '무료 QR을 만들면 여기에 표시됩니다.') + '</p></div></div>' +
      '<hr class="sep">' +
      '<div class="kv"><span>기기 로그인</span><b>' + (c ? '유지 중 (재로그인 없음)' : '없음') + '</b></div>' +
      '<div class="kv"><span>데이터 연결</span><b>' + (S.api ? '서버 연결' : '기기 저장 모드') + '</b></div>' +
      '<div class="kv"><span>알림</span><b>' + (DB.push ? '켜짐' : '꺼짐') + '</b></div>' +
      '</section>' +
      '<section class="card flat"><b class="h-card" style="font-size:13.5px">알림 받는 방법</b>' +
      '<p class="cap-sm mt-6 mb-8">웹 푸시 · 카카오 알림톡 · 050 안내번호 구조를 안내합니다.</p>' +
      '<button class="btn ghost sm" data-act="guide-notify">웹 푸시 설정</button>' +
      '<button class="btn ghost sm mt-8" data-act="guide-050">안심번호(050) 활용법</button></section>' +
      '<section class="card flat"><b class="h-card" style="font-size:13.5px">약관·개인정보</b>' +
      '<p class="cap-sm mt-6 mb-8">수집 항목·목적·보유기간과 제3자 제공 범위를 확인하세요.</p>' +
      '<button class="btn ghost sm" data-act="guide-privacy">개인정보 처리 안내</button></section>' +
      (c ? '<button class="btn ghost" data-act="logout" style="color:#B42318">이 기기에서 차주 로그아웃</button>' : '') +
      '<p class="center tiny mt-14">안심주차 v' + VERSION + ' · 뚜둔랩스</p>' +
      '</main>' + tabbar();
  }

  /* ───────────── 공통 화면 ───────────── */
  function unknownCar() {
    return topbar('안심주차', 'QR 정보를 확인할 수 없습니다') + '<main>' +
      '<section class="card center" style="padding:30px 20px">' +
      '<div style="width:60px;height:60px;border-radius:20px;background:#F2F4F7;color:var(--sub);display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:28px">' + ic('qr') + '</div></div>' +
      '<h2 class="h-card">QR 정보를 찾을 수 없습니다</h2>' +
      '<p class="cap mt-8">스티커가 훼손되었거나 아직 등록 전일 수 있어요.<br>차주에게 직접 연락해 주세요.</p>' +
      '<button class="btn primary mt-14" data-act="home">안심주차 홈으로</button></section></main>' + tabbar();
  }

  function driverLogin(c) {
    pollLogin(c.code);
    return topbar('안심주차 · 차주', plateFmt(c.plate)) + '<main>' +
      '<section class="card center" style="padding:30px 20px">' +
      '<div style="width:60px;height:60px;border-radius:20px;background:var(--blue-l);color:var(--blue-d);display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:28px">' + ic('lock') + '</div></div>' +
      '<h2 class="h-card">차주 전용 화면</h2>' +
      '<p class="cap mt-8">이 QR의 차주로 등록된 폰에서만 열립니다.<br>URL에는 로그인 정보가 담기지 않습니다.</p>' +
      '<button class="btn primary mt-14" data-act="login-request">이 기기로 인증 요청</button>' +
      '<button class="btn ghost sm mt-8" data-act="home">방문자 화면으로</button>' +
      (DB.pending && DB.pending[c.code] ? '<div class="infobox mt-14" style="text-align:left">인증 요청을 보냈습니다. 차주 폰에서 승인하면 자동으로 열립니다.</div>' : '') +
      '</section></main>' + tabbar();
  }

  /* ───────────── 시트 ───────────── */
  function sheet(html) {
    var w = $('sheet'); $('sheetBody').innerHTML = '<div class="grab"></div>' + html;
    w.classList.add('on'); document.body.style.overflow = 'hidden';
    $('sheetBody').scrollTop = 0;
  }
  function closeSheet() { $('sheet').classList.remove('on'); document.body.style.overflow = ''; }
  function sheetX() { return '<button class="sheet-x" data-act="close" aria-label="닫기">' + ic('x') + '</button>'; }

  function sheetQuote(prefill) {
    prefill = prefill || {};
    sheet('<div class="sheet-head"><div><h2>자동차 + 운전자보험 비교견적</h2>' +
      '<p class="cap">이름·전화번호·차량명만 있으면 됩니다. 담당 설계사가 비교견적을 안내합니다.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><label>이름</label><input id="qName" placeholder="홍길동" value="' + esc(prefill.name || '') + '"></div>' +
      '<div class="field"><label>전화번호</label><input id="qPhone" inputmode="tel" placeholder="010-0000-0000" value="' + esc(prefill.phone || '') + '"></div>' +
      '<div class="field"><label>차량명</label><input id="qCar" placeholder="예) 아반떼 CN7 2021" value="' + esc(prefill.car || '') + '"></div>' +
      '<div class="field"><label>희망 보험</label><div class="seg" id="qType">' +
      ['자동차', '운전자', '둘 다'].map(function (t, i) { return '<button data-act="seg" data-seg="' + t + '" class="' + (i === 2 ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div></div>' +
      consent('quote') +
      '<button class="btn primary" id="quoteGo" data-act="quote-submit">비교견적 신청하기</button>' +
      '<p class="tiny center mt-10">신청 즉시 담당자에게 전달됩니다. 영업일 기준 1~2일 내 연락드려요.</p>');
  }

  function consent(kind) {
    var txt = kind === 'quote'
      ? '· 수집·이용 항목: 성명, 휴대폰번호, 차량명, 희망 보험종목\n· 이용 목적: 자동차·운전자보험 비교견적 및 상담\n· 보유·이용 기간: 상담 종료 후 1년\n· 동의 거부 권리: 동의를 거부할 수 있으며, 이 경우 비교견적 상담이 제한됩니다.\n\n· 제3자 제공: 보험회사 및 제휴 보험대리점(상담·견적 목적), 제공 항목은 위 수집 항목과 동일하며 상담 종료 후 1년 보관'
      : '· 수집·이용 항목: 이름, 차량번호, 휴대폰번호, 우편 수령 주소, 가입 보험사\n· 이용 목적: 안심주차 QR 발급·운영, 무료 실물 스티커 우편 발송, 이동 요청 알림, 보험 상담 연계\n· 보유·이용 기간: QR 서비스 해지 시까지 (우편 발송 정보는 발송 완료 후 1년)\n· 동의 거부 권리: 동의를 거부할 수 있으며, 이 경우 QR 발급이 제한됩니다.\n\n· 제3자 제공: QR 서비스 운영 대행사, 우편 발송 대행사(발송 목적), 제휴 보험대리점(보험 상담 목적)\n· 제공 항목: 이름, 차량번호, 휴대폰번호, 우편 수령 주소, 가입 보험사';
    return '<div class="agree"><input type="checkbox" id="agree_' + kind + '">' +
      '<p><b>[필수] 개인정보 수집·이용 및 제3자 제공 동의</b>' +
      (kind === 'quote' ? '비교견적 상담을 위해 아래 정보를 수집·이용합니다.' : '안심주차 QR 발급·운영을 위해 아래 정보를 수집·이용합니다.') +
      '<a class="more" data-act="terms" data-kind="' + kind + '">자세히 보기</a></p></div>' +
      '<div class="terms" id="terms_' + kind + '">' + esc(txt) + '</div>';
  }

  function sheetRegister() {
    sheet('<div class="sheet-head"><div><h2>무료 안심주차 QR 만들기</h2>' +
      '<p class="cap">차량번호·연락처로 QR이 바로 만들어지고, 이름·주소를 남기면 무료 실물 스티커를 우편으로 보내 드립니다.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><label>차량번호</label><input id="rPlate" placeholder="12가 3456"></div>' +
      '<div class="field"><label>연락처 (차주)</label><input id="rPhone" inputmode="tel" placeholder="010-0000-0000"></div>' +
      '<div class="okbox">' + ic('gift') + ' 입력하신 이름·주소로 <b>무료 실물 QR 스티커</b>를 우편 발송해 드립니다.</div>' +
      '<div class="field"><label>이름 (받는 분)</label><input id="rName" placeholder="홍길동" autocomplete="name"></div>' +
      '<div class="field"><label>우편 수령 주소</label><textarea id="rAddr" rows="2" placeholder="예) 충남 아산시 배방읍 고속철대로 123, 101동 1203호" autocomplete="street-address"></textarea></div>' +
      '<div class="field"><label>가입 보험사</label><select id="rIns">' +
      '<option value="">선택해 주세요</option>' + INSURERS.map(function (x) { return '<option>' + x[0] + '</option>'; }).join('') + '</select></div>' +
      consent('register') +
      '<button class="btn primary" data-act="register-submit">무료 QR 만들기</button>' +
      '<p class="tiny mt-10">55×55mm 완전 불투명 양면 스티커로 발주할 수 있습니다. 주소는 스티커 우편 발송 목적으로만 사용합니다.</p>');
  }

  function sheetGift() {
    sheet('<div class="sheet-head"><div><h2>지인에게 QR 선물</h2>' +
      '<p class="cap">받는 분 번호만 넣으면 초대 링크를 만들어 드립니다. 문자 발송은 확인 후 진행됩니다.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><label>받는 분</label><input id="gName" placeholder="이름"></div>' +
      '<div class="field"><label>받는 분 연락처</label><input id="gPhone" inputmode="tel" placeholder="010-0000-0000"></div>' +
      '<div class="field"><label>메시지 (선택)</label><input id="gMsg" value="안심주차 QR 선물이에요"></div>' +
      '<button class="btn primary" data-act="gift-submit">선물 링크 만들기</button>');
  }

  function sheetInquiry() {
    sheet('<div class="sheet-head"><div><h2>담당자에게 1:1 상담</h2>' +
      '<p class="cap">AI가 답하지 못한 견적·보장 문의를 남겨 주세요. 순서대로 연락드립니다.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><label>이름</label><input id="iName" placeholder="홍길동"></div>' +
      '<div class="field"><label>연락처</label><input id="iPhone" inputmode="tel" placeholder="010-0000-0000"></div>' +
      '<div class="field"><label>문의 내용</label><textarea id="iQ" placeholder="예) 운전자보험 보장 공백 확인하고 싶어요"></textarea></div>' +
      consent('quote') +
      '<button class="btn primary" data-act="inquiry-submit">상담 남기기</button>');
  }

  function sheetInsurer() {
    var c = S.car || ownCar() || {};
    sheet('<div class="sheet-head"><div><h2>보험사·연락처 변경</h2>' +
      '<p class="cap">가입 보험사를 등록하면 차주 화면 상단에 24시간 긴급출동 번호가 바로 뜹니다.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><label>가입 보험사</label><select id="insSel">' + INSURERS.map(function (x) {
        return '<option' + (x[0] === c.insurer ? ' selected' : '') + '>' + x[0] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>차주 연락처</label><input id="insPhone" inputmode="tel" value="' + esc(phoneFmt(c.phone || '')) + '"></div>' +
      '<button class="btn primary" data-act="insurer-save">저장</button>');
  }

  /* 스티커 발주 — 미리보기·인쇄 파일을 앱 안에서 바로 열리게 */
  var STK = {
    sheet: 'sticker/preview_sheet.png?v=2',
    front: 'sticker/sticker_front_55x55_preview.png?v=2',
    back: 'sticker/sticker_back_55x55_print.png?v=2',
    frontPdf: 'sticker/sticker_front_DEMO01.pdf?v=2',
    backPdf: 'sticker/sticker_back_DEMO01.pdf?v=2'
  };
  function sheetSticker() {
    var c = S.car || ownCar() || { code: 'DEMO01', plate: '12가 3456' };
    sheet('<div class="sheet-head"><div><h2>스티커 발주 사양</h2>' +
      '<p class="cap">인쇄소에 그대로 전달하세요. 이 사양에서 벗어나면 유리 안쪽에서 스캔이 안 됩니다.</p></div>' + sheetX() + '</div>' +
      '<button class="asset-btn" data-act="open-img" data-src="' + STK.sheet + '" data-title="55×55 양면 시트 미리보기" style="padding:0;border:0;box-shadow:none;background:none">' +
      '<img src="' + STK.sheet + '" alt="55×55mm 양면 QR 스티커 시안" style="border:1px solid var(--line);border-radius:16px">' +
      '<span class="tiny center" style="padding:8px 0 2px;color:var(--blue);font-weight:750">눌러서 크게 보기</span></button>' +
      '<div class="asset-row">' +
      '<button class="asset-btn" data-act="open-img" data-src="' + STK.front + '" data-title="앞면 · 방문자(보이는 모습)">' +
      '<img src="' + STK.front + '" alt="앞면 시안"><b>앞면 · 방문자</b><span>보이는 모습 · 인쇄는 반전</span></button>' +
      '<button class="asset-btn" data-act="open-img" data-src="' + STK.back + '" data-title="뒷면 · 운전석">' +
      '<img src="' + STK.back + '" alt="뒷면 인쇄본"><b>뒷면 · 운전석</b><span>정면 인쇄</span></button>' +
      '</div>' +
      '<div class="card flat mt-12" style="margin-bottom:0;padding:4px 14px">' +
      '<div class="kv"><span>규격</span><b>55 × 55 mm (모서리 R3)</b></div>' +
      '<div class="kv"><span>바탕</span><b>검정 카드 + 흰색 QR 여백</b></div>' +
      '<div class="kv"><span>구조</span><b>투명 PET + 중앙 불투명 차광층</b></div>' +
      '<div class="kv"><span>부착</span><b>유리 안쪽 · 실리콘 리무버블 점착</b></div>' +
      '<div class="kv"><span>QR 크기</span><b>27 mm · 600dpi</b></div>' +
      '<div class="kv"><span>QR 내용</span><b style="font-size:11px">' + esc(visitorUrl(c.code)) + '<br>' + esc(driverUrl(c.code)) + '</b></div>' +
      '</div>' +
      '<div class="notice mt-12">앞면은 유리에 붙는 면이라 <b>거울 반전</b>으로 인쇄해야 밖에서 바르게 보입니다. 차광층이 없으면 앞뒤 QR이 겹쳐 인식되지 않습니다.</div>' +
      '<div class="filelinks">' +
      '<a href="' + STK.frontPdf + '" target="_blank" rel="noopener">' + ic('doc') + '앞면 PDF</a>' +
      '<a href="' + STK.backPdf + '" target="_blank" rel="noopener">' + ic('doc') + '뒷면 PDF</a>' +
      '<a href="' + STK.frontPdf + '" download>' + ic('download') + '앞면 저장</a>' +
      '<a href="' + STK.backPdf + '" download>' + ic('download') + '뒷면 저장</a>' +
      '</div>' +
      '<p class="tiny mt-10">PDF가 폰에서 바로 안 열리면 <b>저장</b>을 눌러 파일로 받은 뒤 인쇄하세요. 인쇄소에는 PDF를, 화면 확인은 위 미리보기를 쓰면 됩니다.</p>' +
      '<button class="btn ghost sm mt-10" data-act="copy" data-text="' + esc(SITE + 'sticker/') + '">' + ic('copy') + '발주 시트 공개 링크 복사</button>');
  }

  function sheetNotify() {
    sheet('<div class="sheet-head"><div><h2>폰 알림이 안 뜰 때</h2>' +
      '<p class="cap">웹앱은 브라우저·OS 설정에 따라 알림이 막히는 경우가 많습니다. 아래 순서로 해결하세요.</p></div>' + sheetX() + '</div>' +
      '<ol class="steps vertical">' +
      '<li><span class="n">1</span><div><b>홈 화면에 추가(PWA)</b><p>iPhone은 공유 → 홈 화면에 추가(iOS 16.4 이상), Android는 Chrome 메뉴 → 앱 설치. 브라우저 탭보다 수신률이 훨씬 높습니다.</p></div></li>' +
      '<li><span class="n">2</span><div><b>알림 권한 허용</b><p>아래 버튼으로 권한을 켜고, 차단되어 있으면 브라우저 설정에서 해제하세요.</p></div></li>' +
      '<li><span class="n">3</span><div><b>배터리 최적화 예외</b><p>Android 설정 → 배터리 → 절전 예외에 Chrome 또는 설치한 앱을 추가.</p></div></li>' +
      '<li><span class="n">4</span><div><b>알림톡·문자 백업</b><p>중요한 이동 요청은 카카오 알림톡·050 문자로도 받도록 발신 프로필을 등록합니다.</p></div></li>' +
      '</ol>' +
      '<button class="btn primary mt-14" data-act="push-on">이 기기에서 알림 켜기</button>' +
      '<p class="tiny center mt-10">알림 발송 서버(사무실 PC)가 켜져 있어야 백그라운드 알림이 도착합니다.</p>');
  }

  function sheet050() {
    sheet('<div class="sheet-head"><div><h2>안심번호(050) 이렇게 쓰세요</h2>' +
      '<p class="cap">안심번호는 실제 휴대폰 번호 대신 표시되는 대표번호입니다.</p></div>' + sheetX() + '</div>' +
      '<ol class="steps vertical">' +
      '<li><span class="n">1</span><div><b>스티커에 번호를 인쇄할 때</b><p>전화번호를 병기한다면 실제 번호 대신 050 안심번호를 넣으세요. 통신사 안심번호 서비스나 050 대표번호 서비스에 가입하면 됩니다.</p></div></li>' +
      '<li><span class="n">2</span><div><b>발신번호로 쓸 때</b><p>이동 요청 문자·알림톡의 발신번호를 050으로 두면 차주 개인번호가 노출되지 않습니다(사업자 발신번호 등록 필요).</p></div></li>' +
      '<li><span class="n">3</span><div><b>QR 서비스에서는</b><p>애초에 번호를 노출하지 않으므로 안심번호가 없어도 안전합니다.</p></div></li>' +
      '</ol>' +
      '<div class="notice mt-12">050 서비스는 통신사·대행사별 요금과 개통 조건이 다릅니다. 개통 전 견적을 확인하세요.</div>');
  }

  function sheetPrivacy() {
    sheet('<div class="sheet-head"><div><h2>개인정보 처리 안내</h2></div>' + sheetX() + '</div>' +
      '<div class="terms on">' +
      esc('수집 항목: 이름, 차량번호, 휴대폰번호, 우편 수령 주소(무료 스티커 신청 시), 가입 보험사\n이용 목적: 안심주차 QR 발급·운영, 무료 실물 스티커 우편 발송, 이동 요청 알림, 보험 비교견적 상담\n보유 기간: QR 서비스 해지 시까지 / 우편 발송 정보는 발송 완료 후 1년 / 상담 종료 후 1년\n제3자 제공: QR 운영 대행, 우편 발송 대행(발송 목적), 제휴 보험대리점(상담 목적)\n위탁: 서버 운영(자체 서버)\n\n이용자는 언제든지 조회·정정·삭제·처리정지를 요청할 수 있고, 동의를 거부하면 QR 발급·상담이 제한됩니다.') +
      '</div><button class="btn ghost" data-act="close">닫기</button>');
  }

  /* 라이트박스 */
  function openImg(src, title) {
    var lb = $('lightbox');
    $('lbTitle').textContent = title || '미리보기';
    $('lbImg').src = src;
    $('lbDl').setAttribute('href', src);
    lb.classList.add('on');
  }
  function closeImg() { $('lightbox').classList.remove('on'); }

  /* ───────────── 렌더 ───────────── */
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
        var w = slides.firstElementChild.offsetWidth + 11;
        var i = Math.round(slides.scrollLeft / w);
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
    if (!DB.cars.DEMO01) {
      DB.cars.DEMO01 = { code: 'DEMO01', plate: '12가 3456', phone: '01000000000',
        insurer: '삼성화재', status: 'parked', wear: {}, demo: true };
      save();
    }
    parseRoute();
    // 체험용 코드(DEMO01)는 누구나 차주 화면까지 볼 수 있게 (데모 전용)
    if (S.code === 'DEMO01' && !DB.owner.DEMO01) { DB.owner.DEMO01 = 'demo-owner'; save(); }
    discover().then(function () { flushLeads(); });
    if (S.code) {
      getCar(S.code).then(function (c) {
        S.car = c; render();
        if (c && isOwner(c.code)) pullInbox();
        else if (c && S.view === 'driver') pollLogin(c.code);
      });
    }
    render();
  }

  var loginTimer = null;
  function pollLogin(code) {
    if (loginTimer) return;
    var tick = function () {
      var reqs = DB.loginReq || {};
      if (!reqs[code] || !reqs[code].id) return;
      apiCall('GET', '/park/api/login-status?id=' + encodeURIComponent(reqs[code].id)).then(function (r) {
        if (r.ok && r.data && r.data.status === 'approved' && r.data.token) {
          DB.owner[code] = r.data.token;
          delete DB.loginReq[code]; delete (DB.pending || {})[code]; save();
          toast('차주 인증이 승인되었습니다');
          clearInterval(loginTimer); loginTimer = null;
          render();
        } else if (r.ok && r.data && r.data.status === 'denied') {
          delete DB.loginReq[code]; save();
          toast('인증이 거절되었습니다');
          clearInterval(loginTimer); loginTimer = null;
          render();
        }
      });
    };
    tick();
    loginTimer = setInterval(tick, 4000);
    setTimeout(function () { if (loginTimer) { clearInterval(loginTimer); loginTimer = null; } }, 180000);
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
    return '<div class="notice"><b>새 기기 로그인 요청</b><br>' +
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
    var rec = { id: rnd(10).toLowerCase(), code: c.code, type: type, msg: q.msg, at: Date.now(), status: 'sent', by: 'visitor' };
    DB.req.push(rec); DB.mine.push({ code: c.code, at: rec.at }); save();
    apiCall('POST', '/park/api/request', body).then(function (r) {
      if (r.ok && r.data && r.data.id) { rec.id = r.data.id; save(); }
    });
    if (navigator.vibrate) navigator.vibrate(30);
    sheet('<div style="text-align:center;padding-top:8px">' +
      '<div style="width:64px;height:64px;border-radius:50%;background:var(--mint-l);color:var(--mint-d);display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:30px">' + ic('check') + '</div></div>' +
      '<h2 style="margin-bottom:8px">요청을 보냈습니다</h2>' +
      '<p class="cap" style="text-align:center">' + esc(q.msg) + '<br>차주가 확인하면 답장이 도착합니다.</p>' +
      '<div class="okbox mt-14" style="text-align:left">' + ic('lock') + ' 번호는 차주에게도 표시되지 않습니다.</div>' +
      '<button class="btn primary" data-act="close">확인</button></div>');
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
    var ownerName = $('rName').value.trim();
    var addr = $('rAddr').value.trim().replace(/\s+/g, ' ');
    var ok = $('agree_register').checked;
    if (!/^\d{2,3}[가-힣]\d{4}$/.test(plate.replace(/\s/g, ''))) return toast('차량번호를 확인해 주세요');
    if (phone.length < 10) return toast('연락처를 확인해 주세요');
    if (ownerName.length < 2) return toast('이름을 입력해 주세요');
    if (addr.length < 5) return toast('우편 수령 주소를 입력해 주세요');
    if (!ins) return toast('가입 보험사를 선택해 주세요');
    if (!ok) return toast('[필수] 동의에 체크해 주세요');
    var code = rnd(6), token = tok();
    var car = { code: code, plate: plate, phone: phone, insurer: ins, status: 'parked', createdAt: Date.now(), wear: {} };
    DB.cars[code] = car; DB.owner[code] = token; save();
    DB.leads = DB.leads || [];
    var regLead = { id: rnd(10).toLowerCase(), kind: 'register', code: code, token: token, plate: plate, phone: phone,
      owner_name: ownerName, address: addr, insurer: ins, post: 1, at: Date.now(), sent: false };
    DB.leads.push(regLead); save();
    apiCall('POST', '/park/api/register', regLead).then(function (r) { if (r.ok) { regLead.sent = true; save(); } });
    closeSheet(); S.view = 'driver'; S.code = code; S.car = car;
    history.replaceState(null, '', location.pathname + '?d=' + code);
    render();
    sheet('<div style="text-align:center;padding-top:8px">' +
      '<div style="width:64px;height:64px;border-radius:50%;background:var(--blue-l);color:var(--blue-d);display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:30px">' + ic('qr') + '</div></div>' +
      '<h2 style="margin-bottom:6px">QR이 만들어졌습니다</h2>' +
      '<p class="cap" style="text-align:center">방문자에게 이 QR을 보여주세요.</p>' +
      '<div style="display:inline-block;padding:12px;border:1px solid var(--line);border-radius:16px;width:168px;margin:6px 0 4px">' + qrSvg(visitorUrl(code)) + '</div>' +
      '<p class="cap-sm center">' + esc(visitorUrl(code)) + '</p>' +
      '<div class="okbox mt-12" style="text-align:left">' + ic('gift') + ' <b>' + esc(ownerName) + '</b> 님, 무료 실물 QR 스티커 우편 발송 신청이 접수되었습니다.<br>' + esc(addr) + '<br>제작 후 순차적으로 발송됩니다.</div>' +
      '<div class="okbox" style="text-align:left">이 기기는 차주 폰으로 기억됩니다. 다음부터는 <b>홈 화면 아이콘</b>으로 바로 열립니다.</div>' +
      '<button class="btn primary" data-act="copy" data-text="' + esc(visitorUrl(code)) + '">' + ic('copy') + '방문자 링크 복사</button>' +
      '<button class="btn ghost mt-8" data-act="sticker-info">스티커 발주 사양 보기</button></div>');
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
    sheet('<div style="text-align:center;padding-top:8px">' +
      '<div style="width:64px;height:64px;border-radius:50%;background:var(--mint-l);color:var(--mint-d);display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:30px">' + ic('check') + '</div></div>' +
      '<h2 style="margin-bottom:6px">신청이 접수되었습니다</h2>' +
      '<p class="cap" style="text-align:center">' + esc(name) + ' 님 · ' + esc(type) + '보험 비교<br>담당자가 확인 후 연락드립니다.</p>' +
      (S.api ? '<div class="okbox mt-12" style="text-align:left">영업일 기준 1~2일 내 연락드려요. 급하시면 소통 탭에서 1:1 상담을 남겨 주세요.</div>'
        : '<div class="notice mt-12" style="text-align:left">지금은 서버 연결 전이라 <b>이 기기에 저장</b>되었습니다. 서버가 연결되면 자동으로 전송됩니다.</div>') +
      '<button class="btn primary" data-act="close">확인</button></div>');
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
    sheet('<div style="text-align:center;padding-top:8px">' +
      '<div style="width:64px;height:64px;border-radius:50%;background:var(--mint-l);color:var(--mint-d);display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:30px">' + ic('check') + '</div></div>' +
      '<h2 style="margin-bottom:6px">상담을 남겼습니다</h2>' +
      '<p class="cap" style="text-align:center">확인 후 순서대로 연락드립니다.</p>' +
      '<button class="btn primary mt-12" data-act="close">확인</button></div>');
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
    sheet('<div style="text-align:center;padding-top:8px">' +
      '<div style="width:64px;height:64px;border-radius:50%;background:var(--amber-l);color:#B54708;display:grid;place-items:center;margin:0 auto 14px">' +
      '<div style="width:30px">' + ic('gift') + '</div></div>' +
      '<h2 style="margin-bottom:6px">선물 링크를 만들었습니다</h2>' +
      '<p class="cap" style="text-align:center">' + esc(n) + ' 님께 아래 링크를 보내면 QR을 만들 수 있어요.</p>' +
      '<div class="copyline"><input value="' + esc(link) + '" readonly><button data-act="copy" data-text="' + esc(link) + '">복사</button></div>' +
      '<div class="notice mt-12" style="text-align:left">문자 자동 발송은 아직 꺼져 있습니다. 링크를 복사해 직접 보내시거나 담당자에게 발송을 요청하세요.</div>' +
      '<button class="btn primary" data-act="close">확인</button></div>');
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
        history.replaceState(null, '', location.pathname); render(); window.scrollTo(0, 0); break;
      case 'menu':
        sheet('<div class="sheet-head"><div><h2>안심주차</h2><p class="cap">번호 노출 없이 안전하게 연락받는 주차 QR 서비스</p></div>' + sheetX() + '</div>' +
          '<button class="btn ghost" data-act="open-register">' + ic('qr') + '무료 QR 만들기</button>' +
          '<button class="btn ghost mt-8" data-act="open-quote">' + ic('doc') + '비교견적 신청</button>' +
          '<button class="btn ghost mt-8" data-act="guide-notify">' + ic('bell') + '알림 설정</button>' +
          '<button class="btn ghost mt-8" data-act="guide-privacy">' + ic('lock') + '개인정보 안내</button>');
        break;
      case 'quick': sendRequest(el.getAttribute('data-type')); break;
      case 'reply': reply(el.getAttribute('data-id'), el.getAttribute('data-msg')); break;
      case 'status': setStatus(el.getAttribute('data-status')); break;
      case 'open-quote': sheetQuote(ownCar() ? { phone: ownCar().phone } : {}); break;
      case 'open-register': sheetRegister(); break;
      case 'open-gift': sheetGift(); break;
      case 'open-inquiry': sheetInquiry(); break;
      case 'open-insurer': sheetInsurer(); break;
      case 'open-claim': location.href = CLAIM; break;
      case 'open-driver-input':
        sheet('<div class="sheet-head"><div><h2>차주용 링크 열기</h2><p class="cap">차주용 링크(/d/코드)를 붙여넣으세요.</p></div>' + sheetX() + '</div>' +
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
      case 'open-img': openImg(el.getAttribute('data-src'), el.getAttribute('data-title')); break;
      case 'close-img': closeImg(); break;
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
        var lid = el.getAttribute('data-id'), ok2 = el.getAttribute('data-ok') === '1';
        var cc2 = S.car || ownCar(); if (!cc2) return;
        apiCall('POST', '/park/api/login-approve', { code: cc2.code, token: DB.owner[cc2.code] || '', id: lid, approve: ok2 });
        if (DB.logins && DB.logins[cc2.code]) DB.logins[cc2.code] = DB.logins[cc2.code].filter(function (x) { return x.id !== lid; });
        save(); toast(ok2 ? '승인했습니다' : '거절했습니다'); render(); break;
      case 'login-request':
        if (!S.car) return;
        DB.pending = DB.pending || {}; DB.pending[S.car.code] = Date.now();
        DB.loginReq = DB.loginReq || {};
        DB.loginReq[S.car.code] = { at: Date.now() }; save();
        apiCall('POST', '/park/api/login', { code: S.car.code, phone: '' }).then(function (r) {
          if (r.ok && r.data && r.data.id) { DB.loginReq[S.car.code].id = r.data.id; save(); }
        });
        toast('인증 요청을 보냈습니다'); render(); pollLogin(S.car.code); break;
      case 'demo':
        var dcode = 'DEMO01';
        DB.cars[dcode] = DB.cars[dcode] || { code: dcode, plate: '12가 3456', phone: '01000000000', insurer: '삼성화재', status: 'parked', wear: {} };
        save(); location.href = SITE + '?q=' + dcode; break;
      case 'demo-driver':
        var ddc = 'DEMO01';
        DB.cars[ddc] = DB.cars[ddc] || { code: ddc, plate: '12가 3456', phone: '01000000000', insurer: '삼성화재', status: 'parked', wear: {}, demo: true };
        if (!DB.owner[ddc]) DB.owner[ddc] = 'demo-owner';
        save(); location.href = SITE + '?d=' + ddc; break;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'chatIn') { e.preventDefault(); sendChat(e.target.value); }
    if (e.key === 'Escape') { closeSheet(); closeImg(); }
  });
  document.addEventListener('click', function (e) {
    if (e.target && (e.target.id === 'sheetBg')) closeSheet();
    if (e.target && e.target.id === 'lightbox') closeImg();
  });

  /* 시작 */
  document.addEventListener('DOMContentLoaded', function () {
    boot();
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () { });
    }
  });
})();
