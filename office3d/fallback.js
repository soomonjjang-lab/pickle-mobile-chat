/* ============================================================
   fallback.js — WebGL을 못 쓸 때의 우드톤 아이소메트릭(Canvas2D)
   ------------------------------------------------------------
   scene.js와 같은 계약(window.Office3D 모양)을 제공합니다.
     mount / setState / focus / setQuality / dispose / pick / labelPositions
   Three.js가 없거나 WebGL 컨텍스트 생성이 실패하면 app.js가 이쪽을 씁니다.
   ============================================================ */
(function (global) {
  'use strict';

  var STATUS = { run: '#31D07A', wait: '#FFB020', err: '#FF5A5F', done: '#4C8DFF', idle: '#6B7688' };
  var STATUS_T = { run: '작업중', wait: '대기', err: '오류', done: '완료', idle: '유휴' };
  var RING_R = 3.15;
  var RING_DEG = { '6': 0, '1': 120, '5': 60, '3': 180, '2': 240, '4': 300 };
  var DEFAULT_AGENTS = [
    { id: '1', alias: '1번', dept: '본한방 관제실', color: '#4C8DFF' },
    { id: '2', alias: '2번', dept: '개발·자비스실', color: '#FF8A34' },
    { id: '3', alias: '3번', dept: '콘텐츠 스튜디오', color: '#A855F7' },
    { id: '4', alias: '4번', dept: '보안·이슈데스크', color: '#22C55E' },
    { id: '5', alias: '5번', dept: '커머스 데스크', color: '#06B6D4' },
    { id: '6', alias: '6번', dept: '뮤즈 부스', color: '#EC4899' },
    { id: 'gpt', alias: 'GPT', dept: '중앙 전광판', color: '#FFD166' }
  ];

  var F = {
    el: null, cv: null, ctx: null, raf: 0, t0: 0, w: 0, h: 0, dpr: 1,
    agents: [], state: {}, yaw: 0.16, tyaw: 0.16, dist: 1, tdist: 1,
    focusId: null, onLabels: null, onPick: null, raf0: 0, disposed: false,
    ledger: [], stats: {}, built: null, quality: 'high', lastSig: ''
  };

  function hexA(hex, a) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function proj(x, y, z) {
    var c = Math.cos(F.yaw), s = Math.sin(F.yaw);
    var rx = x * c - z * s, rz = x * s + z * c;
    var S = F.scale || 40;
    return { x: F.cx + rx * S, y: F.cy + rz * S * 0.55 - y * S * 0.95, rz: rz };
  }

  function poly(pts, fill, stroke) {
    if (!pts.length) return;
    var ctx = F.ctx;
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function box(x, y0, z, w, d, h, topCol, sideCol, rot) {
    var cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
    var b = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(function (p) {
      return [x + p[0] * cr - p[1] * sr, z + p[0] * sr + p[1] * cr];
    });
    var top = b.map(function (p) { return proj(p[0], y0 + h, p[1]); });
    var bot = b.map(function (p) { return proj(p[0], y0, p[1]); });
    var faces = [];
    for (var i = 0; i < 4; i++) {
      var j = (i + 1) % 4;
      faces.push({ rz: proj((b[i][0] + b[j][0]) / 2, y0, (b[i][1] + b[j][1]) / 2).rz, pts: [bot[i], bot[j], top[j], top[i]] });
    }
    faces.sort(function (p, q) { return q.rz - p.rz; });
    faces.forEach(function (f) { poly(f.pts, sideCol, hexA('#7A5A3C', .18)); });
    poly(top, topCol, hexA('#7A5A3C', .18));
    return top;
  }

  function rrect(x, y, w, h, r) {
    var ctx = F.ctx;
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function agentOf(id) {
    for (var i = 0; i < F.agents.length; i++) if (F.agents[i].id === id) return F.agents[i];
    return DEFAULT_AGENTS.filter(function (a) { return a.id === id; })[0];
  }
  function statusOf(id) {
    return (F.state[id] && F.state[id].status) || 'idle';
  }

  function drawAvatar(a, sx, sy, now) {
    var ctx = F.ctx, st = statusOf(a.id), col = a.color;
    var r = (F.scale || 40) / 40;
    var bob = Math.sin(now / 480 + (a.id.charCodeAt(0) || 3)) * 2 * r;
    var w = 15 * r, h = 20 * r;
    /* 그림자 */
    ctx.globalAlpha = .16; ctx.fillStyle = '#7A5A3C';
    ctx.beginPath(); ctx.ellipse(sx, sy + 1, w * .8, w * .32, 0, 0, 6.3); ctx.fill();
    ctx.globalAlpha = 1;
    /* 상태 링 */
    ctx.strokeStyle = STATUS[st] || STATUS.idle;
    ctx.globalAlpha = .85; ctx.lineWidth = 1.8 * r;
    ctx.beginPath(); ctx.ellipse(sx, sy, w * .95, w * .36, 0, 0, 6.3); ctx.stroke();
    if (st === 'run') {
      ctx.setLineDash([3, 4]); ctx.lineDashOffset = -(now / 60) % 7;
      ctx.globalAlpha = .5;
      ctx.beginPath(); ctx.ellipse(sx, sy, w * 1.3, w * .5, 0, 0, 6.3); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
    /* 몸통(피클) */
    rrect(sx - w / 2, sy - h - bob, w, h, w * .46);
    ctx.fillStyle = col; ctx.fill();
    ctx.strokeStyle = hexA('#5A4633', .22); ctx.lineWidth = 1; ctx.stroke();
    /* 오돌토돌 */
    ctx.fillStyle = hexA('#FFFFFF', .18);
    for (var i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(sx - w * .3 + (i % 2) * w * .5, sy - h * .75 + Math.floor(i / 2) * h * .34, w * .1, 0, 6.3);
      ctx.fill();
    }
    /* 얼굴 */
    ctx.fillStyle = '#FFFDF8';
    ctx.beginPath(); ctx.arc(sx - w * .18, sy - h * .72 - bob, w * .15, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + w * .18, sy - h * .72 - bob, w * .15, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#3B2C22';
    ctx.beginPath(); ctx.arc(sx - w * .17, sy - h * .72 - bob, w * .07, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + w * .19, sy - h * .72 - bob, w * .07, 0, 6.3); ctx.fill();
    /* 볼 */
    ctx.fillStyle = 'rgba(244,167,156,.85)';
    ctx.beginPath(); ctx.arc(sx - w * .34, sy - h * .58 - bob, w * .1, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + w * .34, sy - h * .58 - bob, w * .1, 0, 6.3); ctx.fill();
    /* 꼭지 */
    ctx.strokeStyle = '#78A566'; ctx.lineWidth = 1.6 * r;
    ctx.beginPath(); ctx.moveTo(sx, sy - h - bob); ctx.lineTo(sx, sy - h - bob - 4 * r); ctx.stroke();
  }

  function drawDesk(a, now) {
    var ctx = F.ctx;
    var deg = RING_DEG[a.id] !== undefined ? RING_DEG[a.id] : 0;
    var rad = deg * Math.PI / 180;
    var x = Math.cos(rad) * RING_R, z = Math.sin(rad) * RING_R;
    var rot = -rad + Math.PI / 2;
    var S = F.scale || 40;
    var st = statusOf(a.id), col = STATUS[st] || STATUS.idle;

    /* 바닥 무드 */
    var u = proj(x, 0, z);
    var g = ctx.createRadialGradient(u.x, u.y, 0, u.x, u.y, S * .95);
    g.addColorStop(0, hexA(a.color, .22)); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(u.x, u.y, S * .95, S * .45, 0, 0, 6.3); ctx.fill();

    /* 책상 다리 */
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        var lp = [x + sx * 0.7 * Math.cos(rot) - sz * 0.36 * Math.sin(rot), z + sx * 0.7 * Math.sin(rot) + sz * 0.36 * Math.cos(rot)];
        var p1 = proj(lp[0], 0, lp[1]), p2 = proj(lp[0], 0.70, lp[1]);
        ctx.strokeStyle = '#8A5C34'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      });
    });
    /* 상판 */
    box(x, 0.70, z, 1.62, 0.86, 0.09, '#C0874E', '#9A6532', rot);

    /* 모니터 (안쪽) — 상태색 화면 */
    var mx = x + Math.cos(rad) * 0.06, mz = z + Math.sin(rad) * 0.06;
    var mp = proj(mx, 0.79, mz);
    ctx.fillStyle = '#4A3A2E';
    ctx.fillRect(mp.x - 15, mp.y - 26, 30, 20);
    ctx.fillStyle = col;
    ctx.fillRect(mp.x - 13, mp.y - 24, 26, 16);
    ctx.globalAlpha = .25; ctx.fillStyle = '#FFF6E4';
    for (var ln = 0; ln < 3; ln++) ctx.fillRect(mp.x - 11, mp.y - 21 + ln * 4, 20 - ln * 5, 1.5);
    ctx.globalAlpha = 1;
    /* 키보드·머그 */
    var kp = proj(x - Math.cos(rad) * 0.16, 0.80, z - Math.sin(rad) * 0.16);
    ctx.fillStyle = '#F1E3CD'; ctx.fillRect(kp.x - 9, kp.y - 3, 18, 4);
    var mg = proj(x + Math.cos(rad + 1.1) * 0.55, 0.80, z + Math.sin(rad + 1.1) * 0.55);
    ctx.fillStyle = a.color; ctx.beginPath(); ctx.arc(mg.x, mg.y, 2.6, 0, 6.3); ctx.fill();

    /* 의자 + 캐릭터 (바깥쪽, 카메라 쪽) */
    var ap = proj(x - Math.cos(rad) * 0.62, 0, z - Math.sin(rad) * 0.62);
    drawAvatar(a, ap.x, ap.y, now);
  }

  function drawCenter(a, now) {
    var ctx = F.ctx, S = F.scale || 40;
    /* 단상 */
    box(0, 0, 0, 2.2, 2.2, 0.16, '#D2A87A', '#B98A5B', 0);
    box(0, 0.16, 0, 1.7, 1.7, 0.14, '#F3E3CB', '#DCC6A8', 0);
    var base = proj(0, 0.3, 0);
    /* 홀로그램 기둥 */
    var grad = ctx.createLinearGradient(0, base.y - S * 2.1, 0, base.y);
    grad.addColorStop(0, 'rgba(255,209,102,0)');
    grad.addColorStop(.55, 'rgba(255,209,102,.18)');
    grad.addColorStop(1, 'rgba(255,209,102,.05)');
    ctx.fillStyle = grad;
    ctx.fillRect(base.x - S * .55, base.y - S * 2.1, S * 1.1, S * 2.1);
    drawAvatar(a, base.x, base.y, now);
    /* 작은 간판 */
    var bx = base.x - 46, by = base.y - S * 1.75, bw = 92, bh = 22;
    rrect(bx, by, bw, bh, 6);
    var bg2 = ctx.createLinearGradient(bx, by, bx, by + bh);
    bg2.addColorStop(0, '#6B5540'); bg2.addColorStop(1, '#4A3A2E');
    ctx.fillStyle = bg2; ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,.6)'; ctx.lineWidth = 1; rrect(bx, by, bw, bh, 6); ctx.stroke();
    ctx.fillStyle = '#FFD98A';
    ctx.font = '900 9px -apple-system,"Malgun Gothic",system-ui,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('◉ 업무 전광판', bx + bw / 2, by + bh / 2 + 0.5);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  function draw() {
    var ctx = F.ctx;
    ctx.clearRect(0, 0, F.w, F.h);
    var bg = ctx.createLinearGradient(0, 0, 0, F.h);
    bg.addColorStop(0, '#FFF3DF'); bg.addColorStop(.62, '#F6E1C4'); bg.addColorStop(1, '#EBD2B2');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, F.w, F.h);

    var S = F.scale || 40;
    /* 바닥 */
    var fl = [proj(-5.6, 0, -4.7), proj(5.6, 0, -4.7), proj(5.6, 0, 4.7), proj(-5.6, 0, 4.7)];
    poly(fl, '#C79A6B', 'rgba(122,90,60,.25)');
    /* 마루 결 */
    ctx.save(); ctx.globalAlpha = .35; ctx.strokeStyle = '#A9764A'; ctx.lineWidth = 1;
    for (var zz = -4.5; zz <= 4.5; zz += .62) {
      var p1 = proj(-5.6, 0.01, zz), p2 = proj(5.6, 0.01, zz);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    ctx.restore();
    /* 러그 */
    var rc = proj(0, 0.02, 0);
    ctx.fillStyle = '#F0B9B0';
    ctx.beginPath(); ctx.ellipse(rc.x, rc.y, S * 2.35, S * 1.28, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#F8DCD0';
    ctx.beginPath(); ctx.ellipse(rc.x, rc.y - 1, S * 1.9, S * 1.05, 0, 0, 6.3); ctx.fill();

    /* 벽(뒤·왼쪽) */
    var wb = [proj(-5.7, 0, -4.7), proj(5.7, 0, -4.7), proj(5.7, 2.6, -4.7), proj(-5.7, 2.6, -4.7)];
    poly(wb, '#FFF6E8', 'rgba(200,170,130,.4)');
    var wl = [proj(-5.7, 0, -4.7), proj(-5.7, 0, 4.7), proj(-5.7, 2.6, 4.7), proj(-5.7, 2.6, -4.7)];
    poly(wl, '#FBF0DF', 'rgba(200,170,130,.4)');
    /* 창문·액자 */
    var win = [proj(-4.2, .9, -4.68), proj(-1.9, .9, -4.68), proj(-1.9, 2.2, -4.68), proj(-4.2, 2.2, -4.68)];
    poly(win, '#EAF6FF', 'rgba(200,170,130,.8)');
    [[0.3, 0.9, 1.2, 1.0, '#D8C7E8'], [1.9, 1.0, .8, .7, '#BFDCC6']].forEach(function (p) {
      var f = [proj(p[0], p[1], -4.66), proj(p[0] + p[2], p[1], -4.66), proj(p[0] + p[2], p[1] + p[3], -4.66), proj(p[0], p[1] + p[3], -4.66)];
      poly(f, p[4], 'rgba(200,170,130,.85)');
    });

    /* 자리들 — 먼 것부터 */
    var order = F.agents.filter(function (a) { return a.id !== 'gpt'; }).map(function (a) {
      var deg = RING_DEG[a.id] || 0, rad = deg * Math.PI / 180;
      return { a: a, rz: proj(Math.cos(rad) * RING_R, 0, Math.sin(rad) * RING_R).rz };
    }).sort(function (p, q) { return p.rz - q.rz; });
    /* 중앙은 자리들 사이 깊이에 */
    var center = agentOf('gpt');
    var drawnCenter = false;
    order.forEach(function (o) {
      if (!drawnCenter && o.rz > 0) { drawCenter(center, performance.now()); drawnCenter = true; }
      drawDesk(o.a, performance.now());
    });
    if (!drawnCenter) drawCenter(center, performance.now());

  }

  function loop() {
    if (F.disposed) return;
    F.raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    F.yaw += (F.tyaw - F.yaw) * 0.1;
    if (Math.abs(F.tyaw - F.yaw) > 1e-4) { /* 재계산 */ }
    draw();
  }

  function layout() {
    var r = F.el.getBoundingClientRect();
    F.w = Math.max(160, Math.round(r.width));
    F.h = Math.max(140, Math.round(r.height));
    F.dpr = Math.min(2, global.devicePixelRatio || 1);
    F.cv.width = Math.round(F.w * F.dpr);
    F.cv.height = Math.round(F.h * F.dpr);
    F.cv.style.width = F.w + 'px';
    F.cv.style.height = F.h + 'px';
    F.ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);
    F.scale = Math.min(F.w / 11.4, F.h / 8.0);
    F.cx = F.w / 2;
    F.cy = F.h * 0.63;
  }

  var api = {
    mount: function (el, opt) {
      opt = opt || {};
      F.el = el; F.onLabels = opt.onLabels || null; F.onPick = opt.onPick || null;
      F.agents = (opt.agents && opt.agents.length) ? opt.agents : DEFAULT_AGENTS;
      F.cv = document.createElement('canvas');
      el.appendChild(F.cv);
      F.ctx = F.cv.getContext('2d');
      layout();
      global.addEventListener('resize', layout);
      var ro = null;
      if (global.ResizeObserver) { ro = new ResizeObserver(layout); ro.observe(el); F._ro = ro; }

      /* 회전·클릭 */
      var dragging = false, lx = 0, moved = 0;
      F.cv.addEventListener('pointerdown', function (e) { dragging = true; lx = e.clientX; moved = 0; });
      F.cv.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - lx; lx = e.clientX; moved += Math.abs(dx);
        F.tyaw -= dx * 0.006;
      });
      F.cv.addEventListener('pointerup', function (e) {
        dragging = false;
        if (moved < 10) {
          var id = api.pick(e.clientX, e.clientY);
          if (F.onPick) F.onPick(id);
        }
      });
      F.disposed = false;
      loop();
      return api;
    },
    setState: function (st) {
      if (!st) return api;
      var m = {};
      (st.agents || []).forEach(function (a) { m[a.id] = a; });
      F.state = m;
      F.ledger = st.ledger || [];
      F.stats = st.stats || {};
      F.built = st.built || null;
      return api;
    },
    focus: function (id) {
      var deg = RING_DEG[id];
      if (id === 'gpt') F.tyaw = 0;
      else if (deg !== undefined) F.tyaw = Math.PI / 2 - (deg * Math.PI / 180);
      F.focusId = id;
      return api;
    },
    setQuality: function (q) { F.quality = q; return api; },
    pick: function (cx, cy) {
      var r = F.cv.getBoundingClientRect();
      var px = cx - r.left, py = cy - r.top, best = null, bd = 1e9;
      F.agents.forEach(function (a) {
        var deg = RING_DEG[a.id] || 0, rad = deg * Math.PI / 180;
        var x = a.id === 'gpt' ? 0 : Math.cos(rad) * RING_R;
        var z = a.id === 'gpt' ? 0 : Math.sin(rad) * RING_R;
        var p = proj(a.id === 'gpt' ? x : x + Math.cos(rad) * 0.6, 0.4, a.id === 'gpt' ? z : z + Math.sin(rad) * 0.6);
        var d = Math.hypot(p.x - px, p.y - py);
        var lim = (F.scale || 40) * (a.id === 'gpt' ? 1.5 : 0.95);
        if (d < lim && d < bd) { bd = d; best = a.id; }
      });
      return best;
    },
    labelPositions: function () {
      var out = [];
      F.agents.forEach(function (a) {
        var deg = RING_DEG[a.id] || 0, rad = deg * Math.PI / 180;
        var p;
        if (a.id === 'gpt') p = proj(0, 2.2, 0.3);
        else p = proj(Math.cos(rad) * RING_R + Math.cos(rad) * 0.62, 1.25, Math.sin(rad) * RING_R + Math.sin(rad) * 0.62);
        out.push({ id: a.id, x: p.x, y: p.y, z: p.rz });
      });
      return out;
    },
    dispose: function () {
      F.disposed = true;
      if (F.raf) cancelAnimationFrame(F.raf);
      global.removeEventListener('resize', layout);
      if (F._ro) { try { F._ro.disconnect(); } catch (e) { } }
      if (F.cv && F.cv.parentNode) F.cv.parentNode.removeChild(F.cv);
      return api;
    }
  };
  api.statusText = function (s) { return STATUS_T[s] || STATUS_T.idle; };
  api.statusColor = function (s) { return STATUS[s] || STATUS.idle; };
  global.Office3DFallback = api;
})(window);
