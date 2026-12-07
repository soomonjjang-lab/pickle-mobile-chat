# 안심주차 웹앱 (`/park/`)

똘마니2 · 2026-12-04 · **단일 심플 앱으로 전면 정리** (성현 님 지시 `#7403333272`)
2026-12-04 16:2x · **메인 화면에 차주 연락 수단 추가** (성현 님 피드백 `#7404464855` "이거 차주 한테 연락할 수 있는 수단이 없자나")
2026-12-07 · **보유 050 안심번호 입력·노출 전면 제거**(원탭 알림·문자/웹푸시만) · 알림 탭 404 수정(`sw.js` `park-v19`, 알림 URL을 sw scope 기준으로 정규화)
2026-12-07(2) · 알림 소리 `park-v20` · 차주 화면 주차상태 전환 버튼 제거 · 방문자에게 전달되지 않던 빠른 답장 버튼 제거 · 포그라운드 알림음(Web Audio)
2026-12-07(3) · **운전석(`/d/`) QR 화면을 보험 우선으로** — 맨 위에 `내 보험사 확인하기`·`자동차보험 다이렉트 비교견적` 바로가기, 아래에 두 카드가 먼저 오고 받은 이동요청·내 차 정보는 그 뒤로 · `내 보험사 24시 긴급출동` → `내 보험사 확인하기`, `자동차·운전자 다이렉트 비교견적` → `자동차보험 다이렉트 비교견적`로 문구 정리 · 비교견적 전송에 `code`·`plate`·`carType`·`source` 추가(시트 차량번호·차종·QR 시리얼·유입경로) · `app.js v2026-12-07.5` · `sw.js park-v21`

## 무엇이 바뀌었나
- **차주용(`/d/`)·연락자용(`/q/`) 구분, 모드 전환, 하단 5탭, DEMO01 체험 차량을 전부 없앴습니다.**
- `/park/`, `/q/<코드>`, `/d/<코드>`, `?code=<코드>` — 어디로 들어와도 **같은 앱 한 개**가 열립니다.
- **코드 없이 `/park/`로 들어온 첫 화면 맨 위에 "차주에게 바로 연락하기"** — 차량번호(예 `12가 3456`)나 QR 코드를 넣으면 차주를 찾아 연락 화면으로 바로 넘어갑니다.
- QR로 들어오면 **차주에게 바로 연락하기**(잠시 이동 부탁 · 접촉·스크래치 알림 · 기타 문의 + AI 도우미/1:1 상담)가 첫 카드로 오고, 차량 사진이 그 다음입니다.

## 화면
| 진입 | 화면 |
|---|---|
| QR로 진입 (`?code=` · `/q/`) | **차주에게 바로 연락하기**(번호판·상태 + 원터치 3종 + AI/1:1) → 이 차량이 맞나요?(사진) → 내 무료 QR 만들기 → 내 보험사 확인하기 → 비교견적 |
| 운전석 QR (`/d/`) | **내 보험사 확인하기** → **자동차보험 다이렉트 비교견적**이 먼저 · 차주 기기(등록한 폰)면 이어서 **받은 이동요청**·**내 차 정보** |
| 코드 없이 진입 (`/park/`) | **차주에게 바로 연락하기**(차량번호·QR 코드 조회) → 실차 히어로 + **내 무료 안심주차 QR 만들기**(차량번호·연락처·이름·우편주소) → 긴급출동 → 비교견적 |
| 내 QR이 저장된 기기 | 위와 같은데 맨 위에 **내 안심주차 QR**(QR·링크 복사·받은 연락)이 추가됩니다 |

차량번호 조회(`/park/api/find`)가 아직 서버에 없거나 등록되지 않은 차량이면 **"차주 연락 화면 미리보기"** 버튼이 나오고, 미리보기는 실제로 전송하지 않습니다.

QR 주인은 같은 앱에서 "차주에게 연락하기" 대신 **받은 연락**(원터치 답장)이 보입니다 — 별도 주소·모드 전환 없이 기기 세션(`localStorage park.v2.owner`)으로만 판별합니다.

## 주소
- 직접: `https://soomonjjang-lab.github.io/pickle-mobile-chat/park/`
- 짧은 주소: `https://b.ddudun.kr/park`, `https://b.ddudun.kr/q/<코드>`, `https://b.ddudun.kr/d/<코드>` → 둘 다 `park/?code=<코드>`
- QR에 들어가는 주소: `https://b.ddudun.kr/q/<코드>`

## API (`/park/api/*`, `pickle-pc-control/pams-relay/park_routes.py`)
`health` · **`find?plate=`(차량번호로 차주 찾기)** · `car` · `inbox` · `register`(이름·우편주소 포함) · `request`(move/note) · **`request/delete`(차주 받은 요청 개별·전체 삭제)** · `reply` · `status` · `car-update` · `quote` · `inquiry` · `ask` · `login*` · `push`
서버가 없거나 끊기면 기기(`park.v2`)에 저장해 두고 **연결되면 자동 재전송**합니다.

`/park/api/find` 프라이버시: 정확히 일치하는 차량만, 응답은 `code`·`plate`·`status` 뿐(전화번호·이름·주소·보험사 없음), IP당 1분 20회 제한. 실제 알림은 기존 `/park/api/request` 로 보냅니다.

## 서버 배포 (사무실 PC)
1. `pickle-pc-control/pams-relay/park_routes.py` → PC의 `C:\Users\Public\pams-relay\`
2. `/claim` 을 서빙하는 진입점의 `do_GET`/`do_POST` 맨 앞에
   ```python
   import park_routes
   if park_routes.handle(self, method, parsed, qs): return
   ```
3. 재기동 후 `https://< 터널 >/park/api/health` → `{"ok":true,"service":"ansim-park"}`,
   `.../park/api/find?plate=12%EA%B0%803456` → 등록 차량이면 `{"ok":true,"car":{...}}`
4. `park/api.json` 의 `api` 값을 현재 터널 주소로 (app.js `DEFAULT_API`도 함께)

리드는 `park_data.json` 에 쌓이고 `GET /park/api/leads?key=<admin_key>&fmt=csv` 로 내려받습니다.

## 파일
`index.html` · `app.css` · `app.js` · `sw.js`(캐시 `park-v21`) · `manifest.json` · `vendor/qrcode.js` · `img/hero-car.jpg`·`img/visitor-car.jpg` · `sticker/`(55×55mm 발주 시안, 별도 페이지)
