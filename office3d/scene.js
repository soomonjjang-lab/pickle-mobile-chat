/* ============================================================
   scene.js — 똘마니 오피스 · 따뜻한 우드톤 미니어처 3D (Three.js)
   ------------------------------------------------------------
   계약(교체 가능 파일):
     window.Office3D = {
       mount(el, opt)   // el: 캔버스를 넣을 요소, opt: {onLabels, onPick, quality}
       setState(state)  // 상태 규격 v1 (status/office.json 과 같은 모양)
       focus(id)        // 특정 자리를 화면 중심으로
       setQuality(q)    // 'high' | 'low'
       dispose()        // 자원 해제
       pick(x, y)       // CSS 픽셀 → 에이전트 id | null   (편의)
     }
   · 이 파일은 네트워크·GitHub·상태 계산을 하지 않습니다. 받은 상태만 그립니다.
   · 글자(이름표·전광판 아래 설명)는 화면 좌표로 그려요 — opt.onLabels(cb)로
     각 자리의 화면 위치를 넘겨 주면 app.js가 DOM 이름표를 붙입니다.
   · 외부 CDN 없음: vendor/three.min.js 동봉. WebGL 실패 시 app.js가
     fallback.js(Canvas2D 우드톤 아이소메트릭)로 넘깁니다.
   ============================================================ */
