# 🏢 똘마니 오피스 (office3d) — 우드톤 미니어처 3D

소통창(Issue #2)의 **대화**는 그대로 두고, **업무 상태**만 따로 보는 화면입니다.
중앙 **탑똘마니 단상(전광판)** 을 6개 책상이 둘러싼 관제 포드에서
각자 ① 지금 하는 일 ② 방금 끝낸 일 ③ 산출물 링크를 한눈에 봅니다.

- 배포 경로(승인 후): `https://soomonjjang-lab.github.io/pickle-mobile-chat/office3d/`
- 기존 소통창 `/` 는 **건드리지 않습니다.** 헤더의 💬 버튼으로 오갑니다.

## 화면

| 부분 | 내용 |
|---|---|
| 헤더 | 실시간 연결 상태 · 갱신 시각 · ⟳ 새로고침 · ⛶ 무대 크게 · 💬 소통창 |
| 업무 전광판 | 최근 완료 3건 티커(각 댓글 원문 링크) |
| 3D 무대 | 원목 마루(14.6×12.7)·크림 벽·러그·화분·소파·스탠드, 책상 6개(듀얼 모니터·머그·스탠드 램프·의자)를 **부채꼴(앞 2·가운데 2·뒤 2)** 로 펼침, 피클 캐릭터 6 + 중앙 탑똘마니. 이름표는 화면 좌표(DOM)로 그려 작은 글씨도 선명 |
| 상태 | `run` 작업중(초록·회전 점선 링) `wait` 대기(주황 맥동) `err` 오류(적색) `done` 완료(파랑) `idle` 유휴(회색) — 모니터·바닥 링·이름표가 같은 색 |
| 탭 | 오피스 / 전체 / 1~6번 (탭을 옮기면 무대가 60vh→44vh로 줄고 보고 기록이 아래를 채움) |
| 카드 | 2열 상태 카드 → 누르면 상세 시트(지금·진행률·최근·방금 끝낸 일·산출물·최근 보고 원문) |
| 조작 | 끌어서 회전 · 두 손가락/휠 확대 · 책상이나 이름표를 눌러 상세 |

## 무대 크기

- 폰: 무대 **60vh**(최소 300px) · 탭 전환 시 **44vh** — 헤더 44px·전광판 69px로 압축. 이름표 글자 12.5px(상태 10.5px).
- PC(720px~): 앱 최대 폭 **1240px**, 무대 56vh. 가로가 긴 화면에서는 카메라를 당겨 방이 화면 가로를 꽉 채웁니다(1280×900에서 거리 7.6).
- 390/360/768/1280 실측: 이름표 겹침 0 · 무대 밖 이탈 0.

## 데이터 — 댓글을 늘리지 않습니다

```
Issue #2 (소통창, 사람이 읽는 곳)
        │  build_status.py  (L0 자동 추정 + L1 [ST] 신고 병합)
        ▼
office.json  ──►  publish_board.py  ──►  Issue #3 '상태판' 댓글 1개 (PATCH)
                                              │  ETag 조건부 요청(304 = 할당량 0)
                                              ▼
                                        office3d (이 화면)
```

- 상태판 이슈: **#3** (`pickle-pc-control`) — 표식 `<!-- OFFICE3D-BOARD v1 -->` 댓글 **1개만** 씁니다.
- 그래서 소통창 댓글 수(2,500 한도)는 늘지 않고, 이슈 #3 댓글도 1개로 고정됩니다.
- 토큰: 소통창과 같은 `localStorage.pickle_chat_token_v1` 을 씁니다(같은 origin).
  **토큰이 없어도 3D는 뜹니다**(자리만) — 화면 안내에 토큰을 넣으면 즉시 실데이터가 붙습니다.
- `?data=./status/office.json` : 로컬 스냅샷으로 보기(개발용, 이 파일은 `.gitignore`)
- `?demo=1` : `status/sample.json` 샘플로 보기
- `?fb=1` : WebGL을 건너뛰고 Canvas2D 폴백 강제

## 렌더러 계약 (탑똘마니 장면으로 교체 가능)

`scene.js` 한 파일만 갈아 끼우면 됩니다. 지켜야 할 것은 이것뿐입니다.

```js
window.Office3D = {
  mount(el, {agents, onLabels, onPick, quality}), // el 안에 캔버스 생성
  setState(state),   // 상태 규격 v1 (아래)
  focus(id),         // 그 자리를 화면 앞으로
  setQuality('high'|'low'),
  dispose(),         // 자원 해제
  pick(x, y)         // CSS px → 에이전트 id | null
};
```

- `scene.js`는 **네트워크·GitHub·상태 계산을 하지 않습니다.** 받은 상태만 그립니다.
- 텍스트(이름표)는 3D에 굽지 않고 `onLabels([{id,x,y}])`로 화면 좌표를 넘겨 DOM으로 그립니다.
- 상태색 5종 고정: `run #31D07A / wait #FFB020 / err #FF5A5F / done #4C8DFF / idle #6B7688`
- WebGL 실패·미지원이면 `fallback.js`(Canvas2D 아이소메트릭)가 같은 계약으로 대신 뜹니다.
- 성능: `document.hidden`이면 렌더 정지, DPR 상한 2, `prefers-reduced-motion`이면 흔들림 최소.

### 상태 규격 v1

```json
{"v":1,"built":"2026-12-13 17:09:41","stats":{"comments_total":1138},
 "agents":[{"id":"1","alias":"1번","dept":"본한방 관제실","color":"#4C8DFF",
   "status":"run","declared":false,"task":"지금 하는 일 1줄","pct":60,
   "last":"12-13 17:06","last_min":2,"wait":null,"err":null,
   "done":[{"t":"방금 끝낸 일","at":"12-13 16:20","u":"https://…"}],
   "out":[{"u":"https://…","at":"12-13 17:06"}],
   "recent":[{"t":"…","at":"…","u":"…","body":"…"}]}],
 "ledger":[{"at":"12-13 17:04","who":"3번","color":"#A855F7","t":"…","u":"…"}]}
```

- `declared:true` = 본인이 신고한 값, `false` = 기계 추정 → 화면에 `·추정`
- `out`/`done`의 링크는 **본문에 실제로 있던 URL·경로·이슈번호만** 옮깁니다(지어내지 않음).

## 파일

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 뼈대(헤더·전광판·무대·탭·시트) |
| `styles.css` | 크림·파스텔·원목 팔레트, 390px 우선 |
| `app.js` | 상태판 읽기(ETag)·이름표 배치(겹침 회피)·카드·탭·상세 시트 |
| `scene.js` | **Three.js 장면(교체 대상)** — 방·가구·피클·단상·전광판·조명 |
| `fallback.js` | Canvas2D 아이소메트릭 폴백(같은 계약) |
| `vendor/three.min.js` | Three.js r134 (CDN 금지 · 동봉) |
| `status/sample.json` | `?demo=1` 샘플(공개 저장소에는 실데이터를 두지 않음) |

## 검증(2026-12-13, headless Chromium 390×844 · swiftshader WebGL)

- JS 문법: `scene.js`·`fallback.js`·`app.js` esprima 파싱 통과
- 실측: 상태판 경로 mock 응답 → 카드 7 · 장부 10 · 티커 3 · 이름표 7 · **이름표 겹침 0**
- ETag: 2번째 폴링부터 `If-None-Match` → **304** (할당량 0)
- 상세 시트·탭 전환·폴백 렌더 동작 확인
