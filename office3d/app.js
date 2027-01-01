/* ============================================================
   app.js — 똘마니 오피스 (3D 미니어처) 화면 제어
   ------------------------------------------------------------
   · 데이터: pickle-pc-control 저장소의 '상태판 이슈'에 있는 게시판 댓글 1개
             (<!-- OFFICE3D-BOARD v1 --> 표식) 를 똘마니 소통창과 같은
             토큰(localStorage pickle_chat_token_v1)으로 읽습니다.
             ETag(If-None-Match) 조건부 요청 → 304면 API 할당량 0.
   · 댓글 수는 늘지 않습니다(상태판 댓글 1개를 빌더가 PATCH).
   · 토큰이 없으면 3D는 그대로 뜨고(자리만), 실데이터는 토큰을 넣으면 붙습니다.
   · 렌더러: scene.js(Three.js). 실패하면 fallback.js(Canvas2D)로 자동 전환.
   ============================================================ */
(function () {
  'use strict';

  var OWNER = 'soomonjjang-lab', REPO = 'pickle-pc-control', BOARD_ISSUE = 3;
  var LOAD_COMMENTS = 2;                         /* 상태판 댓글 최신 2페이지만 */
  var K_TOKEN = 'pickle_chat_token_v1';
  var MARK = '<!-- OFFICE3D-BOARD v1 -->';
  var POLL_MS = 15000;

  var STATUS = {
    run: { t: '작업중', c: '#31D07A' }, wait: { t: '대기', c: '#FFB020' },
    err: { t: '오류', c: '#FF5A5F' }, done: { t: '완료', c: '#4C8DFF' }, idle: { t: '유휴', c: '#6B7688' }
  };
  var DEFAULT_AGENTS = [
    { id: '1', alias: '1번', dept: '본한방 관제실', role: '본한방병원 SNS·총괄', color: '#4C8DFF' },
    { id: '2', alias: '2번', dept: '개발·자비스실', role: '보리·자비스·노트북', color: '#FF8A34' },
    { id: '3', alias: '3번', dept: '콘텐츠 스튜디오', role: '뚜둔뮤직·설문·지원금', color: '#A855F7' },
    { id: '4', alias: '4번', dept: '보안·이슈데스크', role: 'aplaok 이슈·보안·감시', color: '#22C55E' },
    { id: '5', alias: '5번', dept: '커머스 데스크', role: '체험단·쿠팡·경품', color: '#06B6D4' },
    { id: '6', alias: '6번', dept: '뮤즈 부스', role: '뮤즈', color: '#EC4899' },
    { id: 'gpt', alias: 'GPT', dept: '중앙 전광판', role: '웹앱·KB 수납·공간 연출', color: '#FFD166' }
  ];

  var S = {
    agents: [], ledger: [], built: null, stats: {}, source: null,
    state: null, ready: false, err: null, etag: null, etagKey: '',
    view: 'office', tab: 'office', focusId: null,
    renderer: null, mode: null, lastLedgerSig: '', labelEls: {}, labelBoxes: {}, sheetOpen: false
  };

  var Q = {};
  location.search.replace(/^\?/, '').split('&').forEach(function (kv) {
    if (!kv) return; var p = kv.split('=');
    Q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
  });
  var DATA_URL = Q.data || '';
  var DEMO = Q.demo === '1';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function ago(min) {
    if (min == null) return '기록 없음';
    if (min < 1) return '방금';
    if (min < 60) return min + '분 전';
    if (min < 1440) return Math.floor(min / 60) + '시간 전';
    return Math.floor(min / 1440) + '일 전';
  }
  function linkOf(u) {
    if (!u) return '';
    if (/^issue:(\d+)$/.test(u)) return 'https://github.com/' + OWNER + '/' + REPO + '/issues/' + RegExp.$1;
    if (/^https?:\/\//.test(u)) return u;
    return 'https://github.com/' + OWNER + '/' + REPO + '/blob/main/' + String(u).replace(/^\/+/, '');
  }
  function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s<)]+)/g, function (m) {
      return '<a href="' + m + '" target="_blank" rel="noopener">' + clip(m, 46) + '</a>';
    });
  }
  function prettyLabel(u) {
    if (!u) return '';
    if (/^issue:(\d+)$/.test(u)) return '이슈 #' + RegExp.$1;
    var m = /github\.com\/[^/]+\/[^/]+\/(issues|pull)\/(\d+)/.exec(u);
    if (m) return (m[1] === 'pull' ? 'PR #' : '이슈 #') + m[2] + (/issuecomment-/.test(u) ? ' 댓글' : '');
    if (/^https?:/.test(u)) {
      try { var p = new URL(u); return (p.hostname.replace('www.', '') + p.pathname).slice(0, 52); } catch (e) { }
    }
    return u;
  }
  function anchor(u, txt) {
    var h = linkOf(u);
    if (!h) return esc(txt || u || '');
    var label = txt;
    if (!label && /^issue:(\d+)$/.test(u)) label = '이슈 #' + RegExp.$1;
    return '<a href="' + esc(h) + '" target="_blank" rel="noopener">' + esc(label || clip(u, 44)) + '</a>';
  }

  /* ============================================================
     1) 렌더러 붙이기 (WebGL → 실패하면 Canvas2D)
     ============================================================ */
  function glAvailable() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  function mountStage() {
    var el = $('stage');
    var opt = {
      agents: S.agents.length ? S.agents : DEFAULT_AGENTS,
      onLabels: placeLabels,
      onPick: function (id) { if (id) openAgent(id); },
      quality: 'high'
    };
    var used = null;
    var forceFb = Q.fb === '1' || Q.fallback === '1';
    if (!forceFb && window.THREE && glAvailable() && window.Office3D) {
      try {
        S.renderer = window.Office3D.mount(el, opt);
        used = 'webgl';
      } catch (e) {
        console.warn('WebGL 장면 실패 → 폴백:', e && e.message);
        try { S.renderer && S.renderer.dispose && S.renderer.dispose(); } catch (e2) { }
        S.renderer = null;
      }
    }
    if (!S.renderer) {
      el.innerHTML = '';
      if (window.Office3DFallback) {
        S.renderer = window.Office3DFallback.mount(el, opt);
        used = 'canvas';
      } else {
        $('noGl').hidden = false;
        $('noGl').textContent = '이 브라우저에서는 3D 화면을 그릴 수 없습니다. 소통창은 그대로 쓸 수 있어요.';
        return;
      }
    }
    S.mode = used;
    S.renderer.setState(snapshot());
  }

  function snapshot() {
    return {
      v: 1, built: S.built, stats: S.stats,
      agents: S.agents.length ? S.agents : DEFAULT_AGENTS,
      ledger: S.ledger
    };
  }

  /* ============================================================
     2) 무대 위 이름표 (DOM · 화면 좌표)
     ============================================================ */
  function ensureLabel(a) {
    if (S.labelEls[a.id]) return S.labelEls[a.id];
    var d = document.createElement('div');
    d.className = 'lbl';
    d.dataset.id = a.id;
    d.style.left = '0px';
    d.style.top = '0px';
    d.innerHTML = '<div class="l1"><i></i><b></b><span class="st"></span></div>' +
      '<div class="l2"><span class="tk"></span><span class="up"></span></div>';
    d.addEventListener('click', function (ev) { ev.stopPropagation(); openAgent(a.id); });
    $('labels').appendChild(d);
    S.labelEls[a.id] = d;
    return d;
  }

  function labelText(a) {
    var st = STATUS[a.status] || STATUS.idle;
    return {
      name: a.alias || '',
      status: st.t + (a.declared ? '' : '·추정'),
      color: st.c,
      accent: a.color,
      task: (a.task && a.task !== '—') ? a.task : (a.id === 'gpt' ? '중앙 전광판' : '보고 대기'),
      upd: a.last ? ('갱신 ' + ago(a.last_min)) : '기록 없음'
    };
  }

  function refreshLabelText() {
    (S.agents.length ? S.agents : DEFAULT_AGENTS).forEach(function (a) {
      var el = ensureLabel(a), t = labelText(a);
      el.querySelector('i').style.background = t.color;
      el.querySelector('b').textContent = t.name;
      el.querySelector('.st').textContent = t.status;
      el.querySelector('.tk').textContent = t.task;
      el.querySelector('.up').textContent = ' · ' + t.upd.replace('갱신 ', '');
      el.classList.toggle('on', S.focusId === a.id);
    });
  }

  /* 충돌 회피: 위에서부터 자리를 잡고, 겹치면 위로 밀어 올린다.
     그래도 겹치는 이름표는 1줄(mini)로 접는다 — 이름·상태는 항상 보인다. */
  function placeLabels(list) {
    if (!list || !list.length) return;
    var stage = $('stage').getBoundingClientRect();
    if (!stage.width) return;
    var items = list.slice().map(function (p) {
      var el = S.labelEls[p.id];
      if (!el) return null;
      /* 계산 이상값·카메라 뒤(NDC z>1)는 숨긴다 (0,0에 남아 있지 않게) */
      if (!isFinite(p.x) || !isFinite(p.y) || (p.z != null && (p.z > 1 || p.z < -1))) {
        el.style.opacity = '0'; el.style.pointerEvents = 'none';
        return null;
      }
      el.style.opacity = ''; el.style.pointerEvents = '';
      return { id: p.id, fy: (p.fy == null ? null : p.fy), ax: Math.max(6, Math.min(stage.width - 6, p.x)), ay: Math.max(6, p.y), el: el };
    }).filter(Boolean);
    if (!items.length) return;
    items.forEach(function (it) {
      if (S.focusId && it.id === S.focusId) it.el.classList.remove('mini');
    });
    var overlaps = doPlace(items, stage);
    if (overlaps.length) {
      overlaps.forEach(function (id) {
        if (S.focusId === id) return;
        var el = S.labelEls[id];
        if (el) el.classList.add('mini');
      });
      doPlace(items, stage);
    }
  }

  function doPlace(items, stage) {
    var pad = 3, placed = [], overlapping = [];
    items.forEach(function (it) {
      it.w = it.el.offsetWidth || 74;
      it.h = it.el.offsetHeight || 18;
    });
    items.sort(function (a, b) { return a.ay - b.ay; });
    items.forEach(function (it) {
      /* 앞(화면 아래) 자리는 얼굴을 가리지 않게 옆에, 뒤 자리는 머리 위에 붙인다 */
      var side = it.ay > stage.height * 0.52;
      var x, y;
      if (side) {
        /* 앞(화면 아래) 자리는 얼굴을 가리지 않게 바깥쪽 옆에 붙인다.
           바깥쪽에 자리가 없으면 가운데(단상)를 가리지 않도록 캐릭터 아래로 내린다. */
        var right = it.ax > stage.width / 2;
        x = right ? (it.ax + 24) : (it.ax - it.w - 24);
        y = it.ay - it.h * 0.5;
        if (x < 4 || x + it.w > stage.width - 4) {
          /* 바깥쪽에 자리가 없으면 얼굴·단상을 가리지 않게 발밑으로 */
          x = it.ax - it.w / 2;
          y = (it.fy != null) ? (it.fy + 3) : (it.ay - it.h - 5);
        }
      } else {
        x = it.ax - it.w / 2;
        y = it.ay - it.h - 5;
      }
      x = Math.max(4, Math.min(stage.width - it.w - 4, x));
      y = Math.max(22, Math.min(stage.height - it.h - 3, y));
      function hitAt(px, py) {
        for (var i = 0; i < placed.length; i++) {
          var p = placed[i];
          if (!(px + it.w < p.x - pad || px > p.x + p.w + pad || py + it.h < p.y - pad || py > p.y + p.h + pad)) return p;
        }
        return null;
      }
      var guard = 0, hit = hitAt(x, y);
      while (hit && guard++ < 10) {
        var ny = hit.y - it.h - pad;
        if (ny < 22) ny = hit.y + hit.h + pad;
        y = Math.max(2, Math.min(stage.height - it.h - 2, ny));
        var next = hitAt(x, y);
        if (!next || next === hit) break;
        hit = next;
      }
      /* 위·아래로도 자리가 없으면 좌우로 비켜 본다 (겹침 0 유지) */
      if (hit && hitAt(x, y)) {
        var cands = [hit.x + hit.w + pad, hit.x - it.w - pad, it.ax - it.w / 2, 4, stage.width - it.w - 4];
        for (var ci = 0; ci < cands.length; ci++) {
          var cx = Math.max(4, Math.min(stage.width - it.w - 4, cands[ci]));
          var cy = Math.max(2, Math.min(stage.height - it.h - 2, y));
          if (!hitAt(cx, cy)) { x = cx; y = cy; hit = null; break; }
        }
      }
      y = Math.max(2, Math.min(stage.height - it.h - 2, y));
      placed.push({ x: x, y: y, w: it.w, h: it.h, id: it.id });
      it.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    });
    for (var i = 0; i < placed.length; i++) {
      for (var j = i + 1; j < placed.length; j++) {
        var a = placed[i], b = placed[j];
        if (!(a.x + a.w < b.x - 1 || a.x > b.x + b.w + 1 || a.y + a.h < b.y - 1 || a.y > b.y + b.h + 1)) {
          if (overlapping.indexOf(a.id) < 0) overlapping.push(a.id);
          if (overlapping.indexOf(b.id) < 0) overlapping.push(b.id);
        }
      }
    }
    return overlapping;
  }

  /* ============================================================
     3) 데이터
     ============================================================ */
  function token() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function setConn(kind, txt) {
    var d = $('dot');
    d.className = kind || '';
    $('connText').textContent = txt;
    $('connText').title = txt;
  }

  function parseBoard(comments) {
    for (var i = comments.length - 1; i >= 0; i--) {
      var b = comments[i].body || '';
      var k = b.indexOf(MARK);
      if (k < 0) continue;
      var raw = b.slice(k + MARK.length).replace(/```(?:json)?/g, '').trim();
      try { return JSON.parse(raw); } catch (e) { }
    }
    return null;
  }

  function applyState(st) {
    if (!st || !st.agents) return;
    S.built = st.built || null;
    S.stats = st.stats || {};
    S.ledger = st.ledger || [];
    S.source = st.source || null;
    var by = {};
    (st.agents || []).forEach(function (a) { by[a.id] = a; });
    S.agents = DEFAULT_AGENTS.map(function (base) {
      var a = by[base.id] || {};
      var out = {};
      Object.keys(base).forEach(function (k) { out[k] = base[k]; });
      Object.keys(a).forEach(function (k) { out[k] = a[k]; });
      return out;
    });
    /* 상태가 없으면 idle 로 */
    S.agents.forEach(function (a) { if (!STATUS[a.status]) a.status = 'idle'; });
    S.state = st;
    S.err = null;
    S.ready = true;

    var sig = ((S.ledger[0] && S.ledger[0].at) || '') + '|' + S.ledger.length;
    if (S.lastLedgerSig && sig !== S.lastLedgerSig && S.ledger[0]) {
      toast('새 완료 · ' + S.ledger[0].who + ' ' + clip(S.ledger[0].t, 30));
    }
    S.lastLedgerSig = sig;

    if (S.renderer) {
      if (S.mode === 'webgl' && S.agents.length) { /* 자리 목록은 처음 것 유지 */ }
      S.renderer.setState(snapshot());
    }
    refreshLabelText();
    renderHud();
    renderTicker();
    renderMain();
  }

  function fetchBoard() {
    var tk = token();
    if (!tk) {
      setConn('', '토큰 없음 · 마지막 화면');
      loadLocalSnapshot();
      return Promise.resolve(null);
    }
    var url = 'https://api.github.com/repos/' + OWNER + '/' + REPO + '/issues/' + BOARD_ISSUE +
      '/comments?per_page=30&page=1';
    var headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + tk
    };
    if (S.etag && S.etagKey === BOARD_ISSUE) headers['If-None-Match'] = S.etag;
    setConn('', '확인 중…');
    return fetch(url, { headers: headers, cache: 'no-store' }).then(function (r) {
      if (r.status === 304) {
        setConn('on', '실시간 · ' + (S.built ? String(S.built).slice(11, 16) : '방금'));
        return null;
      }
      if (r.status === 401 || r.status === 403) {
        var e = new Error('token');
        e.code = r.status;
        throw e;
      }
      if (!r.ok) { var e2 = new Error('HTTP ' + r.status); e2.code = r.status; throw e2; }
      var tag = r.headers.get('etag');
      if (tag) { S.etag = tag; S.etagKey = BOARD_ISSUE; }
      return r.json();
    }).then(function (list) {
      if (!list) return null;
      var st = parseBoard(list);
      if (!st) { var e = new Error('상태판 댓글이 아직 없습니다'); e.code = 'empty'; throw e; }
      applyState(st);
      setConn('on', '실시간 · ' + (S.built ? String(S.built).slice(11, 16) : '방금'));
      return st;
    }).catch(function (e) {
      S.err = (e && e.code === 'token') ? '토큰이 만료됐거나 권한이 없습니다' :
        (e && e.code === 'empty') ? '상태판(Issue #' + BOARD_ISSUE + ')에 아직 상태 댓글이 없습니다' :
          '연결 실패 (' + (e && e.message ? clip(e.message, 40) : 'offline') + ')';
      setConn('err', '연결 실패');
      if (!S.ready) loadLocalSnapshot();
      renderMain();
      renderHud();
      return null;
    });
  }

  var localTried = false;
  function loadLocalSnapshot() {
    var urls = [];
    if (DATA_URL) urls.push(DATA_URL);
    urls.push('./status/office.json');
    if (DEMO) urls.push('./status/sample.json');
    if (localTried || !urls.length) { if (!S.ready) renderMain(); return; }
    localTried = true;
    (function next(i) {
      if (i >= urls.length) { if (!S.ready) renderMain(); return; }
      fetch(urls[i] + (urls[i].indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) { applyState(j); if (!S.built) setConn('', '스냅샷'); })
        .catch(function () { next(i + 1); });
    })(0);
  }

  /* ============================================================
     4) HUD · 전광판 · 카드
     ============================================================ */
  function counts() {
    var c = { run: 0, wait: 0, err: 0, done: 0, idle: 0 };
    S.agents.forEach(function (a) { c[a.status] = (c[a.status] || 0) + 1; });
    return c;
  }
  function renderHud() {
    var c = counts();
    $('cRun').textContent = c.run;
    $('cWait').textContent = c.wait;
    $('cErr').textContent = c.err;
    $('cUpd').textContent = S.built ? String(S.built).slice(11, 16) : '-';
  }
  function renderTicker() {
    var el = $('tkBody');
    var L = S.ledger || [];
    if (!L.length) {
      el.innerHTML = '<div class="tk-empty">' + (S.ready ? '완료 보고를 기다리는 중…' : '상태판을 불러오는 중…') + '</div>';
      return;
    }
    el.innerHTML = L.slice(0, 3).map(function (it, i) {
      return '<div class="tk-line' + (i === 0 ? ' flash' : '') + '">' +
        '<span class="who" style="color:' + esc(it.color || '#C9B9A6') + '">' + esc(it.who || '') + '</span>' +
        '<span class="txt">' + (it.u ? anchor(it.u, it.t) : esc(clip(it.t, 40))) + '</span>' +
        '<span class="tm">' + esc(String(it.at || '').slice(6)) + '</span></div>';
    }).join('');
  }
  function pctOf(a) {
    if (a.pct != null) return Math.max(0, Math.min(100, a.pct));
    return a.status === 'run' ? 55 : (a.status === 'done' ? 100 : 0);
  }
  function cardHtml(a) {
    var st = STATUS[a.status] || STATUS.idle;
    var done = (a.done && a.done[0]) ? a.done[0].t : '';
    return '<div class="agent" data-open="' + esc(a.id) + '" style="--c:' + esc(a.color) + '">' +
      '<span class="glow"></span><span class="bar"></span>' +
      '<div class="top"><span class="nm">' + esc(a.alias) + '</span>' +
      '<span class="pill" style="color:' + st.c + ';border-color:' + st.c + '66;background:' + st.c + '1f">' +
      st.t + (a.declared ? '' : '·추정') + '</span></div>' +
      '<div class="dept">' + esc(a.dept || '') + '</div>' +
      '<div class="task">' + esc(a.task || '—') + '</div>' +
      '<div class="prog"><i style="width:' + pctOf(a) + '%"></i></div>' +
      '<div class="foot"><b>' + esc(ago(a.last_min)) + '</b>' + (done ? ' · ' + esc(clip(done, 18)) : '') + '</div>' +
      '</div>';
  }
  function ledgerHtml(n) {
    var L = (S.ledger || []).slice(0, n || 14);
    if (!L.length) return '<div class="empty">완료 기록이 아직 없습니다.<br>똘마니가 보고를 올리면 여기에 쌓입니다.</div>';
    return '<div class="ledger">' + L.map(function (it) {
      return '<div class="lg" style="--c:' + esc(it.color || '#9A8674') + '">' +
        '<span class="who">' + esc(it.who || '') + '</span>' +
        '<span class="txt">' + (it.u ? anchor(it.u, it.t) : esc(it.t)) + '</span>' +
        '<span class="tm">' + esc(String(it.at || '').slice(6)) + '</span></div>';
    }).join('') + '</div>';
  }

  function sourceNote() {
    var src = (S.stats && S.stats.comments_total) || 0;
    var line = S.ready
      ? '출처: Issue #' + ((S.source && S.source.issue) || 2) + ' 댓글 ' + src + '건 · 만든 시각 ' + esc(S.built || '-')
      : '상태판(Issue #' + BOARD_ISSUE + ')을 불러오지 못했습니다.';
    var extra = '';
    if (!token()) {
      extra = '<div style="margin-top:6px">소통창과 같은 토큰을 넣으면 실시간 상태가 붙습니다.</div>' +
        '<div class="tokenbox"><input id="tkIn" type="password" placeholder="GitHub 토큰 (pickle_chat_token_v1)" autocomplete="off">' +
        '<button id="tkSave" type="button">저장</button></div>';
    } else if (S.err) {
      extra = '<div style="margin-top:6px;color:#D9363B;font-weight:800">' + esc(S.err) + '</div>';
    }
    return '<div class="note"><b>' + (S.mode === 'webgl' ? '3D(WebGL)' : (S.mode === 'canvas' ? '2D 폴백' : '-')) + '</b> · ' +
      '댓글을 늘리지 않는 상태판(댓글 1개 PATCH)을 읽습니다.' +
      '<div style="margin-top:4px">' + line + '</div>' + extra + '</div>';
  }

  function renderMain() {
    var main = $('main');
    if (S.tab === 'office') {
      main.innerHTML = '<div class="grid">' + (S.agents.length ? S.agents : DEFAULT_AGENTS).map(cardHtml).join('') + '</div>' +
        '<div class="sec">방금 끝낸 일</div>' + ledgerHtml(10) +
        '<div class="sec">이 화면</div>' + sourceNote() +
        '<a class="cta" href="../">💬 소통창 열기</a>';
      bindTokenBox();
    } else if (S.tab === 'all') {
      main.innerHTML = reportsHtml(null);
      main.querySelectorAll('[data-open]').forEach(function (el) {
        el.addEventListener('click', function () { openAgent(el.getAttribute('data-open')); });
      });
    } else {
      main.innerHTML = reportsHtml(S.tab);
      main.querySelectorAll('[data-open]').forEach(function (el) {
        el.addEventListener('click', function () { openAgent(el.getAttribute('data-open')); });
      });
    }
  }

  function reportsHtml(only) {
    var list = [];
    (S.agents.length ? S.agents : DEFAULT_AGENTS).forEach(function (a) {
      if (only && a.id !== only) return;
      (a.recent || []).forEach(function (r) {
        list.push({ a: a, r: r });
      });
    });
    list.sort(function (p, q) { return String(q.r.at || '').localeCompare(String(p.r.at || '')); });
    var head = '';
    if (only) {
      var a = S.agents.filter(function (x) { return x.id === only; })[0] || DEFAULT_AGENTS[0];
      var st = STATUS[a.status] || STATUS.idle;
      head = '<div class="agent" data-open="' + esc(a.id) + '" style="--c:' + esc(a.color) + ';margin-bottom:10px">' +
        '<span class="bar"></span><div class="top"><span class="nm">' + esc(a.alias) + ' · ' + esc(a.dept) + '</span>' +
        '<span class="pill" style="color:' + st.c + ';border-color:' + st.c + '66;background:' + st.c + '1f">' + st.t + '</span></div>' +
        '<div class="task">' + esc(a.task || '—') + '</div>' +
        '<div class="foot"><b>' + esc(ago(a.last_min)) + '</b></div></div>';
    }
    if (!list.length) {
      return head + '<div class="empty">아직 보고가 없습니다.<br>이 자리가 말하면 여기에 쌓입니다.</div>' +
        '<a class="cta2" href="../">💬 소통창에서 보기</a>';
    }
    var rows = list.slice(0, 40).map(function (x) {
      var st = STATUS[x.a.status] || STATUS.idle;
      return '<div class="sheetmsg">' +
        '<div class="hd"><i style="width:7px;height:7px;border-radius:50%;background:' + st.c + ';display:inline-block"></i>' +
        esc(x.a.alias) + '<span class="tm">' + esc(x.r.at || '') + '</span></div>' +
        '<div class="tx">' + linkify(clip(x.r.body || x.r.t || '', 420)) + '</div>' +
        (x.r.u ? '<div style="margin-top:5px;font-size:10px">' + anchor(x.r.u, '원문 댓글 열기 →') + '</div>' : '') +
        '</div>';
    }).join('');
    return head + rows +
      '<div class="note" style="margin-top:8px">여기는 <b>보고 요약</b>입니다. 전체 대화는 소통창에서 보세요.</div>' +
      '<a class="cta2" href="../">💬 소통창에서 보기</a>';
  }

  function bindTokenBox() {
    var inp = $('tkIn'), btn = $('tkSave');
    if (!inp || !btn) return;
    btn.addEventListener('click', function () {
      var v = (inp.value || '').trim();
      if (!v) return;
      try { localStorage.setItem(K_TOKEN, v); } catch (e) { }
      S.etag = null;
      setConn('', '확인 중…');
      fetchBoard();
    });
  }

  /* ============================================================
     5) 상세 시트
     ============================================================ */
  function openAgent(id) {
    var a = (S.agents.length ? S.agents : DEFAULT_AGENTS).filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    var st = STATUS[a.status] || STATUS.idle;
    S.focusId = id;
    if (S.renderer && S.renderer.focus) S.renderer.focus(id);
    refreshLabelText();

    var done = (a.done || []).map(function (d) {
      return '<div class="li"><span class="tm">' + esc(String(d.at || '').slice(6)) + '</span>' +
        '<span class="t">' + (d.u ? anchor(d.u, d.t) : esc(d.t)) + '</span></div>';
    }).join('');
    var out = (a.out || []).slice(0, 8).map(function (o) {
      return '<div class="li"><span class="tm">' + esc(String(o.at || '').slice(6)) + '</span>' +
        '<span class="t">' + anchor(o.u, prettyLabel(o.u)) + '</span></div>';
    }).join('');
    var recent = (a.recent || []).slice(0, 3).map(function (r) {
      return '<div style="margin-top:6px"><div style="font-size:10px;color:#B49C85;font-weight:800">' +
        esc(r.at || '') + '</div><div class="raw">' + linkify(r.body || r.t || '') + '</div></div>';
    }).join('');

    $('sheetPanel').innerHTML =
      '<div class="grab"></div>' +
      '<h2><span style="width:10px;height:10px;border-radius:50%;background:' + a.color + ';display:inline-block"></span>' +
      esc(a.alias) + ' · ' + esc(a.dept) +
      '<span class="pill" style="margin-left:auto;color:' + st.c + ';border-color:' + st.c + '66;background:' + st.c + '1f">' + st.t + (a.declared ? '' : ' ·추정') + '</span></h2>' +
      '<div class="sub">' + esc(a.role || '') + '</div>' +
      kv('지금', esc(a.task || '—')) +
      kv('진행', (a.pct != null ? a.pct + '%' : (a.status === 'run' ? '진행 중' : '-')) +
        '<div style="height:4px;background:#F1E5D2;border-radius:99px;margin-top:5px;overflow:hidden">' +
        '<i style="display:block;height:100%;width:' + pctOf(a) + '%;background:' + a.color + '"></i></div>') +
      kv('최근', esc(a.last || '-') + ' <span style="color:#B49C85">(' + esc(ago(a.last_min)) + ')</span>') +
      (a.wait ? kv('대기', esc(a.wait)) : '') +
      (a.err ? kv('오류', '<span style="color:#D9363B">' + esc(a.err) + '</span>') : '') +
      (done ? '<div class="sec" style="margin:12px 2px 4px">방금 끝낸 일</div>' + done : '') +
      (out ? '<div class="sec" style="margin:12px 2px 4px">산출물·링크</div>' + out : '') +
      (recent ? '<div class="sec" style="margin:12px 2px 4px">최근 보고 원문</div>' + recent : '') +
      '<div class="closeb"><button type="button" id="sheetClose">닫기</button></div>';

    $('sheet').classList.add('show');
    $('sheet').setAttribute('aria-hidden', 'false');
    S.sheetOpen = true;
    $('sheetClose').addEventListener('click', closeSheet);
  }
  function kv(k, v) { return '<div class="kv"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'; }
  function closeSheet() {
    $('sheet').classList.remove('show');
    $('sheet').setAttribute('aria-hidden', 'true');
    S.sheetOpen = false;
  }

  /* ============================================================
     6) 탭·버튼
     ============================================================ */
  function setTab(tab) {
    S.tab = tab;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
    var stageWrap = $('stageWrap');
    stageWrap.classList.toggle('small', tab !== 'office');
    renderMain();
    if (S.renderer && S.renderer.resize) { try { S.renderer.resize(); } catch (e) { } }
    setTimeout(function () {
      if (S.renderer && S.renderer.labelPositions) placeLabels(S.renderer.labelPositions());
    }, 320);
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  /* ============================================================
     7) 시작
     ============================================================ */
  function boot() {
    S.agents = DEFAULT_AGENTS.slice();
    refreshLabelText();
    mountStage();
    renderHud();
    renderTicker();
    renderMain();

    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
    });
    $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) closeSheet(); });
    $('refreshBtn').addEventListener('click', function () {
      var btn = $('refreshBtn');
      btn.classList.add('spin');
      S.etag = null;
      fetchBoard().then(function () { setTimeout(function () { btn.classList.remove('spin'); }, 400); });
    });
    $('zoomBtn').addEventListener('click', function () {
      $('stageWrap').classList.toggle('small');
      setTimeout(function () {
        if (S.renderer && S.renderer.labelPositions) placeLabels(S.renderer.labelPositions());
      }, 320);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) fetchBoard();
    });

    fetchBoard();
    setInterval(function () { if (!document.hidden) fetchBoard(); }, POLL_MS);
    setTimeout(function () { var h = document.getElementById('hint'); if (h) h.classList.add('hide'); }, 8000);

    /* 이름표 위치: 3D에서 오는 콜백과 별개로 1초에 한 번 보정 */
    setInterval(function () {
      if (S.renderer && S.renderer.labelPositions) placeLabels(S.renderer.labelPositions());
    }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