(function (global) {
  'use strict';

  var STATUS = { run: '#31D07A', wait: '#FFB020', err: '#FF5A5F', done: '#4C8DFF', idle: '#6B7688' };
  var STATUS_T = { run: '작업중', wait: '대기', err: '오류', done: '완료', idle: '유휴' };

  /* 자리 배치 — 중앙 단상을 가운데 두고 6개 책상이 넓은 부채꼴(앞 2 · 중간 2 · 뒤 2)로
     펼쳐진다. 앞 가운데는 비워 두어 카메라가 단상을 바로 본다. */
  var RING_POS = {
    '1': [-3.05, 2.10], '2': [3.05, 2.10],     /* 앞줄(카메라 쪽) */
    '3': [-3.35, -0.50], '4': [3.35, -0.50],   /* 가운데 줄 */
    '5': [-2.10, -2.50], '6': [2.10, -2.50]    /* 뒤줄 */
  };
  var RING_DEG = { '1': 145.5, '2': 34.5, '3': 188.5, '4': 351.5, '5': 230.0, '6': 310.0 };
  var DESK_SCALE = 1.16;        /* 책상·모니터·의자·캐릭터를 통째로 키운다 */
  var PICKLE_SCALE = 1.32;      /* 그 위에 캐릭터를 한 번 더 */
  var PODIUM_SCALE = 1.12;      /* 중앙 단상은 조금만 — 그래도 가장 눈에 띄게 */
  var ROOM_W = 14.6;
  var ROOM_Z0 = -4.9, ROOM_Z1 = 7.8;          /* 마루 앞뒤 끝 — 앞마당 넓게 */
  var ROOM_D = ROOM_Z1 - ROOM_Z0, ROOM_ZC = (ROOM_Z0 + ROOM_Z1) / 2;
  var DEFAULT_AGENTS = [
    { id: '1', alias: '1번', dept: '본한방 관제실', color: '#4C8DFF' },
    { id: '2', alias: '2번', dept: '개발·자비스실', color: '#FF8A34' },
    { id: '3', alias: '3번', dept: '콘텐츠 스튜디오', color: '#A855F7' },
    { id: '4', alias: '4번', dept: '보안·이슈데스크', color: '#22C55E' },
    { id: '5', alias: '5번', dept: '커머스 데스크', color: '#06B6D4' },
    { id: '6', alias: '6번', dept: '뮤즈 부스', color: '#EC4899' },
    { id: 'gpt', alias: 'GPT', dept: '중앙 전광판', color: '#FFD166' }
  ];

  /* 우드톤 팔레트 */
  var C = {
    floorA: 0xB98551, floorB: 0xA97445, floorC: 0xC79563, seam: 0x8A6034,
    wall: 0xFFF3E2, wallLow: 0xF2D6B8, trim: 0xDFBB94, base: 0xE4CBA8,
    deskTop: 0xB2763F, deskTop2: 0xC0874E, deskLeg: 0x9A6532,
    cream: 0xF7E9D2, cream2: 0xEFDCC0,
    metal: 0x8E8478, screen: 0x3A3A44, dark: 0x4A3A2E,
    leaf: 0x7FA36B, leaf2: 0x93B77A, pot: 0xC98A6B,
    pink: 0xEEACA2, mint: 0xB2D4BC, sky: 0xB4CCE4, butter: 0xF3D794, lilac: 0xCFBAE4,
    glass: 0xDFF0F7, gold: 0xFFD166
  };

  function hexToInt(h) { return parseInt(String(h).replace('#', ''), 16); }
  /* r134에는 색 관리가 없어 sRGB로 준 색을 선형으로 바꿔야 화면이 바래지 않는다 */
  function C3(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function shade(hex, k) {
    var r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    r = Math.max(0, Math.min(255, Math.round(r * k)));
    g = Math.max(0, Math.min(255, Math.round(g * k)));
    b = Math.max(0, Math.min(255, Math.round(b * k)));
    return (r << 16) | (g << 8) | b;
  }

  var S = {
    renderer: null, scene: null, camera: null, root: null,
    el: null, canvas: null, raf: 0, t0: 0, t: 0,
    quality: 'high', dpr: 1, w: 1, h: 1,
    agents: [], seats: {}, gpt: null,
    onLabels: null, onPick: null,
    state: null, focusId: null,
    cam: { yaw: 0.02, pitch: 0.70, dist: 13.0, tyaw: 0.02, tpitch: 0.70, tdist: 13.0, target: null },
    drift: true, motes: null, billboard: null, bbTex: null, bbCanvas: null, bbCtx: null,
    rings: [], pickables: [], disposed: false, lowFrame: 0, labelTick: 0,
    lastStateSig: '', pulse: 0, hintDone: false, reduced: false
  };

  /* ---------------- 작은 빌더들 ---------------- */
  function box(w, h, d, color, opt) {
    var m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: C3(color),
        roughness: opt && opt.rough !== undefined ? opt.rough : 0.82,
        metalness: opt && opt.metal !== undefined ? opt.metal : 0.0,
        emissive: C3(opt && opt.emissive !== undefined ? opt.emissive : 0x000000),
        emissiveIntensity: opt && opt.ei !== undefined ? opt.ei : 1,
        transparent: !!(opt && opt.transparent),
        opacity: opt && opt.opacity !== undefined ? opt.opacity : 1
      })
    );
    m.castShadow = !(opt && opt.noShadow);
    m.receiveShadow = !(opt && opt.noShadow);
    return m;
  }
  function put(parent, mesh, x, y, z) {
    mesh.position.set(x || 0, y || 0, z || 0);
    parent.add(mesh);
    return mesh;
  }
  function cyl(rt, rb, h, color, seg, opt) {
    var m = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, h, seg || 16),
      new THREE.MeshStandardMaterial({
        color: C3(color),
        roughness: opt && opt.rough !== undefined ? opt.rough : 0.8,
        metalness: opt && opt.metal !== undefined ? opt.metal : 0,
        transparent: !!(opt && opt.transparent),
        opacity: opt && opt.opacity !== undefined ? opt.opacity : 1,
        emissive: C3(opt && opt.emissive !== undefined ? opt.emissive : 0),
        emissiveIntensity: opt && opt.ei !== undefined ? opt.ei : 1
      })
    );
    m.castShadow = !(opt && opt.noShadow);
    m.receiveShadow = !(opt && opt.noShadow);
    return m;
  }
  function sph(r, color, opt) {
    var m = new THREE.Mesh(
      new THREE.SphereGeometry(r, opt && opt.seg || 16, opt && opt.segY || 12),
      new THREE.MeshStandardMaterial({
        color: C3(color),
        roughness: opt && opt.rough !== undefined ? opt.rough : 0.7,
        metalness: 0,
        emissive: C3(opt && opt.emissive !== undefined ? opt.emissive : 0),
        emissiveIntensity: opt && opt.ei !== undefined ? opt.ei : 1
      })
    );
    if (!(opt && opt.noShadow)) { m.castShadow = true; m.receiveShadow = true; }
    return m;
  }

  /* ---------------- 방 ---------------- */
  function buildRoom() {
    var g = new THREE.Group();

    /* 바닥 원목 마루 */
    var base = box(ROOM_W, 0.26, ROOM_D + 0.2, C.floorB, { noShadow: true });
    base.position.set(0, -0.14, ROOM_ZC); base.receiveShadow = true; g.add(base);

    var plankD = 0.60, n = Math.round(ROOM_D / plankD), tones = [C.floorA, C.floorC, C.floorB];
    for (var i = 0; i < n; i++) {
      var z = ROOM_Z0 + 0.15 + i * plankD + plankD / 2;
      var p = box(ROOM_W - 0.1, 0.06, plankD - 0.012, tones[i % 3], { rough: 0.92, noShadow: true });
      p.position.set(0, 0.01, z);
      p.receiveShadow = true;
      g.add(p);
      /* 나뭇결 — 가는 홈 */
      var seam = box(ROOM_W - 0.1, 0.012, 0.012, C.seam, { rough: 1, noShadow: true });
      seam.position.set(0, 0.045, z + plankD / 2 - 0.006);
      g.add(seam);
    }
    /* 마루 널 이음(세로) */
    for (var j = 0; j < 8; j++) {
      var x = -6.65 + j * 1.95;
      for (var k = 0; k < n; k++) {
        if ((j + k) % 3 !== 0) continue;
        var cut = box(0.012, 0.012, 0.34, C.seam, { rough: 1, noShadow: true });
        cut.position.set(x, 0.046, ROOM_Z0 + 0.15 + k * 0.60 + 0.3);
        g.add(cut);
      }
    }

    /* 벽 — 뒤(z-)과 왼쪽(x-) 두 면만 (미니어처 하우스 시점) */
    var wallBack = box(ROOM_W, 4.15, 0.22, C.wall, { rough: 0.95 });
    wallBack.position.set(0, 2.075, -4.9); g.add(wallBack);
    var wallLeft = box(0.22, 4.15, ROOM_D, C.wall, { rough: 0.95 });
    wallLeft.position.set(-ROOM_W / 2 + 0.1, 2.075, ROOM_ZC); g.add(wallLeft);
    /* 천장목 몰딩 */
    var railTop = box(ROOM_W, 0.12, 0.26, C.trim, { rough: 0.9 });
    railTop.position.set(0, 3.92, -4.78); g.add(railTop);
    var railTopL = box(0.26, 0.12, ROOM_D, C.trim, { rough: 0.9 });
    railTopL.position.set(-ROOM_W / 2 + 0.24, 3.92, ROOM_ZC); g.add(railTopL);
    /* 하단 우드 패널(웨인스코트) */
    var wb = box(ROOM_W, 0.92, 0.06, C.wallLow, { rough: 0.9 });
    wb.position.set(0, 0.46, -4.78); g.add(wb);
    var wl = box(0.06, 0.92, ROOM_D, C.wallLow, { rough: 0.9 });
    wl.position.set(-ROOM_W / 2 + 0.22, 0.46, ROOM_ZC); g.add(wl);
    /* 걸레받이 */
    var s1 = box(ROOM_W, 0.1, 0.1, C.trim, { rough: 0.95 });
    s1.position.set(0, 0.05, -4.75); g.add(s1);
    var s2 = box(0.1, 0.1, ROOM_D, C.trim, { rough: 0.95 });
    s2.position.set(-ROOM_W / 2 + 0.25, 0.05, ROOM_ZC); g.add(s2);
    /* 패널 몰딩 */
    for (var m = 0; m < 8; m++) {
      var fr = box(1.55, 0.62, 0.03, C.cream2, { rough: 0.9 });
      fr.position.set(-6.3 + m * 1.80, 0.5, -4.75); g.add(fr);
    }

    /* 창문 (뒤 벽 왼쪽) — 따뜻한 빛 */
    var winG = new THREE.Group();
    var glass = box(2.3, 1.5, 0.05, C.glass, { rough: 0.25, emissive: 0xFFF3D0, ei: 0.55, noShadow: true });
    winG.add(glass);
    var fr1 = box(2.5, 0.1, 0.1, C.trim); fr1.position.y = 0.8; winG.add(fr1);
    var fr2 = box(2.5, 0.1, 0.1, C.trim); fr2.position.y = -0.8; winG.add(fr2);
    var fr3 = box(0.1, 1.7, 0.1, C.trim); fr3.position.x = -1.2; winG.add(fr3);
    var fr4 = box(0.1, 1.7, 0.1, C.trim); fr4.position.x = 1.2; winG.add(fr4);
    var fr5 = box(0.07, 1.6, 0.08, C.trim); winG.add(fr5);
    var fr6 = box(2.4, 0.07, 0.08, C.trim); winG.add(fr6);
    /* 커튼 */
    var cur1 = box(0.28, 1.85, 0.12, C.pink, { rough: 0.95 });
    cur1.position.set(-1.34, 0, 0.12); winG.add(cur1);
    var cur2 = box(0.28, 1.85, 0.12, C.pink, { rough: 0.95 });
    cur2.position.set(1.34, 0, 0.12); winG.add(cur2);
    winG.position.set(-3.35, 1.95, -4.7);
    g.add(winG);

    /* 벽시계 */
    var clock = new THREE.Group();
    var face = cyl(0.30, 0.30, 0.06, 0xFFFBF2, 24);
    face.rotation.x = Math.PI / 2; face.position.z = 0.03; clock.add(face);
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.035, 8, 24),
      new THREE.MeshStandardMaterial({ color: C3(C.deskLeg), roughness: 0.7 }));
    rim.position.z = 0.06; clock.add(rim);
    var h1 = box(0.02, 0.16, 0.01, C.dark, { noShadow: true }); h1.position.set(0, 0.07, 0.07); clock.add(h1);
    var h2 = box(0.12, 0.02, 0.01, C.dark, { noShadow: true }); h2.position.set(0.05, 0, 0.07); clock.add(h2);
    clock.position.set(-0.9, 2.45, -4.72);
    g.add(clock);

    /* 액자 3개 */
    var pics = [
      { c: C.lilac, x: 1.3, y: 2.3, w: 1.0, h: 0.72 },
      { c: C.mint, x: 2.7, y: 2.32, w: 0.76, h: 0.56 },
      { c: C.butter, x: 3.9, y: 2.3, w: 0.6, h: 0.78 }
    ];
    pics.forEach(function (p) {
      var f = box(p.w + 0.1, p.h + 0.1, 0.05, C.trim);
      f.position.set(p.x, p.y, -4.74); g.add(f);
      var inner = box(p.w, p.h, 0.02, p.c, { rough: 0.95, noShadow: true });
      inner.position.set(p.x, p.y, -4.70); g.add(inner);
      var art = box(p.w * 0.6, p.h * 0.34, 0.01, 0xFFFBF2, { noShadow: true });
      art.position.set(p.x, p.y - 0.06, -4.68); g.add(art);
    });

    /* 선반 + 책 */
    var sh = box(1.9, 0.07, 0.34, C.deskTop); sh.position.set(6.15, 1.55, -4.62); g.add(sh);
    var books = [C.pink, C.mint, C.sky, C.butter, C.lilac, C.leaf2, C.pink];
    for (var b = 0; b < 7; b++) {
      var bk = box(0.11, 0.34 + (b % 3) * 0.03, 0.24, books[b], { rough: 0.9 });
      bk.position.set(5.33 + b * 0.13, 1.76, -4.62);
      bk.rotation.z = (b === 2 || b === 5) ? 0.16 : 0;
      g.add(bk);
    }
    /* 화분 (뒤 벽 모서리) */
    g.add(makePlant(6.6, 0, -4.25, 1.3, C.pot));
    g.add(makePlant(-6.55, 0, -4.2, 1.25, 0xB98363));
    g.add(makePlant(-6.9, 0, 0.6, 1.05, C.pot));

    /* 가운데 러그 */
    var rug = cyl(2.55, 2.55, 0.035, C.pink, 40, { rough: 1, noShadow: true });
    rug.position.y = 0.055; rug.receiveShadow = true; g.add(rug);
    var rug2 = cyl(2.15, 2.15, 0.04, 0xF8DCD0, 40, { rough: 1, noShadow: true });
    rug2.position.y = 0.062; g.add(rug2);
    var rug3 = new THREE.Mesh(new THREE.TorusGeometry(2.36, 0.03, 6, 44),
      new THREE.MeshStandardMaterial({ color: C3(0xE8B7A6), roughness: 1 }));
    rug3.rotation.x = Math.PI / 2; rug3.position.y = 0.075; g.add(rug3);

    g.add(buildProps());

    /* 책상 사이 낮은 파티션 — 양쪽 끝에 두 개 */
    [-1, 1].forEach(function (sx) {
      var pl = box(1.2, 0.62, 0.10, C.mint, { rough: 0.95 });
      pl.position.set(sx * 5.45, 0.36, 0.95);
      pl.rotation.y = sx * 0.42;
      g.add(pl);
      var plTop = box(1.26, 0.07, 0.16, C.leaf2, { rough: 0.9 });
      plTop.position.set(sx * 5.45, 0.70, 0.95);
      plTop.rotation.y = sx * 0.42;
      g.add(plTop);
    });
    return g;
  }


  /* ---------------- 아기자기 소품 ---------------- */
  function buildProps() {
    var g = new THREE.Group();

    /* 뒤 벽 전구줄 */
    var bulbs = new THREE.Group();
    for (var i = 0; i < 30; i++) {
      var t = i / 29;
      var x = -6.8 + t * 13.6;
      var sag = Math.sin(t * Math.PI) * 0.16;
      var bulb = sph(0.045, 0xFFF0C4, { seg: 8, segY: 6, emissive: 0xFFE3A0, ei: 1.2, noShadow: true });
      bulb.position.set(x, 2.92 - sag, -4.66);
      bulbs.add(bulb);
    }
    g.add(bulbs);
    S.bulbs = bulbs;

    /* 소파 (왼쪽 앞) */
    var sofa = new THREE.Group();
    var seat = box(1.3, 0.26, 0.62, C.mint, { rough: 0.9 }); seat.position.y = 0.30; sofa.add(seat);
    var back = box(1.3, 0.5, 0.16, shade(C.mint, 0.92), { rough: 0.9 }); back.position.set(0, 0.56, -0.24); sofa.add(back);
    [-1, 1].forEach(function (s2) {
      var arm = box(0.16, 0.34, 0.62, shade(C.mint, 0.95), { rough: 0.9 });
      arm.position.set(0.65 * s2, 0.42, 0); sofa.add(arm);
      var leg = cyl(0.03, 0.03, 0.16, C.deskLeg, 8);
      leg.position.set(0.55 * s2, 0.08, 0.24); sofa.add(leg);
      var leg2 = cyl(0.03, 0.03, 0.16, C.deskLeg, 8);
      leg2.position.set(0.55 * s2, 0.08, -0.24); sofa.add(leg2);
    });
    var c1 = box(0.34, 0.30, 0.12, C.butter, { rough: 0.95 }); c1.position.set(-0.28, 0.52, -0.10); c1.rotation.z = 0.12; sofa.add(c1);
    var c2 = box(0.30, 0.26, 0.12, C.pink, { rough: 0.95 }); c2.position.set(0.22, 0.50, -0.10); c2.rotation.z = -0.14; sofa.add(c2);
    sofa.position.set(-6.05, 0, -1.2);
    sofa.rotation.y = 1.55;
    g.add(sofa);

    /* 낮은 탁자 + 머그 (소파 앞) */
    var table = new THREE.Group();
    var tt = cyl(0.52, 0.52, 0.06, C.deskTop, 24); tt.position.y = 0.42; table.add(tt);
    var tl = cyl(0.05, 0.05, 0.42, C.deskLeg, 8); tl.position.y = 0.21; table.add(tl);
    var tb = cyl(0.24, 0.26, 0.03, C.deskLeg, 16); tb.position.y = 0.02; table.add(tb);
    var m1 = cyl(0.05, 0.045, 0.09, C.pink, 12); m1.position.set(0.16, 0.49, 0.10); table.add(m1);
    var m2 = cyl(0.05, 0.045, 0.09, C.sky, 12); m2.position.set(-0.14, 0.49, -0.08); table.add(m2);
    var mag = box(0.24, 0.02, 0.16, C.cream2, { rough: 0.9 }); mag.position.set(-0.02, 0.47, 0.24); mag.rotation.y = 0.3; table.add(mag);
    table.position.set(-5.05, 0, -1.1);
    g.add(table);

    /* 바닥 스탠드 (왼쪽) */
    var fl = new THREE.Group();
    var fb = cyl(0.17, 0.19, 0.04, C.deskLeg, 16); fl.add(fb);
    var fp = cyl(0.02, 0.02, 1.7, C.metal, 8); fp.position.y = 0.85; fl.add(fp);
    var fs = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.26, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: C3(C.butter), roughness: 0.65, side: THREE.DoubleSide, emissive: C3(0xFFE6B8), emissiveIntensity: 0.6 }));
    fs.position.y = 1.72; fl.add(fs);
    var flt = new THREE.PointLight(0xFFDCA8, S.quality === 'low' ? 0 : 0.6, 4.5, 2);
    flt.position.set(0, 1.6, 0); fl.add(flt);
    fl.position.set(-6.85, 0, -0.35);
    g.add(fl);

    /* 앞마당 라운지 — 넓어진 마루 앞쪽을 채운다 */
    var lrug = cyl(1.45, 1.45, 0.03, 0xDFC7A8, 40, { rough: 1, noShadow: true });
    lrug.position.set(-0.4, 0.05, 4.15); lrug.receiveShadow = true; g.add(lrug);
    var lrug2 = cyl(1.2, 1.2, 0.035, 0xEFDCC2, 40, { rough: 1, noShadow: true });
    lrug2.position.set(-0.4, 0.056, 4.15); g.add(lrug2);

    /* 둥근 다과 탁자 + 의자 2 */
    var lounge = new THREE.Group();
    var lt = cyl(0.78, 0.78, 0.07, C.deskTop, 28); lt.position.y = 0.47; lounge.add(lt);
    var ltp = cyl(0.62, 0.62, 0.05, C.deskTop2, 28); ltp.position.y = 0.44; lounge.add(ltp);
    var lst = cyl(0.06, 0.07, 0.44, C.deskLeg, 10); lst.position.y = 0.22; lounge.add(lst);
    var lbf = cyl(0.30, 0.32, 0.04, C.deskLeg, 18); lbf.position.y = 0.03; lounge.add(lbf);
    var lm1 = cyl(0.055, 0.05, 0.09, C.pink, 12); lm1.position.set(0.22, 0.55, 0.16); lounge.add(lm1);
    var lm2 = cyl(0.055, 0.05, 0.09, C.mint, 12); lm2.position.set(-0.2, 0.55, -0.12); lounge.add(lm2);
    var lpaper = box(0.3, 0.02, 0.22, 0xFFFDF6, { rough: 0.95 }); lpaper.position.set(0.02, 0.52, -0.28); lpaper.rotation.y = 0.3; lounge.add(lpaper);
    lounge.position.set(-0.4, 0, 4.15);
    g.add(lounge);

    /* 낮은 원형 스툴 2 */
    [[1.45, 3.75], [-2.15, 4.35]].forEach(function (sp) {
      var st = new THREE.Group();
      var sTop = cyl(0.30, 0.30, 0.10, C.butter, 20); sTop.position.y = 0.34; st.add(sTop);
      var sLeg = cyl(0.05, 0.06, 0.30, C.deskLeg, 10); sLeg.position.y = 0.16; st.add(sLeg);
      var sBase = cyl(0.19, 0.21, 0.03, C.deskLeg, 16); sBase.position.y = 0.02; st.add(sBase);
      st.position.set(sp[0], 0, sp[1]);
      g.add(st);
    });

    /* 앞 화분 */
    g.add(makePlant(6.3, 0, 1.4, 1.15, C.pot));
    g.add(makePlant(-3.15, 0, 5.55, 1.05, 0xC98A6B));
    g.add(makePlant(2.85, 0, 5.65, 0.95, 0xB98363));
    g.add(makePlant(6.0, 0, 4.9, 1.25, C.pot));

    /* 앞 오른쪽 캐비닛 + 프린터 */
    var cab = new THREE.Group();
    var cbody = box(1.45, 0.86, 0.56, C.cream2, { rough: 0.88 });
    cbody.position.y = 0.43; cab.add(cbody);
    var ctop = box(1.55, 0.07, 0.64, C.deskTop2, { rough: 0.8 });
    ctop.position.y = 0.89; cab.add(ctop);
    [0.30, 0.58].forEach(function (yy) {
      var dr = box(1.24, 0.02, 0.5, C.trim, { rough: 0.85, noShadow: true });
      dr.position.set(0, yy, 0.04); cab.add(dr);
    });
    var ptr = box(0.62, 0.26, 0.46, C.sky, { rough: 0.6 });
    ptr.position.set(-0.1, 1.06, 0.02); cab.add(ptr);
    var slot = box(0.5, 0.03, 0.02, 0xDCEBF6, { rough: 0.5, noShadow: true });
    slot.position.set(-0.1, 1.12, 0.25); cab.add(slot);
    cab.position.set(4.75, 0, 5.05);
    cab.rotation.y = -0.35;
    g.add(cab);

    /* 벽 쪽 책장 */
    var shelf = new THREE.Group();
    var body = box(1.7, 1.5, 0.34, C.deskTop, { rough: 0.85 });
    body.position.y = 0.75; shelf.add(body);
    for (var r2 = 0; r2 < 3; r2++) {
      var b2 = box(1.56, 0.04, 0.30, C.cream2, { rough: 0.9 });
      b2.position.set(0, 0.42 + r2 * 0.44, 0.02); shelf.add(b2);
      for (var k2 = 0; k2 < 5; k2++) {
        var cols = [C.pink, C.sky, C.mint, C.butter, C.lilac];
        var bk = box(0.2, 0.30, 0.2, cols[(r2 + k2) % 5], { rough: 0.9 });
        bk.position.set(-0.56 + k2 * 0.28, 0.62 + r2 * 0.44, 0.02);
        shelf.add(bk);
      }
    }
    shelf.position.set(-6.9, 0, -2.4);
    shelf.rotation.y = Math.PI / 2;
    g.add(shelf);

    return g;
  }

  function makePlant(x, y, z, scale, potColor) {
    var g = new THREE.Group();
    var pot = cyl(0.17, 0.13, 0.26, potColor || C.pot, 14, { rough: 0.9 });
    pot.position.y = 0.13; g.add(pot);
    var soil = cyl(0.155, 0.155, 0.03, 0x6B4F3A, 14, { noShadow: true });
    soil.position.y = 0.26; g.add(soil);
    var stem = cyl(0.018, 0.022, 0.36, 0x7A6A4F, 6);
    stem.position.y = 0.45; g.add(stem);
    for (var i = 0; i < 5; i++) {
      var a = i * 1.35;
      var lf = sph(0.13 + (i % 2) * 0.035, i % 2 ? C.leaf : C.leaf2, { seg: 10 });
      lf.scale.set(1, 0.72, 1);
      lf.position.set(Math.cos(a) * 0.13, 0.56 + (i % 3) * 0.075, Math.sin(a) * 0.13);
      g.add(lf);
    }
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    return g;
  }

  /* ---------------- 피클 캐릭터 ---------------- */
  function makePickle(colorHex, optsAr) {
    var o = optsAr || {};
    var g = new THREE.Group();
    var col = colorHex;
    var body = sph(0.30, col, { seg: 20, segY: 16, rough: 0.68 });
    body.scale.set(0.95, 1.32, 0.90);
    body.position.y = 0.40;
    g.add(body);
    /* 오돌토돌 */
    var bumpCol = shade(col, 0.82);
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * Math.PI * 2 + 0.3;
      var bp = sph(0.038, bumpCol, { seg: 8, segY: 6, noShadow: true });
      bp.position.set(Math.cos(a) * 0.255, 0.46 + Math.sin(i * 1.7) * 0.16, Math.sin(a) * 0.235);
      bp.scale.set(1, 1, 0.45);
      bp.rotation.y = -a;
      g.add(bp);
    }
    /* 꼭지 */
    var stem = cyl(0.026, 0.036, 0.09, 0x78A566, 8);
    stem.position.y = 0.83; g.add(stem);
    var leaf = sph(0.06, 0x8CBF74, { seg: 10 });
    leaf.scale.set(1, 0.45, 1.5); leaf.position.set(0.05, 0.87, 0.01); g.add(leaf);
    /* 눈 */
    var eyeW = 0xFFFDF8, pupil = 0x3B2C22;
    [-1, 1].forEach(function (s) {
      var e = sph(0.062, eyeW, { seg: 12, segY: 10, rough: 0.35 });
      e.position.set(0.105 * s, 0.50, 0.235); e.scale.set(1, 1.06, 0.7); g.add(e);
      var p = sph(0.030, pupil, { seg: 10, segY: 8, rough: 0.25 });
      p.position.set(0.108 * s, 0.50, 0.278); p.scale.set(1, 1, 0.6); g.add(p);
      var gl = sph(0.010, 0xFFFFFF, { seg: 6, segY: 6, noShadow: true });
      gl.position.set(0.118 * s, 0.517, 0.292); g.add(gl);
      /* 볼 */
      var cheek = sph(0.048, 0xF4A79C, { seg: 10, noShadow: true });
      cheek.position.set(0.175 * s, 0.44, 0.205); cheek.scale.set(1, 0.72, 0.4); g.add(cheek);
    });
    /* 입 */
    var mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.011, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: C3(0x6B4030), roughness: 0.6 })
    );
    mouth.rotation.set(0, 0, Math.PI);
    mouth.position.set(0, 0.415, 0.265);
    g.add(mouth);
    /* 팔 */
    [-1, 1].forEach(function (s) {
      var arm = sph(0.068, col, { seg: 10, rough: 0.7 });
      arm.scale.set(0.78, 1.5, 0.78);
      arm.position.set(0.285 * s, 0.38, 0.03);
      arm.rotation.z = s * 0.22;
      g.add(arm);
    });
    /* 발 */
    [-1, 1].forEach(function (s) {
      var ft = sph(0.07, shade(col, 0.9), { seg: 10, noShadow: true });
      ft.scale.set(1, 0.55, 1.35);
      ft.position.set(0.11 * s, 0.04, 0.06);
      g.add(ft);
    });
    g.userData.mouth = mouth;
    g.userData.baseY = 0;
    if (o.scale) g.scale.setScalar(o.scale);
    return g;
  }

  /* ---------------- 책상 한 자리 ---------------- */
  function makeDesk(agent, deg) {
    var g = new THREE.Group();
    var pos = RING_POS[agent.id] || [0, -RING_POS['1'][1]];
    var px = pos[0], pz = pos[1];
    g.position.set(px, 0, pz);
    g.rotation.y = Math.atan2(-px, -pz);   /* 로컬 +z = 중앙 방향 */
    g.scale.setScalar(DESK_SCALE);

    var accent = hexToInt(agent.color || '#C9B9A6');
    var HZ = -0.80;                       /* 앉는 쪽(바깥) */

    /* 책상 상판 */
    var topM = box(1.62, 0.08, 0.86, C.deskTop, { rough: 0.72 });
    topM.position.y = 0.74; g.add(topM);
    var edge = box(1.66, 0.045, 0.90, C.deskTop2, { rough: 0.75 });
    edge.position.y = 0.70; g.add(edge);
    /* 다리·옆판 */
    [-1, 1].forEach(function (s) {
      var side = box(0.07, 0.66, 0.78, C.cream, { rough: 0.85 });
      side.position.set(0.73 * s, 0.37, 0); g.add(side);
      var leg = cyl(0.035, 0.035, 0.34, C.deskLeg, 8);
      leg.position.set(0.73 * s, 0.17, 0.32); g.add(leg);
      var leg2 = cyl(0.035, 0.035, 0.34, C.deskLeg, 8);
      leg2.position.set(0.73 * s, 0.17, -0.32); g.add(leg2);
    });
    /* 서랍 (앉는 쪽) */
    var drawer = box(0.52, 0.18, 0.06, C.cream2, { rough: 0.85 });
    drawer.position.set(0, 0.56, -0.44); g.add(drawer);
    var knob = sph(0.028, C.deskLeg, { seg: 8 });
    knob.position.set(0, 0.56, -0.48); g.add(knob);

    /* 듀얼 모니터 — 화면은 앉은 사람(-z) 쪽을 향한다 */
    function monitor(x, z, ry, w, h) {
      var mg = new THREE.Group();
      var bezel = box(w, h, 0.045, C.screen, { rough: 0.5, metal: 0.15, emissive: accent, ei: 0.28 });
      mg.add(bezel);
      var scr = box(w - 0.06, h - 0.06, 0.012, 0xEAF6FF, {
        rough: 0.35, emissive: accent, ei: 1.0, noShadow: true
      });
      scr.position.z = 0.03;
      scr.material.side = THREE.DoubleSide;
      mg.add(scr);
      var stand = box(0.06, 0.18, 0.04, C.metal, { rough: 0.5, metal: 0.3 });
      stand.position.y = -h / 2 - 0.09; mg.add(stand);
      var foot = box(0.28, 0.02, 0.16, C.metal, { rough: 0.5, metal: 0.3 });
      foot.position.y = -h / 2 - 0.17; mg.add(foot);
      mg.position.set(x, 0.95, z);
      mg.rotation.y = ry;
      mg.userData.screen = scr;
      mg.userData.bezel = bezel;
      g.add(mg);
      return mg;
    }
    var monA = monitor(-0.30, 0.12, Math.PI + 0.14, 0.68, 0.42);
    var monB = monitor(0.34, 0.16, Math.PI - 0.24, 0.56, 0.34);

    /* 키보드·마우스·머그·서류 */
    var kb = box(0.46, 0.022, 0.15, 0xF3E7D4, { rough: 0.55 });
    kb.position.set(-0.02, 0.80, -0.16); kb.rotation.x = -0.05; g.add(kb);
    for (var r = 0; r < 3; r++) {
      var row = box(0.40, 0.006, 0.026, 0xDCCDB6, { rough: 0.6, noShadow: true });
      row.position.set(-0.02, 0.812, -0.11 - r * 0.042); g.add(row);
    }
    var mouse = sph(0.045, 0xF7EDDC, { seg: 10, rough: 0.5 });
    mouse.scale.set(1, 0.55, 1.4); mouse.position.set(0.34, 0.80, -0.18); g.add(mouse);

    var mug = cyl(0.056, 0.05, 0.10, accent, 14, { rough: 0.5 });
    mug.position.set(0.55, 0.83, -0.12); g.add(mug);
    var coffee = cyl(0.05, 0.05, 0.012, 0x8A5A38, 12, { noShadow: true });
    coffee.position.set(0.55, 0.878, -0.12); g.add(coffee);
    var handle = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.011, 6, 12),
      new THREE.MeshStandardMaterial({ color: C3(accent), roughness: 0.5 }));
    handle.position.set(0.61, 0.83, -0.12); handle.rotation.y = Math.PI / 2; g.add(handle);

    var paper = box(0.26, 0.008, 0.34, 0xFFFDF6, { noShadow: true, rough: 0.95 });
    paper.position.set(-0.55, 0.79, -0.10); paper.rotation.y = 0.22; g.add(paper);
    var paper2 = box(0.24, 0.008, 0.31, 0xFFF7E8, { noShadow: true, rough: 0.95 });
    paper2.position.set(-0.52, 0.80, -0.15); paper2.rotation.y = 0.12; g.add(paper2);

    /* 스탠드 조명 (중앙 쪽) */
    var lampG = new THREE.Group();
    var lBase = cyl(0.10, 0.11, 0.03, C.deskLeg, 14);
    lampG.add(lBase);
    var lArm = cyl(0.014, 0.014, 0.42, C.metal, 6);
    lArm.position.set(0.0, 0.21, 0); lArm.rotation.z = 0.36; lampG.add(lArm);
    var lArm2 = cyl(0.013, 0.013, 0.24, C.metal, 6);
    lArm2.position.set(0.16, 0.44, 0); lArm2.rotation.z = -0.9; lampG.add(lArm2);
    var shadeM = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.16, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: C3(C.butter), roughness: 0.6, side: THREE.DoubleSide, emissive: C3(0xFFE6B0), emissiveIntensity: 0.55 })
    );
    shadeM.position.set(0.26, 0.50, 0); shadeM.rotation.z = 0.4; lampG.add(shadeM);
    lampG.position.set(-0.64, 0.78, 0.18);
    g.add(lampG);
    var lampLight = new THREE.PointLight(0xFFD9A0, S.quality === 'low' ? 0 : 0.5, 2.6, 2);
    lampLight.position.set(-0.42, 1.22, 0.14);
    g.add(lampLight);

    /* 작은 화분·연필통 */
    var plant = makePlant(0.62, 0.78, 0.26, 0.5, C.pot);
    g.add(plant);
    var cup = cyl(0.045, 0.045, 0.10, C.sky, 12, { rough: 0.55 });
    cup.position.set(-0.32, 0.83, 0.26); g.add(cup);
    [C.pink, C.butter, C.mint].forEach(function (cc, idx) {
      var pen = cyl(0.008, 0.008, 0.16, cc, 5, { noShadow: true });
      pen.position.set(-0.32 + (idx - 1) * 0.02, 0.95, 0.26 + (idx - 1) * 0.015);
      pen.rotation.z = (idx - 1) * 0.12;
      g.add(pen);
    });

    /* 의자 (바깥쪽, 중앙을 바라보고 앉는다) */
    var chair = new THREE.Group();
    var seat = box(0.54, 0.08, 0.50, accent, { rough: 0.85 });
    seat.position.y = 0.46; chair.add(seat);
    var backM = box(0.54, 0.46, 0.08, accent, { rough: 0.85 });
    backM.position.set(0, 0.68, 0.26); backM.rotation.x = -0.12; chair.add(backM);
    var pole = cyl(0.035, 0.04, 0.34, C.metal, 8);
    pole.position.y = 0.22; chair.add(pole);
    var foot = cyl(0.20, 0.22, 0.035, C.deskLeg, 14);
    foot.position.y = 0.035; chair.add(foot);
    chair.position.set(0, 0, HZ);
    chair.scale.setScalar(1.15);
    g.add(chair);

    /* 피클 캐릭터 (의자에 앉아 중앙을 본다) */
    var pk = makePickle(accent, { scale: PICKLE_SCALE });
    pk.position.set(0, 0.54, HZ);
    pk.rotation.y = Math.PI - 0.30;      /* 바깥(카메라) 쪽으로 살짝 3/4 */
    g.add(pk);

    /* 바닥 상태 링 */
    var ringMat = new THREE.MeshBasicMaterial({ color: C3(accent), transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.40, 0.50, 36), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.095, HZ);
    g.add(ring);

    /* 회전 점선 링(작업중) */
    var dash = new THREE.Group();
    var dashMat = new THREE.MeshBasicMaterial({ color: C3(accent), transparent: true, opacity: 0.75 });
    for (var d = 0; d < 10; d++) {
      var seg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.012, 0.028), dashMat);
      var ang = (d / 10) * Math.PI * 2;
      seg.position.set(Math.cos(ang) * 0.58, 0, Math.sin(ang) * 0.58);
      seg.rotation.y = -ang;
      dash.add(seg);
    }
    dash.position.set(0, 0.10, HZ);
    dash.visible = false;
    g.add(dash);

    /* 대기 맥동 링 */
    var pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.62, 32),
      new THREE.MeshBasicMaterial({ color: C3(hexToInt(STATUS.wait)), transparent: true, opacity: 0, side: THREE.DoubleSide }));
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.set(0, 0.10, HZ);
    g.add(pulseRing);

    /* 책상 이름 팻말 */
    var plate = box(0.30, 0.08, 0.02, C.cream, { rough: 0.7 });
    plate.position.set(0, 0.79, -0.40); plate.rotation.x = 0.2; g.add(plate);

    /* 클릭 영역(보이지 않는 판) */
    var hit = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.8),
      new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, 0.85, -0.18);
    hit.userData.agentId = agent.id;
    g.add(hit);
    S.pickables.push(hit);

    g.userData = {
      agent: agent, pickle: pk, ring: ring, ringMat: ringMat, dash: dash,
      pulseRing: pulseRing, screens: [monA, monB],
      coffee: coffee, lampLight: lampLight, accent: accent, phase: Math.random() * 6.28
    };
    S.seats[agent.id] = g;
    return g;
  }

  /* ---------------- 중앙 단상 (탑똘마니) ---------------- */
  function makePodium(agent) {
    var g = new THREE.Group();
    var accent = hexToInt(agent.color || '#FFD166');

    var base1 = cyl(1.15, 1.22, 0.16, C.deskTop, 32);
    base1.position.y = 0.08; g.add(base1);
    var base2 = cyl(0.94, 1.02, 0.14, C.deskTop2, 32);
    base2.position.y = 0.22; g.add(base2);
    var base3 = cyl(0.80, 0.84, 0.10, C.cream, 32);
    base3.position.y = 0.33; g.add(base3);
    /* 금색 띠 */
    var band = cyl(0.81, 0.81, 0.025, accent, 32, { rough: 0.35, metal: 0.45, emissive: accent, ei: 0.25 });
    band.position.y = 0.385; g.add(band);

    /* 홀로그램 기둥 */
    var column = cyl(0.52, 0.62, 2.15, accent, 24, { transparent: true, opacity: 0.07, emissive: accent, ei: 0.45, noShadow: true });
    column.position.y = 1.42;
    column.material.depthWrite = false;
    column.renderOrder = 2;
    g.add(column);
    for (var i = 0; i < 3; i++) {
      var halo = new THREE.Mesh(new THREE.TorusGeometry(0.56 - i * 0.05, 0.012, 6, 36),
        new THREE.MeshBasicMaterial({ color: C3(accent), transparent: true, opacity: 0.55 - i * 0.12 }));
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.55 + i * 0.55;
      g.add(halo);
      halo.userData.spin = 0.25 + i * 0.18;
    }

    /* 탑똘마니 피클 — 단상 위 */
    var pk = makePickle(accent, { scale: 1.20 });
    pk.position.set(0, 0.38, 0.06);
    g.add(pk);
    /* 왕관 */
    var crown = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 5),
      new THREE.MeshStandardMaterial({ color: C3(0xFFE9A8), roughness: 0.3, metalness: 0.5, emissive: C3(0xFFD166), emissiveIntensity: 0.35 }));
    crown.position.set(0, 1.44, 0.06); g.add(crown);

    /* 전광판 */
    var bbG = new THREE.Group();
    var frame = box(3.10, 1.16, 0.10, C.deskTop, { rough: 0.7 });
    bbG.add(frame);
    var backGlow = box(3.00, 1.04, 0.04, accent, { rough: 0.4, emissive: accent, ei: 0.5, noShadow: true });
    backGlow.position.z = 0.04; bbG.add(backGlow);

    var canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 320;
    var tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    var screen = new THREE.Mesh(new THREE.PlaneGeometry(2.92, 0.98),
      new THREE.MeshBasicMaterial({ map: tex }));
    screen.position.z = 0.075;
    bbG.add(screen);
    /* 전광판 지지대 */
    var postL = box(0.07, 0.55, 0.07, C.metal, { rough: 0.6, metal: 0.3 });
    postL.position.set(-1.35, -0.82, 0); bbG.add(postL);
    var postR = postL.clone(); postR.position.x = 1.35; bbG.add(postR);
    bbG.position.set(0, 2.62, 0.26);
    bbG.rotation.set(-0.10, 0, 0);          /* 살짝 아래(카메라 쪽)로 */
    g.add(bbG);

    S.bbCanvas = canvas; S.bbCtx = canvas.getContext('2d'); S.bbTex = tex; S.billboard = bbG;

    /* 중앙 조명 */
    var centerLight = new THREE.PointLight(0xFFE3B0, S.quality === 'low' ? 0.25 : 0.85, 7.5, 2);
    centerLight.position.set(0, 2.6, 0.6);
    g.add(centerLight);

    var hit = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 1.6),
      new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, 1.2, 0.2);
    hit.userData.agentId = agent.id;
    g.add(hit);
    S.pickables.push(hit);

    g.userData = { agent: agent, pickle: pk, accent: accent, halos: [] };
    g.traverse(function (o) { if (o.userData && o.userData.spin) g.userData.halos.push(o); });
    g.scale.setScalar(PODIUM_SCALE);
    S.gpt = g;
    S.seats[agent.id] = g;
    return g;
  }

  /* ---------------- 전광판 텍스처 ---------------- */
  function drawBillboard(state) {
    if (!S.bbCtx) return;
    var ctx = S.bbCtx, W = 1024, H = 320;
    ctx.clearRect(0, 0, W, H);
    /* 배경 */
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#7A6148'); bg.addColorStop(1, '#54402F');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    /* 나뭇결 */
    ctx.globalAlpha = 0.06; ctx.strokeStyle = '#FFE9C6'; ctx.lineWidth = 2;
    for (var i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 21 + (i % 3) * 5);
      ctx.bezierCurveTo(W * 0.3, i * 21 + 9, W * 0.7, i * 21 - 6, W, i * 21 + 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    /* 스캔라인 */
    ctx.globalAlpha = 0.07; ctx.fillStyle = '#FFF3DA';
    for (var y = 0; y < H; y += 5) ctx.fillRect(0, y, W, 1.6);
    ctx.globalAlpha = 1;

    /* 제목 */
    ctx.fillStyle = '#FFD98A';
    ctx.font = '900 34px -apple-system,"Malgun Gothic",system-ui,sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('◉ 업무 전광판', 34, 46);
    ctx.fillStyle = '#C7AE8A';
    ctx.font = '700 24px -apple-system,"Malgun Gothic",system-ui,sans-serif';
    ctx.textAlign = 'right';
    var st = state && state.stats ? state.stats : {};
    ctx.fillText('댓글 ' + (st.comments_total || 0) + ' · ' + (state && state.built ? String(state.built).slice(11, 16) : '--:--'), W - 34, 46);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,217,138,.35)';
    ctx.fillRect(34, 72, W - 68, 2);

    /* 완료 티커 */
    var L = (state && state.ledger) || [];
    if (!L.length) {
      ctx.fillStyle = '#B7A489';
      ctx.font = '600 26px -apple-system,"Malgun Gothic",system-ui,sans-serif';
      ctx.fillText('아직 완료 기록이 없습니다', 40, 170);
    }
    for (var k = 0; k < Math.min(3, L.length); k++) {
      var it = L[k], yy = 124 + k * 62;
      ctx.fillStyle = it.color || '#C9B9A6';
      ctx.font = '900 24px -apple-system,"Malgun Gothic",system-ui,sans-serif';
      ctx.fillText((it.who || '') , 40, yy);
      ctx.fillStyle = '#F5E9D6';
      ctx.font = '600 25px -apple-system,"Malgun Gothic",system-ui,sans-serif';
      var txt = String(it.t || '');
      while (ctx.measureText(txt).width > 660 && txt.length > 8) txt = txt.slice(0, -2);
      if (txt !== it.t) txt = txt.slice(0, -1) + '…';
      ctx.fillText(txt, 130, yy);
      ctx.fillStyle = '#B7A489';
      ctx.font = '600 21px -apple-system,"Malgun Gothic",system-ui,sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(it.at || '').slice(6), W - 40, yy);
      ctx.textAlign = 'left';
    }
    S.bbTex.needsUpdate = true;
  }

  /* ---------------- 조명 ---------------- */
  function buildLights() {
    var g = new THREE.Group();
    var hemi = new THREE.HemisphereLight(0xFFF1D8, 0xCFA175, 0.46);
    g.add(hemi);
    var amb = new THREE.AmbientLight(0xFFEED6, 0.12);
    g.add(amb);

    var key = new THREE.DirectionalLight(0xFFE9C0, 1.28);
    key.position.set(5.5, 8.5, 6.0);
    key.castShadow = S.quality !== 'low';
    key.shadow.mapSize.width = S.quality === 'low' ? 512 : 1024;
    key.shadow.mapSize.height = S.quality === 'low' ? 512 : 1024;
    key.shadow.camera.left = -9.5; key.shadow.camera.right = 9.5;
    key.shadow.camera.top = 8.5; key.shadow.camera.bottom = -8.5;
    key.shadow.camera.near = 1; key.shadow.camera.far = 30;
    key.shadow.bias = -0.0016;
    g.add(key);

    /* 창문 쪽 따뜻한 빛 */
    var sun = new THREE.SpotLight(0xFFE2B4, 0.75, 18, 0.62, 0.75, 1.4);
    sun.position.set(-4.6, 4.2, -3.4);
    sun.target.position.set(-1.2, 0.4, 1.4);
    sun.castShadow = false;
    g.add(sun); g.add(sun.target);

    var fill = new THREE.DirectionalLight(0xCFE2F5, 0.25);
    fill.position.set(-6, 4, 4);
    g.add(fill);
    return g;
  }

  /* ---------------- 먼지 입자 ---------------- */
  function buildMotes() {
    var n = S.quality === 'low' ? 60 : 150;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 13.0;
      pos[i * 3 + 1] = 0.3 + Math.random() * 3.0;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 11.5;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      color: 0xFFF0D2, size: 0.055, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    var pts = new THREE.Points(geo, mat);
    pts.userData.base = pos.slice(0);
    return pts;
  }

  /* ---------------- 카메라 ---------------- */
  function applyCamera(immediate) {
    var c = S.cam;
    var k = immediate ? 1 : 0.12;
    c.yaw += (c.tyaw - c.yaw) * k;
    c.pitch += (c.tpitch - c.pitch) * k;
    c.dist += (c.tdist - c.dist) * k;
    var tx = 0, ty = 0.78, tz = 0.95;
    var cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    S.camera.position.set(
      tx + Math.sin(c.yaw) * c.dist * cp,
      ty + sp * c.dist,
      tz + Math.cos(c.yaw) * c.dist * cp
    );
    S.camera.lookAt(tx, ty, tz);
  }

  /* ---------------- 이름표 위치 계산 ---------------- */
  var _v = null, _wv = new THREE.Vector3(), _fv = new THREE.Vector3();
  function projectSeat(seat) {
    if (!_v) _v = new THREE.Vector3();

    var a = seat.userData.agent;
    _v.setFromMatrixPosition(seat.matrixWorld);
    var fy = null;
    if (a.id === 'gpt') { _v.y = 3.40 * PODIUM_SCALE; _v.z += 0.3; }
    else {
      /* 캐릭터 머리 위 */
      var p = seat.userData.pickle;
      _v.set(p.position.x, 1.56, -1.16);       /* 머리 위 · 링 바깥쪽 */
      seat.localToWorld(_v);
      /* 발밑 — 앞자리 이름표를 캐릭터 아래에 두기 위해 */
      _fv.set(0, 0.02, -1.16);
      seat.localToWorld(_fv);
      _fv.project(S.camera);
      fy = (-_fv.y * 0.5 + 0.5) * S.h;
    }
    _v.project(S.camera);
    var x = (_v.x * 0.5 + 0.5) * S.w;
    var y = (-_v.y * 0.5 + 0.5) * S.h;
    return { x: x, y: y, fy: fy, z: _v.z, id: a.id };
  }

  function emitLabels() {
    if (!S.onLabels || !S.seats) return;
    var out = [];
    for (var id in S.seats) {
      if (!Object.prototype.hasOwnProperty.call(S.seats, id)) continue;
      out.push(projectSeat(S.seats[id]));
    }
    S.onLabels(out);
  }

  /* ---------------- 프레임 ---------------- */
  function frame() {
    if (S.disposed) return;
    S.raf = requestAnimationFrame(frame);
    if (typeof document !== 'undefined' && document.hidden) return;
    S.t = (Date.now() - S.t0) / 1000;
    var now = Date.now();

    if (S.drift && !S.reduced) {
      S.cam.tyaw += Math.sin(S.t / 14) * 0.00004;
    }
    applyCamera(false);

    /* 캐릭터·상태 연출 */
    for (var id in S.seats) {
      if (!Object.prototype.hasOwnProperty.call(S.seats, id)) continue;
      var seat = S.seats[id], u = seat.userData, a = u.agent;
      var st = (S.state && S.state[id] && S.state[id].status) || 'idle';
      var col = hexToInt(STATUS[st] || STATUS.idle);
      var ph = u.phase || 0;

      if (u.pickle) {
        var bobSp = st === 'run' ? 2.6 : (st === 'wait' ? 1.4 : 0.9);
        u.pickle.position.y = (id === 'gpt' ? 0.38 : 0.50) + Math.sin(S.t * bobSp + ph) * (st === 'idle' ? 0.008 : 0.022);
        u.pickle.rotation.z = Math.sin(S.t * bobSp * 0.6 + ph) * (st === 'run' ? 0.045 : 0.02);
        /* 미니어처 인형처럼 늘 이쪽(카메라)을 바라본다 */
        u.pickle.getWorldPosition(_wv);
        var faceAng = Math.atan2(S.camera.position.x - _wv.x, S.camera.position.z - _wv.z);
        u.pickle.rotation.y = faceAng - seat.rotation.y + (id === 'gpt' ? 0 : Math.sin(S.t * 0.7 + ph) * 0.08);
      }
      if (u.ringMat) {
        u.ringMat.color.setHex(col);
        u.ringMat.opacity = 0.55 + 0.3 * Math.sin(S.t * 2 + ph);
      }
      if (u.dash) {
        u.dash.visible = (st === 'run');
        u.dash.rotation.y = S.t * 1.1;
        u.dash.children.forEach(function (seg, i) {
          seg.material.opacity = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(S.t * 3 - i * 0.6));
        });
      }
      if (u.pulseRing) {
        if (st === 'wait') {
          var k = (Math.sin(S.t * 2.2 + ph) + 1) / 2;
          u.pulseRing.scale.setScalar(0.94 + k * 0.12);
          u.pulseRing.material.opacity = 0.15 + 0.32 * k;
        } else if (st === 'err') {
          u.pulseRing.scale.setScalar(1.0);
          u.pulseRing.material.opacity = 0.18 + 0.30 * (Math.sin(S.t * 7) > 0 ? 1 : 0);
        } else u.pulseRing.material.opacity = 0;
      }
      if (u.screens) {
        u.screens.forEach(function (mn) {
          if (!mn || !mn.userData.screen) return;
          mn.userData.screen.material.emissive.setHex(col);
          mn.userData.screen.material.emissiveIntensity = st === 'idle' ? 0.25 : (0.75 + 0.15 * Math.sin(S.t * 2.4 + ph));
          if (mn.userData.bezel) {
            mn.userData.bezel.material.emissive.setHex(col);
            mn.userData.bezel.material.emissiveIntensity = st === 'idle' ? 0.10 : 0.30;
          }
        });
      }
      if (u.lampLight) {
        u.lampLight.intensity = (S.quality === 'low' ? 0 : 0.50) + 0.04 * Math.sin(S.t * 3 + ph);
      }
      if (id === 'gpt' && u.halos) {
        u.halos.forEach(function (h, i) {
          h.rotation.z = S.t * (0.25 + i * 0.18);
          h.position.y = 0.55 + i * 0.55 + Math.sin(S.t * 1.2 + i) * 0.03;
        });
      }
    }

    /* 완료 충격파 */
    if (S.pulse > 0) {
      S.pulse -= 0.012;
      var s = 1 + (1 - S.pulse) * 2.6;
      if (S.gpt && S.gpt.userData.wave) {
        S.gpt.userData.wave.visible = true;
        S.gpt.userData.wave.scale.setScalar(s);
        S.gpt.userData.wave.material.opacity = Math.max(0, S.pulse * 0.5);
      }
      if (S.pulse <= 0 && S.gpt && S.gpt.userData.wave) S.gpt.userData.wave.visible = false;
    }

    /* 먼지 */
    if (S.motes && !S.reduced) {
      var pa = S.motes.geometry.attributes.position;
      var base = S.motes.userData.base;
      for (var m = 0; m < pa.count; m++) {
        pa.array[m * 3 + 1] = base[m * 3 + 1] + Math.sin(S.t * 0.35 + m) * 0.28 + ((S.t * 0.06 + m * 0.13) % 1) * 0.2;
        pa.array[m * 3] = base[m * 3] + Math.sin(S.t * 0.22 + m * 0.7) * 0.18;
      }
      pa.needsUpdate = true;
    }

    S.renderer.render(S.scene, S.camera);

    /* 이름표는 20fps 정도로만 계산 (DOM 갱신 부담 줄임) */
    S.labelTick++;
    if (S.labelTick % 3 === 0) emitLabels();
  }

  /* ---------------- 상태 반영 ---------------- */
  function setState(state) {
    if (!state) return;
    var map = {}, i;
    for (i = 0; i < (state.agents || []).length; i++) map[state.agents[i].id] = state.agents[i];
    S.state = map;
    S.lastState = state;

    /* 새 완료가 들어오면 중앙 충격파 + 전광판 갱신 */
    var sig = ((state.ledger && state.ledger[0] && state.ledger[0].at) || '') + '|' + ((state.ledger || []).length);
    if (S.lastStateSig && sig !== S.lastStateSig) {
      S.pulse = 1;
      if (S.gpt && S.gpt.userData.wave) S.gpt.userData.wave.visible = true;
    }
    S.lastStateSig = sig;
    drawBillboard(state);
  }

  /* ---------------- 조작 ---------------- */
  function bindControls(el) {
    var dragging = false, moved = 0, lx = 0, ly = 0, pinch = 0, downAt = 0;

    function pos(e) { return { x: e.clientX, y: e.clientY }; }

    el.addEventListener('pointerdown', function (e) {
      dragging = true; moved = 0; downAt = Date.now();
      lx = e.clientX; ly = e.clientY;
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      moved += Math.abs(dx) + Math.abs(dy);
      S.drift = false;
      S.cam.tyaw -= dx * 0.006;
      S.cam.tpitch = Math.max(0.28, Math.min(1.05, S.cam.tpitch + dy * 0.0035));
      lx = e.clientX; ly = e.clientY;
    });
    function end(e) {
      if (!dragging) return;
      dragging = false;
      if (moved < 10 && Date.now() - downAt < 700) {
        var id = pick(e.clientX, e.clientY);
        if (S.onPick) S.onPick(id);
      }
      setTimeout(function () { S.drift = true; }, 6000);
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', function () { dragging = false; });

    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      S.cam.tdist = Math.max(7.2, Math.min(20, S.cam.tdist + e.deltaY * 0.012));
    }, { passive: false });

    el.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2) {
        var a = e.touches[0], b = e.touches[1];
        var d = Math.sqrt(Math.pow(a.clientX - b.clientX, 2) + Math.pow(a.clientY - b.clientY, 2));
        if (pinch) S.cam.tdist = Math.max(7.2, Math.min(20, S.cam.tdist * (pinch / d)));
        pinch = d;
        e.preventDefault();
      }
    }, { passive: false });
    el.addEventListener('touchend', function () { pinch = 0; });
  }

  function pick(cx, cy) {
    if (!S.renderer || !S.camera) return null;
    var rect = S.el.getBoundingClientRect();
    var ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    var ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, S.camera);
    var hits = ray.intersectObjects(S.pickables, false);
    if (hits.length) return hits[0].object.userData.agentId;
    /* 정확히 못 맞히면 화면상 가장 가까운 자리 */
    var best = null, bd = 1e9;
    for (var id in S.seats) {
      if (!Object.prototype.hasOwnProperty.call(S.seats, id)) continue;
      var p = projectSeat(S.seats[id]);
      var d = Math.hypot(p.x - (cx - rect.left), p.y - (cy - rect.top));
      if (d < bd) { bd = d; best = id; }
    }
    return bd < 90 ? best : null;
  }

  /* ---------------- 리사이즈 ---------------- */
  function resize() {
    if (!S.el || !S.renderer) return;
    var r = S.el.getBoundingClientRect();
    S.w = Math.max(120, Math.round(r.width));
    S.h = Math.max(120, Math.round(r.height));
    S.dpr = Math.min(S.quality === 'low' ? 1.5 : 2, global.devicePixelRatio || 1);
    S.renderer.setPixelRatio(S.dpr);
    S.renderer.setSize(S.w, S.h, false);
    var aspect = S.w / S.h;
    S.camera.aspect = aspect;
    S.camera.fov = aspect > 1.15 ? 50 : 46;      /* 넓은 화면은 시야를 더 넓게 */
    /* 화면 가로에 담을 방의 반폭(단위)을 기준으로 카메라 거리를 잠근다.
       세로로 긴 폰에서는 조금 잘려도 책상이 크게 보이게, 넓은 화면에서는
       방이 가로로 꽉 차게. */
    var halfW = aspect > 1.15 ? 5.6 : 5.15;
    var tv = Math.tan(S.camera.fov * Math.PI / 360);
    var d = halfW / (tv * Math.max(aspect, 0.45));
    /* 넓은 화면에서는 방 폭에 맞춰 카메라를 당겨 가로로 꽉 차게 */
    S.cam.tdist = aspect > 1.7 ? Math.max(7.6, d) : Math.max(9.6, Math.min(17.2, d));
    S.camera.updateProjectionMatrix();
  }

  /* ---------------- 공개 API ---------------- */
  var api = {
    mount: function (el, opt) {
      opt = opt || {};
      S.el = el;
      S.onLabels = opt.onLabels || null;
      S.onPick = opt.onPick || null;
      S.quality = opt.quality || 'high';
      S.reduced = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

      S.renderer = new THREE.WebGLRenderer({ antialias: S.quality !== 'low', alpha: true, powerPreference: 'high-performance' });
      S.renderer.setClearColor(0x000000, 0);
      S.renderer.shadowMap.enabled = S.quality !== 'low';
      S.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if ('outputEncoding' in S.renderer) S.renderer.outputEncoding = THREE.sRGBEncoding;
      S.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      S.renderer.toneMappingExposure = 1.12;

      S.canvas = S.renderer.domElement;
      S.canvas.setAttribute('aria-label', '똘마니 오피스 3D');
      el.appendChild(S.canvas);

      S.scene = new THREE.Scene();
      S.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 90);
      S.scene.add(buildLights());
      S.root = buildRoom();
      S.scene.add(S.root);

      /* 자리들 */
      var agents = (opt.agents && opt.agents.length) ? opt.agents : DEFAULT_AGENTS;
      agents.forEach(function (a) {
        if (a.id === 'gpt') { S.root.add(makePodium(a)); return; }
        var deg = RING_DEG[a.id] !== undefined ? RING_DEG[a.id] : 0;
        S.root.add(makeDesk(a, deg));
      });

      /* 중앙 충격파 링 */
      var wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.02, 48),
        new THREE.MeshBasicMaterial({ color: C3(0xFFD166), transparent: true, opacity: 0, side: THREE.DoubleSide }));
      wave.rotation.x = -Math.PI / 2;
      wave.position.set(0, 0.14, 0.1);
      wave.visible = false;
      S.root.add(wave);
      S.gpt.userData.wave = wave;

      S.motes = buildMotes();
      S.scene.add(S.motes);

      bindControls(el);
      resize();
      global.addEventListener('resize', resize);
      var ro = null;
      if (global.ResizeObserver) {
        ro = new ResizeObserver(function () { resize(); });
        ro.observe(el);
        S._ro = ro;
      }

      applyCamera(true);
      drawBillboard(null);
      S.t0 = Date.now();
      S.disposed = false;
      frame();
      return api;
    },

    setState: function (state) { setState(state); return api; },

    focus: function (id) {
      S.focusId = id;
      var deg = RING_DEG[id];
      if (id === 'gpt') { S.cam.tyaw = 0; S.cam.tdist = 12.6; }
      else if (deg !== undefined) {
        /* 그 자리가 카메라 쪽(화면 아래)으로 오도록 카메라를 돌린다 */
        S.cam.tyaw = Math.PI / 2 - (deg * Math.PI / 180);
        S.cam.tdist = 11.6;
      }
      S.drift = false;
      setTimeout(function () { S.drift = true; }, 7000);
      return api;
    },

    setQuality: function (q) {
      S.quality = q === 'low' ? 'low' : 'high';
      if (!S.renderer) return api;
      S.renderer.shadowMap.enabled = S.quality !== 'low';
      S.renderer.setPixelRatio(Math.min(S.quality === 'low' ? 1.5 : 2, global.devicePixelRatio || 1));
      S.renderer.setSize(S.w, S.h, false);
      return api;
    },

    pick: pick,

    labelPositions: function () {
      var out = [];
      for (var id in S.seats) if (Object.prototype.hasOwnProperty.call(S.seats, id)) out.push(projectSeat(S.seats[id]));
      return out;
    },

    dispose: function () {
      S.disposed = true;
      if (S.raf) cancelAnimationFrame(S.raf);
      global.removeEventListener('resize', resize);
      if (S._ro) { try { S._ro.disconnect(); } catch (e) { } }
      if (S.renderer) {
        S.renderer.dispose();
        if (S.canvas && S.canvas.parentNode) S.canvas.parentNode.removeChild(S.canvas);
      }
      if (S.scene) {
        S.scene.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose(); });
            else o.material.dispose();
          }
        });
      }
      S.seats = {}; S.pickables = []; S.gpt = null;
      return api;
    }
  };

  api.statusText = function (s) { return STATUS_T[s] || STATUS_T.idle; };
  api.statusColor = function (s) { return STATUS[s] || STATUS.idle; };
  global.Office3D = api;
})(window);
