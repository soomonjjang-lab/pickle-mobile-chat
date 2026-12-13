/* 안심주차 — 단일 심플 앱 (2026-12-07 · 5번 · A안 0원 우선 개편)
   · QR 하나로 상태가 갈립니다
       미등록 QR  → 차주 등록 화면 (스티커 코드 그대로 등록)
       등록된 QR  → 방문자 연락 화면 (원탭 이동요청 · 웹푸시/문자 알림)
       내 QR      → 차주 전용 화면 (받은 요청 · 웹푸시 · 내 차 정보)
   · 프리인쇄 시리얼 v1: DD + 난수 5 + 체크섬 1 = 8자 (ALPHABET 31자)
   · 서버: /park/api/* (pams-relay/park_routes.py) — 없거나 끊기면 기기 저장 + 재전송 */
(function () {
  'use strict';

  var DEFAULT_API = 'https://desktop-hl66d9o.tail092813.ts.net:8443';  /* 2026-12-13 고정 펑션(relay 8765) */
  var SHORT = 'https://b.ddudun.kr';
  var VERSION = '2026-12-07.6';

  /* ───────── 시리얼 v1 (4번 확정) ───────── */
  var ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   /* 0·1·I·O·L 제외 31자 */
  var RE_SERIAL = /^DD[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;
  function normCode(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/[\s-]/g, ''); }
  function isValidParkSerial(code) {
    var c = normCode(code);
    if (!RE_SERIAL.test(c)) return false;
    var sum = 0;
    for (var i = 0; i < 7; i++) {
      var idx = ALPHABET.indexOf(c.charAt(i));
      if (idx < 0) return false;
      sum += idx * (i + 1);
    }
    return c.charAt(7) === ALPHABET.charAt(sum % 31);
  }
  function randChars(n) {
    var buf = new Uint8Array(n);
    if (crypto.getRandomValues) crypto.getRandomValues(buf);
    else for (var j = 0; j < n; j++) buf[j] = Math.floor(Math.random() * 256);
    var s = '';
    for (var i = 0; i < n; i++) s += ALPHABET.charAt(buf[i] % ALPHABET.length);
    return s;
  }
  function newSerial() {
    var c = 'DD' + randChars(5), sum = 0;
    for (var i = 0; i < 7; i++) sum += ALPHABET.indexOf(c.charAt(i)) * (i + 1);
    return c + ALPHABET.charAt(sum % 31);          /* 8자 */
  }

  var INSURERS = [
    ['삼성화재', '1588-5114'], ['현대해상', '1588-5656'], ['KB손해보험', '1544-0114'],
    ['DB손해보험', '1588-0100'], ['메리츠화재', '1566-7711'], ['한화손해보험', '1566-8000'],
    ['롯데손해보험', '1588-3344'], ['흥국화재', '1688-1688'], ['MG손해보험', '1588-5959'],
    ['캐롯손해보험', '1566-0300'], ['하나손해보험', '1566-3000'], ['농협손해보험', '1644-9000'],
    ['AXA손해보험', '1566-1566'], ['AIG손해보험', '1544-2792']
  ];

  /* 차종 — 키는 서버·이미지 파일명과 같게 */
  var CAR_TYPES = [
    { k: 'compact', t: '경차' },
    { k: 'sedan', t: '세단' },
    { k: 'suv', t: 'SUV' },
    { k: 'rv', t: 'RV·승합' },
    { k: 'van', t: '밴' },
    { k: 'ev', t: '전기차' },
    { k: 'coupe', t: '쿠페' },
    { k: 'truck', t: '트럭·상용' }
  ];
  /* 서버가 예전 키를 보내와도 표준 키로 맞춘다 */
  var CAR_ALIAS = { minivan: 'rv', mpv: 'rv', import: 'coupe', luxury: 'coupe', wagon: 'sedan', hatchback: 'compact' };
  var CAR_IMG = {};            /* 필요하면 차종 키 → 실제 파일명 별칭 */
  function carTypeKey(k) {
    k = String(k || '').toLowerCase();
    if (CAR_ALIAS[k]) k = CAR_ALIAS[k];
    for (var i = 0; i < CAR_TYPES.length; i++) if (CAR_TYPES[i].k === k) return k;
    return 'sedan';
  }
  function carTypeLabel(k) {
    k = carTypeKey(k);
    for (var i = 0; i < CAR_TYPES.length; i++) if (CAR_TYPES[i].k === k) return CAR_TYPES[i].t;
    return '세단';
  }
  function carImg(k) { k = carTypeKey(k); return 'img/cars/' + (CAR_IMG[k] || (k + '.png')); }
  function carImgTag(k, cls) {
    return '<img class="' + (cls || '') + '" src="' + carImg(k) + '" alt="' + esc(carTypeLabel(k)) +
      ' 차종 대표 이미지" loading="lazy" onerror="this.onerror=null;this.src=\'img/visitor-car.jpg\'">';
  }

  /* 원터치 정형 연락 (이동 요청이 기본) */
  var CONTACTS = [
    { k: 'move', ic: 'car', cls: '', t: '잠시 이동 부탁', s: '출차·이동이 필요해요',
      type: 'move', msg: '잠시 차량을 이동해 주세요. 출차·이동이 필요합니다.' },
    { k: 'scratch', ic: 'info', cls: 'amber', t: '접촉·스크래치 알림', s: '차량에 흠집이나 접촉이 있어요',
      type: 'note', msg: '차량에 접촉·스크래치 흔적이 있어 안내드립니다. 확인 부탁드립니다.' },
    { k: 'etc', ic: 'chat', cls: 'mint', t: '기타 문의', s: '차주에게 직접 메시지 보내기',
      type: 'note', msg: '' }
  ];

  var FAQ = [
    { k: ['사고', '접수', '추돌'], a: '사고 시 순서\n1) 비상등·삼각대, 가드레일 밖으로 대피\n2) 119(인명) / 112(분쟁)\n3) 상대 차량 번호·보험사, 현장·파손 사진\n4) 내 보험사 사고접수(24시간)\n\n과실비율·보상 금액은 현장 상황과 보험사 심사로 달라 단정하지 않습니다.' },
    { k: ['청구', '서류', '보험금'], a: '자동차보험 보험금 청구 서류는 보험사마다 조금씩 다릅니다.\n· 필요서류는 보험사 앱/홈페이지에서 확인\n· 진단서·견적서·사고사실확인원이 필요한 경우가 있어요.\n· 간편 청구: b.ddudun.kr/claim 에서 청구서를 자동 작성해 팩스로 보낼 수 있습니다.' },
    { k: ['긴급', '출동', '견인', '배터리', '펑크'], a: '24시간 긴급출동은 가입 보험사 콜센터로 접수합니다.\n삼성화재 1588-5114 · 현대해상 1588-5656 · KB 1544-0114 · DB 1588-0100\n\n견인 거리·횟수, 배터리 충전은 가입 특약에 따라 다릅니다.' },
    { k: ['비교', '견적', '다이렉트', '갱신'], a: '자동차보험은 만기 전 갱신 견적으로 보험료 차이를 확인할 수 있어요.\n이름·연락처·차량명만 남기면 담당 설계사가 비교견적을 안내합니다.' },
    { k: ['QR', '큐알', '스티커'], a: '안심주차 QR 사용법\n1) QR을 찍어 차주 정보 등록\n2) 등록되면 그 QR이 내 차 전용 QR이 됩니다\n3) 방문자는 원탭으로 이동 요청(번호 노출 없음)\n4) 차주는 알림을 받고 원터치로 답장' },
    { k: ['번호', '전화', '연락처'], a: '안심주차는 차주 휴대폰 번호를 방문자에게 노출하지 않습니다. 방문자는 버튼 한 번으로 알림을 보내고, 차주가 원터치로 답장합니다.' },
    { k: ['개인정보', '동의'], a: '이름·연락처·차량명은 QR 발급·운영 목적으로만 수집하고 안내한 보유기간 후 파기합니다. 동의를 거부하면 QR 등록이 제한됩니다.' }
  ];
  var DISCLAIMER = '※ 과실비율·보상 금액은 단정하지 않습니다. 정확한 판단은 보험사 심사가 필요합니다.';

  /* ───────── 저장소 ───────── */
  var LSKEY = 'park.v2';
  function load() { try { return JSON.parse(localStorage.getItem(LSKEY)) || {}; } catch (e) { return {}; } }
  var DB = load();
  DB.cars = DB.cars || {}; DB.owner = DB.owner || {}; DB.req = DB.req || [];
  DB.chat = DB.chat || []; DB.out = DB.out || [];
  DB.del = DB.del || [];   /* 서버 삭제 대기 — {code, id, all, at, n} (삭제한 요청은 목록에서 계속 숨김) */
  function save() { try { localStorage.setItem(LSKEY, JSON.stringify(DB)); } catch (e) {} }

  var S = { code: null, car: null, loading: false, offline: false, api: null, apiTried: false, preview: false, carType: 'sedan', side: '' };  /* side: 'q' 앞면(방문자) · 'd' 뒷면(운전석) */
  var PREVIEW_CAR = { code: 'DD7K3M9Z', plate: '12가 3456', insurer: '', status: 'parked', carType: 'sedan', name: '홍길동' };

  /* ───────── 유틸 ───────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rnd(n) {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    var buf = new Uint8Array(n);
    if (crypto.getRandomValues) crypto.getRandomValues(buf);
    else for (var j = 0; j < n; j++) buf[j] = Math.random() * 256;
    for (var i = 0; i < n; i++) s += a[buf[i] % a.length];
    return s;
  }
  function tok() {
    var b = new Uint8Array(24);
    if (crypto.getRandomValues) crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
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
  function apiErrMsg(d, fallback) {
    d = d || {};
    var map = {
      code_taken: '이 QR은 다른 차주가 먼저 등록했어요.',
      plate_taken: '이 차량번호는 이미 다른 QR에 등록되어 있어요.',
      duplicate_plate: '이 차량번호는 이미 다른 QR에 등록되어 있어요.',
      bad_serial: 'QR 코드 형식이 올바르지 않아요.',
      not_issued: '아직 발급되지 않은 QR 코드예요.',
      no_match: '입력한 정보가 등록 정보와 일치하지 않아요.',
      bad_pin: 'PIN 4자리가 맞지 않아요.',
      bad_input: '입력한 정보를 다시 확인해 주세요.',
      unregistered: '아직 차주 등록 전인 QR이에요.',
      not_owner: '차주 본인 확인이 필요해요.'
    };
    return map[d.error] || d.message || fallback || '잠시 후 다시 시도해 주세요';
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
      return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } catch (e) { return '<div style="font-size:9px;padding:6px">QR</div>'; }
  }
  function visitorUrl(code) { return SHORT + '/q/' + code; }
  function normPlate(v) { return String(v || '').replace(/[\s\-]/g, '').toUpperCase(); }

  /* ───────── API ───────── */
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
  var discoverP = null;
  function discover(force) {
    if (S.api && !force) return Promise.resolve(S.api);
    if (discoverP && !force) return discoverP;
    discoverP = bases().reduce(function (p, base) {
      return p.then(function (found) {
        if (found) return found;
        return fetch(base + '/park/api/health', { cache: 'no-store', mode: 'cors' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { if (j && j.ok) { setBase(base); return base; } return null; })
          .catch(function () { return null; });
      });
    }, Promise.resolve(null)).then(function (found) {
      if (!found) discoverP = null;
      return found;
    });
    return discoverP;
  }
  function apiCall(method, path, body, timeout) {
    return discover().then(function (base) {
      if (!base) return { ok: false, offline: true };
      var ctl = new AbortController();
      var tm = setTimeout(function () { ctl.abort(); }, timeout || 9000);
      var opt = { method: method, cache: 'no-store', signal: ctl.signal, headers: {} };
      if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
      return fetch(base + path, opt).then(function (r) {
        clearTimeout(tm);
        return r.json().catch(function () { return {}; }).then(function (j) {
          return { ok: r.ok && j && j.ok !== false, data: j || {}, status: r.status };
        });
      }).catch(function () { clearTimeout(tm); return { ok: false, offline: true }; });
    });
  }
  function pushOut(path, body) {
    var item = { path: path, body: body, at: Date.now() };
    DB.out.push(item); save();
    apiCall('POST', path, body).then(function (r) {
      if (r.ok) dropOut(item);
      else if (r.status && r.status >= 400 && r.status < 500 && r.status !== 429) dropOut(item);
    });
  }
  function dropOut(item) { DB.out = DB.out.filter(function (x) { return x !== item; }); save(); }
  function flushOut() {
    if (!DB.out.length) return;
    DB.out.slice(0, 20).forEach(function (it) {
      apiCall('POST', it.path, it.body).then(function (r) { if (r.ok) dropOut(it); });
    });
  }

  /* ───────── 라우팅 (모두 같은 앱) ───────── */
  function parseRoute() {
    var p = location.pathname.replace(/\/+$/, '');
    var q = new URLSearchParams(location.search);
    var m = p.match(/\/(?:park\/)?(?:q|d)\/([A-Za-z0-9]{4,16})$/);
    var h = (location.hash || '').replace(/^#\/?/, '');
    var hm = h.match(/^(?:q|d)\/([A-Za-z0-9]{4,16})$/);
    var c = q.get('code') || q.get('q') || q.get('d');
    S.side = '';
    if (c && /^[A-Za-z0-9]{4,16}$/.test(normCode(c))) { S.code = normCode(c); S.side = q.get('d') ? 'd' : 'q'; }
    else if (m) { S.code = normCode(m[1]); S.side = /\/d\//.test(m[0]) ? 'd' : 'q'; }
    else if (hm) { S.code = normCode(hm[1]); S.side = /^d\//.test(hm[0]) ? 'd' : 'q'; }
    else S.code = null;
    if (q.get('api')) setBase(q.get('api'));
  }
  function isOwner(code) { return !!(code && DB.owner[code]); }
  function ownCar() {
    var codes = Object.keys(DB.owner);
    for (var i = 0; i < codes.length; i++) if (DB.cars[codes[i]]) return DB.cars[codes[i]];
    return null;
  }
  function reqOf(code) {
    return DB.req.filter(function (r) { return r.code === code && !delJobOf(code, r); })
      .sort(function (a, b) { return b.at - a.at; });
  }
  /* 이 요청이 삭제 대기(서버 미반영 포함)면 그 job 을 돌려준다 — 목록에서 숨길 기준 */
  function delJobOf(code, r) {
    for (var i = 0; i < DB.del.length; i++) {
      var d = DB.del[i];
      if (d.code !== code) continue;
      if (d.all ? r.at <= d.at : (d.id && d.id === r.id)) return d;
    }
    return null;
  }

  /* ───────── 아이콘 ───────── */
  var I = {
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 20 5.6v7.1c0 4.9-3.4 8.6-8 10.3-4.6-1.7-8-5.4-8-10.3V5.6z"/><path d="m8.8 12.1 2.3 2.3 4.3-4.6"/></svg>',
    car: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16.2V12l1.8-4.3A2 2 0 0 1 7.6 6.4h8.8a2 2 0 0 1 1.8 1.3L20 12v4.2"/><path d="M4 12h16"/><path d="M6.5 7.1h11"/><circle cx="7.4" cy="16.9" r="1.7"/><circle cx="16.6" cy="16.9" r="1.7"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 16.6V11a5.8 5.8 0 1 1 11.6 0v5.6l1.6 2.1H4.6z"/><path d="M10 20.2a2.1 2.1 0 0 0 4 0"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 12.2c0 4.2-3.8 7.6-8.4 7.6-1 0-2-.2-2.9-.5L4 21l1.5-3.7a7.1 7.1 0 0 1-2-4.9C3.5 8 7.3 4.6 12 4.6s8.4 3.4 8.4 7.6z"/><path d="M8.6 10.6h6.8M8.6 13.8h4.4"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5.2 3.6h3.4l1.7 4.3-2.2 1.5a12.4 12.4 0 0 0 5.5 5.5l1.5-2.2 4.3 1.7v3.4a2.4 2.4 0 0 1-2.6 2.4C9.4 19.8 4.2 14.6 3.8 6.2A2.4 2.4 0 0 1 5.2 3.6z"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="14.2" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="3.2" y="14.2" width="6.6" height="6.6" rx="1.4"/><path d="M14.2 14.4h2.6v2.6h-2.6zM18.6 18.4h2.2v2.2h-2.2zM14.2 20.6h2.2M10.6 10.6h2.8"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 2.8h7.6l4.2 4.2v14.2H6.2z"/><path d="M13.6 2.8v4.4h4.4M9.2 12.2h5.6M9.2 15.8h5.6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.4 5.6 6.4 6.4-6.4 6.4"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.6 4.6 4.6L19 7"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 10.9v5.1"/><circle cx="12" cy="8" r="1.05" fill="currentColor" stroke="none"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8.6" y="8.6" width="11.8" height="11.8" rx="2.4"/><path d="M15.4 5.6H6.2a2 2 0 0 0-2 2v9.2"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 3.6 10.6 13.4"/><path d="M20.4 3.6 14 20.4l-3.4-7L3.6 10z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 6.8h14.8"/><path d="M9.6 6.8V4.9a1.6 1.6 0 0 1 1.6-1.6h1.6a1.6 1.6 0 0 1 1.6 1.6v1.9"/><path d="M6.6 6.8l.9 12.4a1.8 1.8 0 0 0 1.8 1.7h5.4a1.8 1.8 0 0 0 1.8-1.7l.9-12.4"/><path d="M10.4 10.6v6.4M13.6 10.6v6.4"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.6" y="10.2" width="14.8" height="10.2" rx="2.6"/><path d="M8.2 10.2V7.8a3.8 3.8 0 0 1 7.6 0v2.4"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3.4 1.9 4.9 4.9 1.9-4.9 1.9-1.9 4.9-1.9-4.9L5.2 10.2l4.9-1.9z"/><path d="M18.4 16.4l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>'
  };
  function ic(n) { return I[n] || I.info; }

  /* ───────── 화면 조각 ───────── */
  function header() {
    var sub = '번호 노출 없이 주차 연락';
    if (S.preview && S.car) {
      sub = plateFmt(S.car.plate) + ' · 미리보기';
    } else if (S.code) {
      if (S.car) sub = plateFmt(S.car.plate) + ' · ' + carTypeLabel(S.car.carType);
      else if (S.loading) sub = '차량 정보 확인 중';
      else if (S.offline) sub = '서버 연결 확인 중';
      else if (isValidParkSerial(S.code)) sub = '차주 등록 전 · ' + S.code;
      else sub = 'QR 코드 확인 필요';
    }
    return '<header class="topbar"><div class="mark">' + ic('shield') + '</div>' +
      '<div class="brand"><h1>안심주차</h1><p>' + esc(sub) + '</p></div></header>';
  }
  function footer() {
    return '<div class="footer"><p class="tiny">안심주차 v' + VERSION + ' · 뚜둔랩스 · ' +
      '<button data-act="open-privacy">개인정보 안내</button></p></div>';
  }
  function skeleton() {
    return '<div class="card skel-card"><div class="skel" style="height:150px;border-radius:16px;margin-bottom:14px"></div>' +
      '<div class="skel" style="height:22px;width:70%;margin-bottom:10px"></div>' +
      '<div class="skel" style="height:14px;width:90%"></div></div>';
  }
  function shot(src, alt, plate) {
    return '<div class="shot"><img src="' + src + '" alt="' + esc(alt) + '" width="1200" height="800" fetchpriority="high">' +
      '<span class="veil"></span>' +
      '<span class="chip-live"><i></i>주차 중 · 연락 가능</span>' +
      (plate ? '<span class="chip-plate">' + esc(plateFmt(plate)) + '</span>' : '') + '</div>';
  }
  var AGREE_TXT = {
    register: '· 수집·이용 항목: 차량번호, 휴대폰번호, 이름, 차종, 우편주소(선택), 가입 보험사(선택)\n· 이용 목적: 안심주차 QR 발급·운영, 이동 요청 알림, 실물 스티커 우편 발송\n· 보유 기간: QR 서비스 해지 시까지\n· 제3자 제공: QR 운영 대행, 제휴 보험대리점(보험 상담 목적)\n· 동의를 거부할 수 있으며, 이 경우 QR 등록이 제한됩니다.',
    quote: '· 수집·이용 항목: 성명, 휴대폰번호, 차량명\n· 이용 목적: 자동차·운전자보험 비교견적 및 상담\n· 보유 기간: 상담 종료 후 1년\n· 제3자 제공: 보험회사 및 제휴 보험대리점(상담·견적 목적), 제공 항목은 위와 같음\n· 동의를 거부할 수 있으며, 이 경우 비교견적 상담이 제한됩니다.',
    inquiry: '· 수집·이용 항목: 성명, 휴대폰번호, 문의내용\n· 이용 목적: 보험·견적·보험금 상담\n· 보유 기간: 상담 종료 후 1년\n· 제3자 제공: 제휴 보험대리점(상담 목적)\n· 동의를 거부할 수 있으며, 이 경우 상담이 제한됩니다.'
  };
  function agreeBox(kind) {
    return '<div class="agree"><input type="checkbox" id="agree_' + kind + '">' +
      '<p><b>[필수] 개인정보 수집·이용 및 제3자 제공 동의</b><br>' +
      (kind === 'register' ? '차량번호·연락처·이름·차종을 QR 발급·운영 목적으로 수집합니다.'
        : kind === 'quote' ? '성명·휴대폰번호·차량명을 비교견적 상담 목적으로 수집합니다.'
          : '성명·휴대폰번호·문의내용을 상담 목적으로 수집합니다.') +
      ' <button type="button" class="link" data-act="terms" data-kind="' + kind + '">자세히 보기</button></p></div>' +
      '<div class="terms" id="terms_' + kind + '" hidden>' + esc(AGREE_TXT[kind] || AGREE_TXT.quote) + '</div>';
  }

  /* ───────── 24시 긴급출동 · 비교견적 (모든 화면 공통) ───────── */
  function emergencyCard() {
    var mine = ownCar();
    var ins = DB.insurer || (S.car && S.car.insurer) || (mine && mine.insurer) || '';
    return '<section class="card" id="emCard" style="scroll-margin-top:70px">' +
      '<div class="block-head"><span class="bi">' + ic('phone') + '</span>' +
      '<div class="grow"><b class="h-card" style="font-size:15px">내 보험사 확인하기</b>' +
      '<p class="cap-sm" style="margin-top:2px">24시 긴급출동 — 사고·고장·배터리·타이어</p></div></div>' +
      '<div class="field" style="margin-bottom:10px"><select id="emIns" data-sel="insurer" aria-label="내 보험사">' +
      '<option value="">보험사를 선택하세요</option>' +
      INSURERS.map(function (x) { return '<option' + (x[0] === ins ? ' selected' : '') + '>' + x[0] + '</option>'; }).join('') +
      '</select></div>' +
      '<div id="emBtn">' + emergencyBtn(ins) + '</div>' +
      '<p class="tiny mt-8">견인 거리·횟수, 배터리 충전은 가입 특약에 따라 다릅니다.</p></section>';
  }
  function emergencyBtn(ins) {
    var tel = insurerTel(ins);
    if (!tel) return '<button class="btn ghost" data-act="need-insurer">보험사를 고르면 전화번호가 나와요</button>';
    return '<button class="btn mint" data-act="call" data-tel="' + tel + '">' + ic('phone') +
      '<span>' + esc(ins) + ' ' + tel + '</span></button>';
  }
  function quoteCard() {
    var mine = ownCar();
    return '<section class="card" id="quoteCard" style="scroll-margin-top:70px">' +
      '<div class="block-head"><span class="bi blue">' + ic('doc') + '</span>' +
      '<div class="grow"><b class="h-card" style="font-size:15px">자동차보험 다이렉트 비교견적</b>' +
      '<p class="cap-sm" style="margin-top:2px">이름·연락처·차량명만 남기면 담당자가 비교해 드려요</p></div></div>' +
      '<div class="field"><input id="qName" placeholder="이름" autocomplete="name" maxlength="20"></div>' +
      '<div class="field"><input id="qPhone" inputmode="tel" placeholder="연락처 010-0000-0000" value="' + esc(mine ? phoneFmt(mine.phone) : '') + '"></div>' +
      '<div class="field" style="margin-bottom:10px"><input id="qCar" placeholder="차량명 예) 아반떼 CN7 2021" maxlength="40"></div>' +
      agreeBox('quote') +
      '<button class="btn primary" data-act="quote-submit">무료 비교견적 신청</button></section>';
  }

  /* ───────── 차주에게 연락하기 (메인 첫 화면 · 차량번호/QR 코드 조회) ───────── */
  function contactFinder() {
    return '<section class="card navy" id="finder">' +
      '<div class="between"><span class="eyebrow"><i></i>주차된 차주에게 바로</span>' +
      '<span class="tiny" style="color:rgba(255,255,255,.5)">번호 노출 없음</span></div>' +
      '<h2 class="h-hero mt-12" style="font-size:23px">차주에게<br>바로 연락하기</h2>' +
      '<p class="lead">번호판만 알고 있어도 연락할 수 있어요.<br>차량번호나 QR 코드로 찾아 잠시 이동·접촉 알림을 보냅니다.</p>' +
      '<div class="findbox mt-14"><input id="findIn" placeholder="차량번호 예) 12가 3456" autocomplete="off" maxlength="40" enterkeyhint="search" aria-label="차량번호 또는 QR 코드">' +
      '<button data-act="find-submit">차주 찾기</button></div>' +
      '<div id="findRes" class="findres"></div>' +
      '<p class="tiny mt-10" style="color:rgba(255,255,255,.5)">QR 스티커가 있으면 카메라로 찍는 게 가장 빨라요 · 받은 QR 코드를 넣어도 열립니다</p>' +
      '</section>';
  }
  function findNote(html, kind) {
    var el = $('findRes'); if (!el) return;
    el.innerHTML = '<div class="notice' + (kind === 'warn' ? ' warn' : '') + '">' + html + '</div>';
  }
  function previewBtn(label) {
    return '<button class="btn xs white mt-10" data-act="preview">' + ic('car') + (label || '차주 연락 화면 미리보기') + '</button>';
  }
  function findSubmit() {
    var v = ($('findIn').value || '').trim();
    if (!v) { findNote('차량번호나 QR 코드를 넣어 주세요', 'warn'); return; }
    var compact = normPlate(v);
    var m = v.match(/(?:q|d)\/([A-Za-z0-9]{4,16})/);
    var asCode = m ? normCode(m[1])
      : (/^[A-Z0-9]{4,16}$/.test(compact) && !/[가-힣]/.test(compact) ? compact : '');
    if (asCode) { openByCode(asCode, false); return; }
    findPlate(v);
  }
  function findPlate(v) {
    findNote('차량번호 <b>' + esc(plateFmt(v)) + '</b>로 차주를 찾는 중…');
    apiCall('GET', '/park/api/find?plate=' + encodeURIComponent(normPlate(v))).then(function (r) {
      var d = (r && r.data) || {};
      if (r.ok && d.car) {
        var car = d.car;
        DB.cars[car.code] = Object.assign({}, DB.cars[car.code] || {}, car); save();
        S.code = car.code; S.car = car; S.loading = false; S.offline = false; S.preview = false; S.side = '';
        try { history.replaceState(null, '', location.pathname + '?code=' + car.code); } catch (e) {}
        render(); window.scrollTo(0, 0);
        return;
      }
      if (d.error === 'unknown_plate') {
        findNote(ic('info') + ' <b>이 차량은 아직 안심주차 QR이 등록되지 않았어요.</b><br>QR 스티커가 없으면 차주에게 직접 연락해야 합니다.<br>아래에서 연락 화면을 먼저 확인해 보세요.', 'warn');
        $('findRes').innerHTML += previewBtn('차주 연락 화면 미리보기');
        return;
      }
      if (r.offline) {
        findNote(ic('info') + ' 서버 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.', 'warn');
        $('findRes').innerHTML += previewBtn('차주 연락 화면 미리보기');
        return;
      }
      findNote(ic('info') + ' 차량번호로는 지금 찾을 수 없어요.<br>QR 코드를 넣으면 바로 열리고, 아래 미리보기로 연락 화면을 볼 수 있습니다.', 'warn');
      $('findRes').innerHTML += previewBtn('차주 연락 화면 미리보기');
    });
  }
  function openPreview() {
    S.preview = true; S.code = null; S.loading = false; S.offline = false; S.car = PREVIEW_CAR;
    render(); window.scrollTo(0, 0);
  }
  function previewBanner() {
    return '<div class="notice mint" style="display:flex;align-items:center;gap:8px">' + ic('info') +
      '<span class="grow">미리보기 화면입니다 · 실제 차주에게 전송되지 않아요.</span>' +
      '<button class="btn xs ghost" data-act="home" style="min-height:30px;padding:0 10px">나가기</button></div>';
  }

  /* ───────── 홈 (코드 없이 진입) ───────── */
  function homeBody() {
    var mine = ownCar();
    return contactFinder() +
      (mine ? myQrCard(mine) : heroCard()) +
      emergencyCard() + quoteCard() +
      (mine ? '<button class="btn ghost" data-act="open-register">다른 차량 QR 만들기</button>' : '') +
      footer();
  }
  function heroCard() {
    return '<section class="card navy">' +
      shot('img/hero-car.jpg', '실내 주차장에 주차된 차량', '12가 3456', 'parked') +
      '<div class="mt-14"><span class="eyebrow"><i></i>무료 · 1분이면 끝</span>' +
      '<h2 class="h-hero mt-10">번호 노출 없이<br>주차 연락, QR 하나로</h2>' +
      '<p class="lead">유리 안쪽에 붙이는 작은 스티커 하나로 이동 요청 · 24시 긴급출동 · 보험 비교까지.</p></div>' +
      '<button class="btn white mt-14" data-act="open-register">' + ic('qr') + '내 무료 안심주차 QR 만들기</button>' +
      '<p class="tiny center mt-10" style="color:rgba(255,255,255,.5)">' +
      '<button data-act="open-code" style="background:none;border:0;color:#CFE0FF;font-size:11.5px;font-weight:650;text-decoration:underline">이미 QR이 있어요 · 번호로 열기</button></p>' +
      '</section>';
  }
  function myQrCard(c) {
    return '<section class="card navy">' +
      '<div class="between"><span class="eyebrow"><i></i>내 안심주차 QR</span></div>' +
      '<h2 class="h-card mt-10" style="font-size:20px;color:#fff">' + esc(plateFmt(c.plate)) + '</h2>' +
      '<div class="qrbox mt-12"><div class="qr" style="background:#fff">' + qrSvg(visitorUrl(c.code)) + '</div>' +
      '<div class="grow"><p class="cap-sm" style="color:rgba(255,255,255,.7)">방문자가 스캔하는 주소</p>' +
      '<p class="tiny" style="word-break:break-all">' + esc(visitorUrl(c.code)) + '</p>' +
      '<div class="two mt-10" style="gap:6px">' +
      '<button class="btn xs white" data-act="copy" data-text="' + esc(visitorUrl(c.code)) + '" style="width:100%">' + ic('copy') + '복사</button>' +
      '<button class="btn xs white" data-act="open-mine" data-code="' + esc(c.code) + '" style="width:100%">받은 연락</button>' +
      '</div></div></div>' +
      '</section>';
  }

  /* ───────── 등록 폼 (미등록 QR · 새 QR 공통) ───────── */
  function regFormHtml(mode) {
    var k = carTypeKey(S.carType);
    var opts = CAR_TYPES.map(function (x) {
      return '<button type="button" class="cartype' + (x.k === k ? ' on' : '') + '" data-act="pick-type" data-k="' + x.k + '" aria-pressed="' + (x.k === k ? 'true' : 'false') + '">' +
        carImgTag(x.k, 'ctimg') + '<span>' + x.t + '</span></button>';
    }).join('');
    return '<div class="field"><label>차량번호</label><input id="rPlate" placeholder="12가 3456" maxlength="12" autocomplete="off"></div>' +
      '<div class="field"><label>차주 이름</label><input id="rName" placeholder="홍길동" autocomplete="name" maxlength="20"></div>' +
      '<div class="field"><label>연락처 <em>실번호는 외부에 표시되지 않아요</em></label><input id="rPhone" inputmode="tel" placeholder="010-0000-0000" maxlength="14"></div>' +
      '<div class="field"><label>차종</label><div class="cartypes" id="carTypes">' + opts + '</div>' +
      '<div class="carpreview" id="carPreview">' + carImgTag(k, 'previmg') +
      '<span class="lbl">차종 대표 이미지 · ' + esc(carTypeLabel(k)) + '</span></div></div>' +
      '<div class="field"><label>PIN 4자리 <em>선택 · 새 폰에서 본인 확인</em></label><input id="rPin" inputmode="numeric" placeholder="0000" maxlength="4"></div>' +
      '<div class="field" style="margin-bottom:12px"><label>가입 보험사 <em>선택</em></label><select id="rIns">' +
      '<option value="">보험사를 선택하세요</option>' +
      INSURERS.map(function (x) { return '<option>' + x[0] + '</option>'; }).join('') + '</select></div>' +
      (mode === 'new' ? '<div class="field"><label>우편주소 <em>선택 · 실물 스티커 받기</em></label><input id="rAddr" placeholder="실물 스티커를 받으실 주소" maxlength="120"></div>' : '') +
      agreeBox('register') +
      '<button class="btn primary" data-act="' + (mode === 'claim' ? 'claim-submit' : 'new-submit') + '">' +
      (mode === 'claim' ? '이 QR에 내 차 등록하기' : '무료 QR 만들기') + '</button>';
  }

  function registerBody() {
    return '<section class="card navy">' +
      '<span class="eyebrow"><i></i>등록 전 QR</span>' +
      '<h2 class="h-hero mt-10" style="font-size:22px">이 QR은 아직<br>차주 등록 전이에요</h2>' +
      '<p class="lead">지금 내 차 정보를 등록하면<br>이 스티커가 <b style="color:#fff">내 차 전용 안심주차 QR</b>이 됩니다.</p>' +
      '<p class="tiny mt-10" style="color:rgba(255,255,255,.5)">QR 코드 <b style="color:#CFE0FF">' + esc(S.code) + '</b></p>' +
      '</section>' +
      '<section class="card">' +
      '<div class="block-head"><span class="bi">' + ic('car') + '</span>' +
      '<div class="grow"><b class="h-card" style="font-size:14.5px">내 차 등록</b>' +
      '<p class="cap-sm" style="margin-top:2px">30초면 끝나요 · 등록 즉시 이 QR이 내 것이 됩니다</p></div></div>' +
      regFormHtml('claim') + '</section>' + footer();
  }

  function invalidCodeBody() {
    return '<section class="card center" style="padding:28px 20px">' +
      '<div class="ok-ic" style="background:#FEF6E7;color:var(--amber)">' + ic('info') + '</div>' +
      '<h2 class="h-card">유효하지 않은 안심주차 QR 코드입니다</h2>' +
      '<p class="cap mt-8">주소가 잘렸거나 직접 입력한 코드가 맞지 않아요.<br>유리에 붙은 QR을 카메라로 다시 찍어 주세요.</p>' +
      '<p class="tiny mt-8">입력된 코드 · ' + esc(S.code || '없음') + '</p>' +
      '<button class="btn primary mt-14" data-act="open-code">QR 번호 다시 입력</button>' +
      '<button class="btn ghost mt-8" data-act="home">안심주차 홈으로</button></section>';
  }

  function unknownBody() {
    return '<section class="card center" style="padding:28px 20px">' +
      '<div class="ok-ic" style="background:#F2F4F7;color:var(--sub)">' + ic('info') + '</div>' +
      '<h2 class="h-card">차량 정보를 불러오지 못했어요</h2>' +
      '<p class="cap mt-8">지금 서버 연결이 원활하지 않습니다.<br>잠시 후 다시 시도해 주세요.</p>' +
      '<button class="btn primary mt-14" data-act="retry">다시 시도</button>' +
      '<button class="btn ghost mt-8" data-act="home">홈으로</button></section>';
  }

  /* ───────── 등록된 QR — 방문자(연락하는 사람) ───────── */
  function carHeroCard(c) {
    return '<section class="card carherocard">' +
      '<div class="carhero">' + carImgTag(c.carType, 'heroimg') +
      '<span class="carhero-lbl">차종 대표 이미지 · ' + esc(carTypeLabel(c.carType)) + '</span></div>' +
      '<div class="between mt-10"><div><b class="h-card" style="font-size:16px">' + esc(plateFmt(c.plate)) + '</b>' +
      (c.carColor ? '<p class="cap-sm mt-6">' + esc(c.carColor) + '</p>' : '') + '</div>' +
      '<span class="pill green">주차 중 · 연락 가능</span></div></section>';
  }

  function contactCard(c) {
    var pubTel = (c.phonePublic && c.tel) ? digits(c.tel) : '';
    var numbers = '';
    if (pubTel) {
      numbers = '<p class="cap-sm mt-12" style="color:rgba(255,255,255,.7)">차주 연락처 (차주가 공개)</p>' +
        '<p class="safen mt-6">' + esc(phoneFmt(pubTel)) + '</p>' +
        '<button class="btn mint mt-10" data-act="call" data-tel="' + esc(pubTel) + '">' + ic('phone') + '<span>전화 걸기</span></button>' +
        '<button class="btn white mt-8" data-act="move-now"><span>🚗 차 빼달라고 요청하기</span></button>';
    } else {
      numbers = '<div class="protect mt-12">' + ic('shield') +
        '<div><b>안심연결 보호 중</b><span>차주 실번호는 비공개 · 아래 버튼 한 번이면 바로 전달돼요</span></div></div>' +
        '<button class="btn primary bigcta mt-12" data-act="move-now"><span>🚗 차 빼달라고 요청하기</span></button>' +
        '<p class="tiny mt-8" style="color:rgba(255,255,255,.55)">탭 한 번이면 차주 폰으로 요청이 가요. 내 번호는 표시되지 않습니다.</p>';
    }
    return '<section class="card navy">' +
      '<div class="between"><span class="eyebrow"><i></i>차주에게 연락</span>' +
      '<span class="tiny" style="color:rgba(255,255,255,.5)">' + ic('lock') + ' 실번호 비공개</span></div>' +
      numbers +
      '<div class="two mt-10" style="gap:8px">' +
      '<button class="btn ghost sm" data-act="contact" data-k="scratch" style="width:100%">접촉·스크래치 알림</button>' +
      '<button class="btn ghost sm" data-act="contact" data-k="etc" style="width:100%">기타 문의</button></div>' +
      '</section>';
  }

  function ownerLink() {
    return '<div class="ownerlink"><button data-act="open-recover">' + ic('lock') +
      ' 이 차의 차주이신가요? <b>차주 본인 관리</b></button></div>';
  }

  function visitorBody() {
    var c = S.car;
    var myReq = S.preview ? null : reqOf(c.code)[0];
    return (S.preview ? previewBanner() : '') +
      carHeroCard(c) +
      contactCard(c) +
      (myReq ? '<div class="notice mint">' + ic('check') + '보냄 · ' + ago(myReq.at) +
        (myReq.reply ? ' · 차주 답장 “' + esc(myReq.reply) + '”' : '') + '</div>' : '') +
      '<section class="card flat"><button class="contact" data-act="open-register" style="border:0;box-shadow:none;padding:2px 0">' +
      '<span class="ci mint">' + ic('qr') + '</span>' +
      '<span class="ct"><b>내 무료 안심주차 QR 만들기</b><span>차량번호·연락처·이름만 있으면 끝</span></span>' +
      '<span class="ar">' + ic('arrow') + '</span></button></section>' +
      emergencyCard() + quoteCard() +
      ownerLink() + footer();
  }

  /* ───────── 등록된 QR — 차주(내 QR) ───────── */
  function pushRow(c) {
    var on = !!c.hasPush;
    return '<div class="pushrow">' + ic('bell') +
      '<div class="grow"><b>웹푸시 알림</b><span>' +
      (on ? '켜짐 · 새 요청이 오면 이 폰으로 알려드려요' : '꺼짐 · 새 요청을 폰 알림으로 받아보세요') +
      '</span></div><button class="btn xs ' + (on ? 'ghost' : 'primary') + '" data-act="push-on">' +
      (on ? '알림 켜짐' : '알림 켜기') + '</button></div>';
  }

  function ownerBody() {
    var c = S.car;
    var list = reqOf(c.code);
    var unread = list.filter(function (r) { return r.status === 'sent'; }).length;
    return '<section class="card navy">' +
      '<div class="between"><span class="eyebrow"><i></i>운전석 QR · 차주 전용</span></div>' +
      '<h2 class="h-card mt-10" style="font-size:20px;color:#fff">' + esc(plateFmt(c.plate)) + '</h2>' +
      '<p class="tiny mt-6" style="color:rgba(255,255,255,.55)">앞면 QR은 방문자 이동 요청 · 이 화면은 내 보험사와 비교견적을 바로 확인하는 곳이에요.</p>' +
      '<div class="two mt-12" style="gap:8px">' +
      '<button class="btn xs white" data-act="goto" data-to="emCard" style="width:100%">' + ic('phone') + '내 보험사 확인</button>' +
      '<button class="btn xs white" data-act="goto" data-to="quoteCard" style="width:100%">' + ic('doc') + '비교견적</button>' +
      '</div>' +
      (unread ? '<button class="btn xs white mt-8" data-act="goto" data-to="reqCard" style="width:100%">' + ic('bell') + '새 이동요청 ' + unread + '건 보기</button>' : '') +
      '<div class="qrbox mt-14"><div class="qr" style="background:#fff">' + qrSvg(visitorUrl(c.code)) + '</div>' +
      '<div class="grow"><p class="cap-sm" style="color:rgba(255,255,255,.7)">방문자가 스캔하는 주소</p>' +
      '<p class="tiny" style="word-break:break-all">' + esc(visitorUrl(c.code)) + '</p>' +
      '<button class="btn xs white mt-10" data-act="copy" data-text="' + esc(visitorUrl(c.code)) + '" style="width:auto">' + ic('copy') + '링크 복사</button>' +
      '</div></div></section>' +

      emergencyCard() + quoteCard() +

      '<section class="card" id="reqCard" style="scroll-margin-top:70px">' +
      '<div class="between" style="margin-bottom:10px"><b style="font-size:14.5px;letter-spacing:-.02em">받은 이동요청</b>' +
      '<span class="tiny">' + (unread ? '새 ' + unread + '건 · ' : '') + list.length + '건</span></div>' +
      (list.length ? '<div class="reqbar"><button class="reqdel all' + (armDelAll ? ' armed' : '') + '" data-act="del-all">' +
        ic('trash') + (armDelAll ? '한 번 더 누르면 전체 삭제' : '전체 삭제') + '</button></div>' : '') +
      pushRow(c) +
      (list.length ? '<p class="cap-sm" style="margin:0 0 10px">방문자에게 답장이 바로 전달되지는 않아요 · 확인 후 차를 이동해 주세요.</p>' +
        list.slice(0, 8).map(reqCard).join('')
        : '<p class="cap-sm">아직 받은 요청이 없어요. 방문자가 QR을 찍으면 여기에 바로 표시됩니다.</p>') +
      '</section>' +

      '<section class="card">' +
      '<div class="block-head"><span class="bi">' + ic('car') + '</span>' +
      '<div class="grow"><b class="h-card" style="font-size:14.5px">내 차 정보</b>' +
      '<p class="cap-sm" style="margin-top:2px">' + esc(carTypeLabel(c.carType)) + (c.name ? ' · ' + esc(c.name) : '') + '</p></div></div>' +
      '<div class="carpreview">' + carImgTag(c.carType, 'previmg') +
      '<span class="lbl">차종 대표 이미지 · ' + esc(carTypeLabel(c.carType)) + '</span></div>' +
      '<div class="kv"><span>차량번호</span><b>' + esc(plateFmt(c.plate)) + '</b></div>' +
      '<div class="kv"><span>차종</span><b>' + esc(carTypeLabel(c.carType)) + '</b></div>' +
      '<p class="tiny mt-8">실제 연락처는 방문자에게 표시되지 않습니다. 다른 폰에서 열려면 아래 ‘차주 본인 관리’로 본인 확인을 해 주세요.</p>' +
      '</section>' +
      footer();
  }

  /* 등록된 QR — 운전석(뒷면) QR을 차주 기기가 아닌 폰으로 열었을 때 */
  function driverBody() {
    var c = S.car;
    return '<section class="card navy">' +
      '<div class="between"><span class="eyebrow"><i></i>운전석 QR · 차주 전용</span></div>' +
      '<h2 class="h-card mt-10" style="font-size:20px;color:#fff">' + esc(plateFmt(c.plate)) + '</h2>' +
      '<p class="tiny mt-6" style="color:rgba(255,255,255,.55)">내 보험사 24시 긴급출동과 자동차보험 다이렉트 비교견적을 여기서 바로 확인해요.</p>' +
      '<div class="two mt-12" style="gap:8px">' +
      '<button class="btn xs white" data-act="goto" data-to="emCard" style="width:100%">' + ic('phone') + '내 보험사 확인</button>' +
      '<button class="btn xs white" data-act="goto" data-to="quoteCard" style="width:100%">' + ic('doc') + '비교견적</button>' +
      '</div></section>' +
      emergencyCard() + quoteCard() +
      '<section class="card flat"><button class="contact" data-act="open-recover" style="border:0;box-shadow:none;padding:2px 0">' +
      '<span class="ci mint">' + ic('lock') + '</span>' +
      '<span class="ct"><b>이 차의 차주이신가요?</b><span>본인 확인하면 받은 이동요청·내 QR을 관리할 수 있어요</span></span>' +
      '<span class="ar">' + ic('arrow') + '</span></button></section>' +
      footer();
  }
  function reqCard(r) {
    var q = CONTACTS.filter(function (x) { return x.type === r.type; })[0];
    var title = r.type === 'move' ? '잠시 이동 부탁' : r.type === 'note' ? '차량 문의' : (q ? q.t : '연락');
    return '<div class="req ' + (r.status === 'sent' ? 'new' : '') + '">' +
      '<div class="top"><b>' + esc(title) + '</b><time>' + ago(r.at) + '</time></div>' +
      '<p>' + esc(r.msg) + '</p>' +
      '<div class="reqfoot"><button class="reqdel" data-act="del-one" data-id="' + esc(r.id) + '" aria-label="이 이동요청 삭제">' +
      ic('trash') + '삭제</button></div>' +
      '</div>';
  }

  /* ───────── 렌더 ───────── */
  function render() {
    var body;
    if (S.preview && S.car) body = visitorBody();
    else if (S.code) {
      if (S.loading) body = skeleton();
      else if (!S.car) body = S.offline ? unknownBody() : (isValidParkSerial(S.code) ? registerBody() : invalidCodeBody());
      else if (isOwner(S.code)) body = ownerBody();
      else body = S.side === 'd' ? driverBody() : visitorBody();
    } else body = homeBody();
    $('app').innerHTML = header() + '<main>' + body + '</main>';
    var ch = $('chatBox'); if (ch) ch.scrollTop = ch.scrollHeight;
  }

  /* ───────── 조회 / 폴링 ───────── */
  function getCar(code) {
    return apiCall('GET', '/park/api/car?code=' + encodeURIComponent(code)).then(function (r) {
      var d = r.data || {};
      if (r.ok && d.car) {
        var prev = DB.cars[code] || {};
        var merged = Object.assign({}, prev, d.car);
        /* 서버는 이름을 마스킹해 내려줄 수 있다 — 내 기기에 실제 이름이 있으면 그대로 둔다 */
        if (prev.name && d.car.name && String(d.car.name).indexOf('○') >= 0 && String(prev.name).indexOf('○') < 0) merged.name = prev.name;
        DB.cars[code] = merged; save();
        return { car: merged };
      }
      if (r.ok && d.registered === false) return { car: null, unregistered: true };
      if (r.status === 404 && (!d.error || d.error === 'unknown_car' || d.error === 'unregistered')) return { car: null, unregistered: true };
      return { car: null, offline: !!r.offline };
    });
  }
  function loadCar() {
    if (!S.code) { render(); return; }
    S.loading = true; render();
    getCar(S.code).then(function (res) {
      S.loading = false;
      S.car = res.car || null;
      if (!S.car && isOwner(S.code) && DB.cars[S.code]) S.car = DB.cars[S.code];   /* 내 차는 기기에 남아 있음 */
      S.offline = !!res.offline && !S.car;
      if (S.car) S.carType = carTypeKey(S.car.carType);
      render();
      startPolling();
      refreshPushState();
    });
  }
  function openByCode(code, fromSheet) {
    if (fromSheet) closeSheet();
    code = normCode(code);
    S.code = code; S.car = null; S.loading = false; S.offline = false; S.preview = false; S.side = '';
    try { history.replaceState(null, '', location.pathname + '?code=' + code); } catch (err) {}
    loadCar(); window.scrollTo(0, 0);
  }
  function refreshPushState() {
    if (!S.code || !isOwner(S.code) || !S.car) return;
    apiCall('GET', '/park/api/push/status?code=' + encodeURIComponent(S.code) + '&token=' + encodeURIComponent(DB.owner[S.code] || ''))
      .then(function (r) {
        var d = r.data || {};
        var on = !!(r.ok && (d.count > 0 || d.hasPush));
        if (S.car && !!S.car.hasPush !== on) {
          S.car.hasPush = on;
          if (DB.cars[S.code]) DB.cars[S.code].hasPush = on;
          save(); render();
        }
      });
  }
  var pollTimer = null;
  function startPolling() {
    stopPolling();
    if (!S.code || !isOwner(S.code)) return;
    pullInbox();
    pollTimer = setInterval(pullInbox, 20000);
  }
  function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  /* ───────── 포그라운드 알림음 (앱을 열어 둔 동안 새 요청이 오면 짧게) ───────── */
  var actx = null;
  function audioCtx() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!actx) actx = new AC();
      if (actx.state === 'suspended' && actx.resume) actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function beep() {
    var ac = audioCtx();
    if (!ac) return;
    try {
      var t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(880, t);
      o.frequency.setValueAtTime(1175, t + 0.16);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(ac.destination);
      o.start(t); o.stop(t + 0.52);
    } catch (e2) {}
  }
  function pullInbox() {
    if (!S.code || !isOwner(S.code)) return;
    flushDel();
    apiCall('GET', '/park/api/inbox?code=' + encodeURIComponent(S.code) + '&token=' + encodeURIComponent(DB.owner[S.code] || ''))
      .then(function (r) {
        if (!r.ok || !r.data || !r.data.requests) return;
        var changed = false, fresh = false;
        r.data.requests.forEach(function (x) {
          if (delJobOf(S.code, x)) return;      /* 삭제한 요청은 서버가 아직 가지고 있어도 다시 넣지 않는다 */
          var have = DB.req.filter(function (a) { return a.id === x.id; })[0];
          if (!have) { DB.req.push(x); changed = true; if (x.status === 'sent') fresh = true; }
          else if (x.reply && !have.reply) { have.reply = x.reply; changed = true; }
        });
        if (changed) { save(); render(); if (fresh && document.visibilityState === 'visible') beep(); }
      });
  }

  /* ───────── 받은 이동요청 삭제 (개별·전체) ───────── */
  var armDelAll = false, armDelAllT = null;
  function armAllDelete() {
    armDelAll = true;
    clearTimeout(armDelAllT);
    armDelAllT = setTimeout(function () {
      armDelAll = false;
      if (S.code && isOwner(S.code)) render();
    }, 5000);
    render();
    toast('전체 삭제를 한 번 더 누르면 지워집니다');
  }
  function queueDel(code, id, all) {
    if (!code || !DB.owner[code]) return null;
    var job = { code: code, id: all ? '' : String(id || ''), all: !!all, at: Date.now(), n: 0 };
    if (!all && !job.id) return null;
    DB.del = DB.del.filter(function (x) { return !(x.code === job.code && x.id === job.id && !!x.all === job.all); });
    DB.del.push(job);
    if (DB.del.length > 200) DB.del = DB.del.slice(-200);
    save();
    return job;
  }
  function pruneReq(job) {
    DB.req = DB.req.filter(function (r) {
      if (r.code !== job.code) return true;
      return job.all ? r.at > job.at : r.id !== job.id;
    });
    save();
  }
  function dropDel(job) { DB.del = DB.del.filter(function (x) { return x !== job; }); save(); }
  function sendDel(job) {
    return apiCall('POST', '/park/api/request/delete', {
      code: job.code, token: DB.owner[job.code] || '', id: job.id || '', all: !!job.all
    });
  }
  /* 서버에 밀린 삭제를 차례로 보낸다 — 실패/구버전이면 큐에 남겨 다음 폴링에 재시도(작업당 60초 간격) */
  function flushDel() {
    if (!DB.del.length) return Promise.resolve();
    var nowMs = Date.now();
    var jobs = DB.del.filter(function (j) { return !j.last || nowMs - j.last > 60000; }).slice(0, 10);
    return jobs.reduce(function (p, job) {
      return p.then(function () {
        if (DB.del.indexOf(job) < 0) return;
        job.last = Date.now();
        return sendDel(job).then(function (r) {
          job.n = (job.n || 0) + 1;
          if (r.ok) {
            dropDel(job); pruneReq(job);
            if (S.code === job.code && isOwner(S.code)) render();
          } else save();
        });
      });
    }, Promise.resolve());
  }
  function deleteRequest(id) {
    if (!S.code || !isOwner(S.code)) return;
    var job = queueDel(S.code, id, false);
    if (!job) return;
    pruneReq(job);
    render();
    toast('삭제했어요');
    flushDel();
  }
  function deleteAllRequests() {
    if (!S.code || !isOwner(S.code)) return;
    var n = reqOf(S.code).length;
    if (!n) return;
    var job = queueDel(S.code, '', true);
    if (!job) return;
    pruneReq(job);
    armDelAll = false; clearTimeout(armDelAllT);
    render();
    toast('이동요청 ' + n + '건을 삭제했어요');
    flushDel();
  }

  /* ───────── 시트 ───────── */
  function sheet(html) {
    $('sheetBody').innerHTML = '<div class="grab"></div>' + html;
    $('sheet').classList.add('on');
    document.body.style.overflow = 'hidden';
    $('sheetBody').scrollTop = 0;
  }
  function closeSheet() { $('sheet').classList.remove('on'); document.body.style.overflow = ''; }
  function sheetX() { return '<button class="sheet-x" data-act="close" aria-label="닫기">' + ic('x') + '</button>'; }

  function sheetRegister() {
    S.carType = 'sedan';
    sheet('<div class="sheet-head"><div><h2>내 무료 안심주차 QR 만들기</h2>' +
      '<p class="cap">차량번호·연락처·이름·차종만 넣으면 바로 발급됩니다. 주소를 남기면 실물 스티커를 무료로 보내드려요.</p></div>' + sheetX() + '</div>' +
      regFormHtml('new'));
  }

  function sheetRecover() {
    if (!S.code) { toast('QR 코드가 필요해요'); return; }
    sheet('<div class="sheet-head"><div><h2>차주 본인 확인</h2>' +
      '<p class="cap">등록할 때 쓴 연락처와 차량번호로 본인 확인을 해요. 새 폰·다른 브라우저에서도 내 QR을 열 수 있습니다.</p></div>' + sheetX() + '</div>' +
      '<div class="notice">' + ic('info') + ' QR 코드 <b>' + esc(S.code) + '</b>의 차주인지 확인합니다.</div>' +
      '<div class="field mt-12"><label>연락처</label><input id="rcPhone" inputmode="tel" placeholder="010-0000-0000 또는 뒤 4자리" maxlength="14"></div>' +
      '<div class="field"><label>차량번호</label><input id="rcPlate" placeholder="12가 3456" maxlength="12" autocomplete="off"></div>' +
      '<div class="field" style="margin-bottom:12px"><label>PIN 4자리 <em>등록 시 넣었다면</em></label><input id="rcPin" inputmode="numeric" placeholder="0000" maxlength="4"></div>' +
      '<button class="btn primary" data-act="recover-submit">차주 화면 열기</button>');
  }

  function sheetCode() {
    sheet('<div class="sheet-head"><div><h2>QR 번호로 열기</h2>' +
      '<p class="cap">스티커에 적힌 번호나 링크를 붙여넣으세요.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><input id="cIn" placeholder="DD7K3M9Z" maxlength="8" autocapitalize="characters" autocomplete="off"></div>' +
      '<button class="btn primary" data-act="code-submit">열기</button>');
  }

  function sheetEtc() {
    sheet('<div class="sheet-head"><div><h2>차주에게 문의</h2>' +
      '<p class="cap">번호는 전달되지 않습니다. 정형 메시지로만 도착해요.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><textarea id="eMsg" placeholder="예) 분유 수유 중이라 10분만 기다려 주실 수 있을까요?" maxlength="120"></textarea></div>' +
      '<button class="btn primary" data-act="etc-submit">보내기</button>');
  }

  function sheetInquiry() {
    sheet('<div class="sheet-head"><div><h2>담당자에게 1:1 상담</h2>' +
      '<p class="cap">견적·보장·보험금 문의를 남기면 순서대로 연락드립니다.</p></div>' + sheetX() + '</div>' +
      '<div class="field"><label>이름</label><input id="iName" placeholder="홍길동" maxlength="20"></div>' +
      '<div class="field"><label>연락처</label><input id="iPhone" inputmode="tel" placeholder="010-0000-0000" maxlength="14"></div>' +
      '<div class="field"><label>문의 내용</label><textarea id="iQ" placeholder="예) 운전자보험 보장 공백을 확인하고 싶어요" maxlength="600"></textarea></div>' +
      agreeBox('inquiry') +
      '<button class="btn primary" data-act="inquiry-submit">상담 남기기</button>');
  }

  var chatBubbles = function () {
    if (!DB.chat.length) {
      return '<div class="bub bot">안녕하세요, 안심주차 도우미입니다.\n사고 대처 · 보험금 청구 · 긴급출동 · 비교견적을 안내해 드려요.\n\n' +
        esc(DISCLAIMER) + '</div>';
    }
    return DB.chat.slice(-30).map(function (m) {
      return '<div class="bub ' + (m.role === 'me' ? 'me' : 'bot') + '">' + esc(m.text) + '</div>';
    }).join('');
  };
  function sheetAI() {
    sheet('<div class="sheet-head"><div><h2>AI 도우미</h2>' +
      '<p class="cap">사고 대처·청구·긴급출동을 바로 안내해 드려요.</p></div>' + sheetX() + '</div>' +
      '<div class="chatbox" id="chatBox">' + chatBubbles() + '</div>' +
      '<div class="chips">' + ['사고 났을 때 순서', '보험금 청구 서류', '긴급출동 번호', '자동차보험 비교', 'QR 사용법'].map(function (t) {
        return '<button data-act="ai-chip" data-q="' + esc(t) + '">' + t + '</button>';
      }).join('') + '</div>' +
      '<div class="chatbar"><input id="chatIn" placeholder="궁금한 점을 물어보세요" maxlength="200" autocomplete="off">' +
      '<button data-act="ai-send" aria-label="보내기">' + ic('send') + '</button></div>');
  }
  function aiRender() {
    var box = $('chatBox'); if (box) { box.innerHTML = chatBubbles(); box.scrollTop = box.scrollHeight; }
  }
  function botAnswer(q) {
    var low = String(q).replace(/\s+/g, '');
    var best = null, score = 0;
    FAQ.forEach(function (f) {
      var s = 0; f.k.forEach(function (k) { if (low.indexOf(k) >= 0) s += k.length; });
      if (s > score) { score = s; best = f; }
    });
    return best ? best.a + '\n\n' + DISCLAIMER
      : '질문을 조금 더 구체적으로 적어 주세요.\n예) “사고 났을 때 순서”, “보험금 청구 서류”, “긴급출동 번호”\n\n' + DISCLAIMER;
  }
  function sendAI(text) {
    text = (text || '').trim(); if (!text) return;
    DB.chat.push({ role: 'me', text: text, at: Date.now() }); save();
    var inp = $('chatIn'); if (inp) inp.value = '';
    aiRender();
    apiCall('POST', '/park/api/ask', { q: text }).then(function (r) {
      var ans = (r.ok && r.data && r.data.answer) ? r.data.answer : botAnswer(text);
      DB.chat.push({ role: 'bot', text: ans, at: Date.now() }); save(); aiRender();
    }).catch(function () {
      DB.chat.push({ role: 'bot', text: botAnswer(text), at: Date.now() }); save(); aiRender();
    });
  }

  function sheetPrivacy() {
    sheet('<div class="sheet-head"><div><h2>개인정보 처리 안내</h2></div>' + sheetX() + '</div>' +
      '<div class="terms on" style="display:block">' + esc(
        '수집 항목: 차량번호, 휴대폰번호, 이름, 차종, 우편주소(선택), 가입 보험사(선택)\n' +
        '이용 목적: 안심주차 QR 발급·운영, 이동 요청 알림, 실물 스티커 우편 발송, 보험 비교견적 상담\n' +
        '보유 기간: QR 서비스 해지 시까지 / 상담 종료 후 1년\n' +
        '제3자 제공: QR 운영 대행, 제휴 보험대리점(상담 목적)\n\n' +
        '이용자는 언제든지 조회·정정·삭제·처리정지를 요청할 수 있고, 동의를 거부하면 QR 등록·상담이 제한됩니다.') +
      '</div><button class="btn ghost mt-12" data-act="close">닫기</button>');
  }

  /* ───────── 등록 / 연락 동작 ───────── */
  function selectCarType(k, btn) {
    S.carType = carTypeKey(k);
    var box = $('carTypes');
    if (box) {
      Array.prototype.forEach.call(box.querySelectorAll('.cartype'), function (b) {
        var on = b.getAttribute('data-k') === S.carType;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    var prev = $('carPreview');
    if (prev) {
      prev.innerHTML = carImgTag(S.carType, 'previmg') +
        '<span class="lbl">차종 대표 이미지 · ' + esc(carTypeLabel(S.carType)) + '</span>';
    }
  }

  function doRegister(mode) {
    var isNew = mode === 'new';
    var el = function (id) { return $(id); };
    if (!el('rPlate') || !el('rName') || !el('rPhone')) return;
    var plateRaw = plateFmt(el('rPlate').value);
    var name = (el('rName').value || '').trim();
    var phone = digits(el('rPhone').value);
    var pin = digits(el('rPin') ? el('rPin').value : '');
    var ins = el('rIns') ? el('rIns').value : '';
    var addr = el('rAddr') ? (el('rAddr').value || '').trim() : '';
    var agreed = el('agree_register') && el('agree_register').checked;
    if (!/^\d{2,3}[가-힣]\d{4}$/.test(plateRaw.replace(/\s/g, ''))) return toast('차량번호를 확인해 주세요 (예 12가 3456)');
    if (!name) return toast('차주 이름을 입력해 주세요');
    if (phone.length < 10) return toast('연락처를 확인해 주세요');
    if (pin && pin.length !== 4) return toast('PIN은 숫자 4자리로 넣어 주세요');
    if (!agreed) return toast('[필수] 개인정보 동의에 체크해 주세요');

    var code = isNew ? newSerial() : S.code;
    if (!code) return;
    if (!isNew && !isValidParkSerial(code)) return toast('QR 코드를 확인할 수 없어요. 스티커를 다시 찍어 주세요');
    var token = tok();
    var carType = carTypeKey(S.carType);
    var body = {
      code: code, token: token, plate: plateRaw, phone: phone,
      owner_name: name, carType: carType, carColor: '',
      insurer: ins, address: addr, phonePublic: false
    };
    if (pin) { body.pin = pin; body.pin4 = pin; }   /* 서버 필드명 pin/pin4 둘 다 대응 */

    var btn = document.querySelector('[data-act="' + (isNew ? 'new-submit' : 'claim-submit') + '"]');
    var label = isNew ? '무료 QR 만들기' : '이 QR에 내 차 등록하기';
    if (btn) { btn.disabled = true; btn.textContent = '등록 중…'; }

    apiCall('POST', '/park/api/register', body, 15000).then(function (r) {
      var d = r.data || {};
      if (r.ok) {
        DB.owner[code] = token;
        DB.cars[code] = {
          code: code, plate: plateRaw, phone: phone, name: name, insurer: ins, carType: carType,
          address: addr, status: 'parked', createdAt: Date.now(), registered: true
        };
        save();
        S.code = code; S.car = DB.cars[code]; S.loading = false; S.offline = false; S.preview = false; S.side = '';
        try { history.replaceState(null, '', location.pathname + '?code=' + code); } catch (e) {}
        render(); startPolling();
        sheet(registerDoneHtml(code, addr));
        return;
      }
      if (btn) { btn.disabled = false; btn.textContent = label; }
      if (r.status === 409 && (d.error === 'plate_taken' || d.error === 'duplicate_plate')) { sheet(takenHtml('plate')); return; }
      if (r.status === 409) {
        sheet(takenHtml('code'));
        S.car = null; loadCar();       /* 누가 먼저 등록했으면 그 차량 화면으로 */
        return;
      }
      if (r.status === 400 && (d.error === 'bad_serial' || d.error === 'not_issued')) { toast(apiErrMsg(d)); return; }
      if (r.status === 404 && d.error === 'unknown_api') { toast('서버 업데이트가 필요해요. 잠시 후 다시 시도해 주세요'); return; }
      if (r.offline) { toast('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요'); return; }
      toast(apiErrMsg(d, '등록에 실패했어요. 잠시 후 다시 시도해 주세요'));
    });
  }

  function registerDoneHtml(code, addr) {
    return '<div style="text-align:center;padding-top:6px">' +
      '<div class="ok-ic" style="background:var(--blue-l);color:var(--blue-d)">' + ic('qr') + '</div>' +
      '<h2 style="margin-bottom:6px;font-size:20px;font-weight:800;letter-spacing:-.03em">내 차 전용 QR이 되었어요</h2>' +
      '<p class="cap" style="text-align:center">유리 안쪽에 붙이면 방문자가 스캔해서<br>이동 요청을 보낼 수 있어요.</p>' +
      '<div style="display:inline-block;padding:10px;border:1px solid var(--line);border-radius:16px;width:168px;margin:10px 0 4px;background:#fff">' +
      qrSvg(visitorUrl(code)) + '</div>' +
      '<p class="tiny">QR 코드 ' + esc(code) + '</p>' +
      '<div class="copyline"><input value="' + esc(visitorUrl(code)) + '" readonly><button data-act="copy" data-text="' + esc(visitorUrl(code)) + '">복사</button></div>' +
      (addr ? '<div class="notice mt-12" style="text-align:left">주소를 남겨 주셔서 실물 스티커를 무료로 보내드립니다.</div>' : '') +
      '<div class="notice mint mt-12" style="text-align:left">' + ic('bell') + ' 받은 요청을 폰 알림으로 받으려면 차주 화면에서 <b>웹푸시 알림 켜기</b>를 눌러 주세요.</div>' +
      '<button class="btn primary mt-14" data-act="close">확인</button></div>';
  }

  function takenHtml(kind) {
    return '<div style="text-align:center;padding-top:6px">' +
      '<div class="ok-ic" style="background:#FEF6E7;color:var(--amber)">' + ic('info') + '</div>' +
      '<h2 style="margin-bottom:6px;font-size:19px;font-weight:800;letter-spacing:-.03em">' +
      (kind === 'plate' ? '이 차량번호는 이미 등록되어 있어요' : '이 QR은 다른 차주가 먼저 등록했어요') + '</h2>' +
      '<p class="cap" style="text-align:center">' +
      (kind === 'plate'
        ? '같은 차량번호로 등록된 QR이 이미 있습니다.<br>기존에 만든 QR을 그대로 사용해 주세요. 차량을 바꾸셨다면 1:1 상담으로 알려 주세요.'
        : '스티커 한 장은 한 차량에만 등록됩니다.<br>내 차 QR을 새로 만들거나, 본인 QR이라면 ‘차주 본인 관리’로 열어 주세요.') +
      '</p>' +
      '<button class="btn primary mt-14" data-act="close">확인</button>' +
      (kind === 'plate' ? '<button class="btn ghost mt-8" data-act="open-inquiry">1:1 상담</button>' : '') +
      '</div>';
  }

  function sendRequest(type, msg) {
    var c = S.car; if (!c) return;
    msg = String(msg || '').slice(0, 120);
    var body = { code: c.code, type: type, msg: msg };
    if (S.preview) {
      if (navigator.vibrate) navigator.vibrate(15);
      sheet('<div style="text-align:center;padding-top:6px">' +
        '<div class="ok-ic" style="background:var(--blue-l);color:var(--blue-d)">' + ic('info') + '</div>' +
        '<h2 style="margin-bottom:6px;font-size:20px;font-weight:800;letter-spacing:-.03em">이렇게 전달돼요</h2>' +
        '<p class="cap" style="text-align:center">' + esc(msg) + '</p>' +
        '<div class="notice mt-14" style="text-align:left">' + ic('info') + ' 미리보기입니다 · 실제 차주에게 전송되지 않았습니다.</div>' +
        '<button class="btn primary mt-14" data-act="close">확인</button></div>');
      return;
    }
    apiCall('POST', '/park/api/contact', body, 12000).then(function (r) {
      var d = r.data || {};
      if (r.ok) return sentOk(type, msg, false, d.id);
      if (r.status === 404 && d.error === 'unknown_api') {        /* 구버전 서버 */
        return apiCall('POST', '/park/api/request', body, 12000).then(function (r2) {
          var d2 = r2.data || {};
          if (r2.ok) return sentOk(type, msg, false, d2.id);
          if (r2.status === 429) return toast(d2.message || '잠시 후 다시 시도해 주세요');
          if (r2.offline) return sentQueued(type, msg);
          toast(d2.message || '전송에 실패했어요. 잠시 후 다시 시도해 주세요');
        });
      }
      if (r.status === 429) return toast(d.message || '잠시 후 다시 시도해 주세요');
      if (r.status === 404) return toast(apiErrMsg(d, '아직 등록된 차량이 아니에요'));
      if (r.offline) return sentQueued(type, msg);
      toast(d.message || '전송에 실패했어요. 잠시 후 다시 시도해 주세요');
    });
  }

  function sentQueued(type, msg) {
    if (S.car) pushOut('/park/api/request', { code: S.car.code, type: type, msg: msg });
    if (navigator.vibrate) navigator.vibrate(15);
    sheet('<div style="text-align:center;padding-top:6px">' +
      '<div class="ok-ic" style="background:var(--amber-l);color:var(--amber)">' + ic('info') + '</div>' +
      '<h2 style="margin-bottom:6px;font-size:20px;font-weight:800;letter-spacing:-.03em">연결되면 차주에게 전달돼요</h2>' +
      '<p class="cap" style="text-align:center">' + esc(msg) + '</p>' +
      '<div class="notice mt-14" style="text-align:left">' + ic('info') + ' 지금 서버 연결이 원활하지 않아 기기에 보관했고, 연결되면 자동으로 보냅니다.</div>' +
      '<button class="btn primary mt-14" data-act="close">확인</button></div>');
  }

  function sentOk(type, msg, queued, id) {
    var c = S.car;
    if (c) {
      DB.req.push({ id: id || rnd(10).toLowerCase(), code: c.code, type: type, msg: msg, at: Date.now(), status: 'sent', by: 'visitor' });
      save();
    }
    if (navigator.vibrate) navigator.vibrate(25);
    sheet('<div style="text-align:center;padding-top:6px">' +
      '<div class="ok-ic" style="background:var(--mint-l);color:var(--mint-d)">' + ic('check') + '</div>' +
      '<h2 style="margin-bottom:6px;font-size:20px;font-weight:800;letter-spacing:-.03em">' +
      (type === 'move' ? '차주에게 이동 요청을 보냈어요' : '차주에게 알렸어요') + '</h2>' +
      '<p class="cap" style="text-align:center">' + esc(msg) + '</p>' +
      '<div class="notice mint mt-14" style="text-align:left">' + ic('lock') + ' 내 번호는 차주에게 표시되지 않습니다.</div>' +
      '<button class="btn primary mt-14" data-act="close">확인</button></div>');
    render();
  }

  function doRecover() {
    var code = S.code;
    var phone = digits(($('rcPhone') || {}).value || '');
    var plate = plateFmt(($('rcPlate') || {}).value || '');
    var pin = digits(($('rcPin') || {}).value || '');
    if (phone.length < 4) return toast('연락처를 입력해 주세요');
    if (!/^\d{2,3}[가-힣]\d{4}$/.test(plate.replace(/\s/g, ''))) return toast('차량번호를 확인해 주세요');
    var body = { code: code, phone: phone, plate: plate };
    if (pin) { body.pin = pin; body.pin4 = pin; }
    apiCall('POST', '/park/api/recover', body, 12000).then(function (r) {
      var d = r.data || {};
      if (r.ok && d.token) {
        DB.owner[code] = d.token; save();
        closeSheet();
        S.car = null; S.loading = false; S.offline = false;
        toast('차주 화면으로 열었어요');
        loadCar();
        return;
      }
      if (r.status === 404 && d.error === 'unknown_api') return toast('서버 업데이트가 필요해요. 잠시 후 다시 시도해 주세요');
      if (r.offline) return toast('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요');
      if (r.status === 403 || r.status === 404) return toast(d.message || '입력한 정보가 등록 정보와 일치하지 않아요');
      toast(apiErrMsg(d, '본인 확인에 실패했어요'));
    });
  }

  function b64ToU8(base64) {
    var pad = '='.repeat((4 - base64.length % 4) % 4);
    var s = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(s), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function enablePush() {
    if (!S.code || !isOwner(S.code)) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return toast('이 브라우저는 웹푸시를 지원하지 않아요');
    }
    apiCall('GET', '/park/api/push/vapid-key').then(function (r) {
      var d = r.data || {};
      var key = d.publicKey || d.key || '';
      if (!r.ok || !key) return toast('서버 알림 설정이 아직 준비되지 않았어요');
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) return sub;
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
        });
      }).then(function (sub) {
        var json = sub.toJSON ? sub.toJSON() : { endpoint: sub.endpoint, keys: {} };
        return apiCall('POST', '/park/api/push', { code: S.code, subscription: json });
      }).then(function (r2) {
        if (r2 && r2.ok) {
          if (S.car) { S.car.hasPush = true; if (DB.cars[S.code]) DB.cars[S.code].hasPush = true; save(); }
          toast('알림을 켰어요');
          render();
        } else {
          toast('알림 등록에 실패했어요. 잠시 후 다시 시도해 주세요');
        }
      });
    }).catch(function () {
      toast('알림 권한이 꺼져 있어요. 브라우저 설정에서 알림을 허용해 주세요');
    });
  }

  /* ───────── 기타 동작 ───────── */
  function saveQuote() {
    var name = $('qName').value.trim();
    var phone = $('qPhone').value.replace(/[^0-9]/g, '');
    var car = $('qCar').value.trim();
    var ok = $('agree_quote').checked;
    if (!name) return toast('이름을 입력해 주세요');
    if (phone.length < 10) return toast('연락처를 확인해 주세요');
    if (!car) return toast('차량명을 입력해 주세요');
    if (!ok) return toast('[필수] 개인정보 동의에 체크해 주세요');
    var mine = ownCar();          /* 시트(차량번호·차종·QR 시리얼·유입경로) 채우기 */
    pushOut('/park/api/quote', {
      id: rnd(10).toLowerCase(), name: name, phone: phone, car: car, type: '자동차+운전자', at: Date.now(),
      code: S.code || (mine && mine.code) || '',
      plate: (mine && mine.plate) || '',
      carType: (mine && mine.carType) ? carTypeKey(mine.carType) : '',
      source: S.code ? 'park-qr' : 'park-web'
    });
    sheet('<div style="text-align:center;padding-top:6px">' +
      '<div class="ok-ic" style="background:var(--mint-l);color:var(--mint-d)">' + ic('check') + '</div>' +
      '<h2 style="margin-bottom:6px;font-size:20px;font-weight:800;letter-spacing:-.03em">신청이 접수됐어요</h2>' +
      '<p class="cap" style="text-align:center">' + esc(name) + ' 님 · ' + esc(car) + '<br>담당자가 확인 후 영업일 1~2일 내 연락드립니다.</p>' +
      '<button class="btn primary mt-14" data-act="close">확인</button></div>');
  }

  function saveInquiry() {
    var name = $('iName').value.trim();
    var phone = $('iPhone').value.replace(/[^0-9]/g, '');
    var q = $('iQ').value.trim();
    var ok = $('agree_inquiry').checked;
    if (phone.length < 10) return toast('연락처를 확인해 주세요');
    if (!q) return toast('문의 내용을 입력해 주세요');
    if (!ok) return toast('[필수] 개인정보 동의에 체크해 주세요');
    pushOut('/park/api/inquiry', { id: rnd(10).toLowerCase(), name: name, phone: phone, q: q, at: Date.now() });
    sheet('<div style="text-align:center;padding-top:6px">' +
      '<div class="ok-ic" style="background:var(--mint-l);color:var(--mint-d)">' + ic('check') + '</div>' +
      '<h2 style="margin-bottom:6px;font-size:20px;font-weight:800;letter-spacing:-.03em">상담을 남겼어요</h2>' +
      '<p class="cap" style="text-align:center">확인 후 순서대로 연락드립니다.</p>' +
      '<button class="btn primary mt-14" data-act="close">확인</button></div>');
  }

  function copyText(txt) {
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(function () { toast('복사했습니다'); })
      .catch(function () {
        var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta);
        ta.select(); try { document.execCommand('copy'); toast('복사했습니다'); } catch (e) { toast('길게 눌러 복사해 주세요'); }
        document.body.removeChild(ta);
      });
  }

  /* ───────── 이벤트 ───────── */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var a = el.getAttribute('data-act');
    switch (a) {
      case 'open-register': sheetRegister(); break;
      case 'claim-submit': doRegister('claim'); break;
      case 'new-submit': doRegister('new'); break;
      case 'pick-type': selectCarType(el.getAttribute('data-k'), el); break;
      case 'find-submit': findSubmit(); break;
      case 'preview': openPreview(); break;
      case 'open-code': sheetCode(); break;
      case 'open-recover': sheetRecover(); break;
      case 'recover-submit': doRecover(); break;
      case 'push-on': enablePush(); break;
      case 'move-now': sendRequest('move', CONTACTS[0].msg); break;
      case 'code-submit':
        var v = ($('cIn').value || '').trim();
        var m = v.match(/(?:q|d)\/([A-Za-z0-9]{4,16})/) || v.match(/\b([A-Za-z0-9]{4,16})\b/);
        if (!m) return toast('QR 번호를 확인해 주세요');
        openByCode(m[1], true); break;
      case 'contact':
        var k = el.getAttribute('data-k');
        if (k === 'etc') sheetEtc();
        else {
          var q = CONTACTS.filter(function (x) { return x.k === k; })[0];
          if (q) sendRequest(q.type, q.msg);
        }
        break;
      case 'etc-submit': sendRequest('note', $('eMsg').value); break;
      case 'open-ai': sheetAI(); break;
      case 'ai-send': sendAI($('chatIn').value); break;
      case 'ai-chip': sendAI(el.getAttribute('data-q')); break;
      case 'open-inquiry': sheetInquiry(); break;
      case 'inquiry-submit': saveInquiry(); break;
      case 'quote-submit': saveQuote(); break;
      case 'goto':
        var gt = $(el.getAttribute('data-to'));
        if (gt) { try { gt.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { gt.scrollIntoView(); } }
        break;
      case 'call': location.href = 'tel:' + el.getAttribute('data-tel'); break;
      case 'need-insurer': toast('보험사를 먼저 선택해 주세요'); break;
      case 'open-mine':
        S.code = normCode(el.getAttribute('data-code')); S.car = DB.cars[S.code] || null; S.loading = false; S.preview = false;
        try { history.replaceState(null, '', location.pathname + '?code=' + S.code); } catch (err) {}
        loadCar(); window.scrollTo(0, 0); break;
      case 'home':
        S.code = null; S.car = null; S.loading = false; S.offline = false; S.preview = false; S.side = ''; stopPolling();
        try { history.replaceState(null, '', location.pathname); } catch (err) {}
        render(); window.scrollTo(0, 0); break;
      case 'retry': S.apiTried = false; discoverP = null; discover(true).then(loadCar); break;
      case 'status': break;   /* 2026-12-07: 상태 전환 UI 제거(남은 클릭 무시) */
      case 'copy': copyText(el.getAttribute('data-text')); break;
      case 'del-one': deleteRequest(el.getAttribute('data-id')); break;
      case 'del-all': if (armDelAll) deleteAllRequests(); else armAllDelete(); break;
      case 'terms':
        var t = $('terms_' + el.getAttribute('data-kind'));
        if (t) t.hidden = !t.hidden;
        break;
      case 'open-privacy': sheetPrivacy(); break;
      case 'close': closeSheet(); break;
    }
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    if (el.getAttribute('data-sel') === 'insurer') {
      DB.insurer = el.value; save();
      var box = $('emBtn'); if (box) box.innerHTML = emergencyBtn(el.value);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'chatIn') { e.preventDefault(); sendAI(e.target.value); }
    if (e.key === 'Enter' && e.target && e.target.id === 'findIn') { e.preventDefault(); findSubmit(); }
    if (e.key === 'Escape') closeSheet();
  });

  /* ───────── 시작 ───────── */
  function boot() {
    parseRoute();
    if (S.code) S.loading = true;
    render();
    discover().then(function () { flushOut(); flushDel(); });
    if (S.code) loadCar();
    else flushOut();
    /* 웹푸시로 들어온 링크(?view=owner) — 토큰이 없으면 본인 확인을 안내 */
    if (S.code && new URLSearchParams(location.search).get('view') === 'owner' && !isOwner(S.code)) {
      setTimeout(function () {
        if (!isOwner(S.code)) sheetRecover();
      }, 1200);
    }
  }
  document.addEventListener('DOMContentLoaded', function () {
    boot();
    /* 첫 터치에서 오디오를 깨워 둔다(브라우저 자동재생 정책) */
    document.addEventListener('pointerdown', function () { audioCtx(); }, { once: true, passive: true });
    if ('serviceWorker' in navigator && navigator.serviceWorker && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  });
})();
