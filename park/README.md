# 안심주차 웹앱 (`/park/`)

똘마니2 · 2026-12-04 · **단일 심플 앱으로 전면 재정리** (성현 님 지시 `#7403333272`)

## 무엇이 바뀌었나
- **차주용(`/d/`)·연락자용(`/q/`) 구분, 모드 전환, 하단 5탭, DEMO01 체험 차량을 전부 없앴습니다.**
- `/park/`, `/q/<코드>`, `/d/<코드>`, `?code=<코드>` — 어디로 들어와도 **같은 앱 한 개**가 열립니다.
- 화면은 위에서 아래로 한 줄 스크롤: **차량 정보 → 차주에게 연락 → 내 QR → 24시 긴급출동 → 비교견적**.

## 화면
| 진입 | 화면 |
|---|---|
| QR로 진입 (`?code=` · `/q/` · `/d/`) | 차량 사진·번호판 → **차주에게 연락하기**(잠시 이동 부탁 · 접촉·스크래치 알림 · 기타 문의 + AI 도우미/1:1 상담) → 내 무료 QR 만들기 → 내 보험사 24시 긴급출동 → 자동차·운전자 다이렉트 비교견적 |
| 코드 없이 진입 (`/park/`) | 실차 히어로 + **내 무료 안심주차 QR 만들기**(차량번호·연락처·이름·우편주소) → 내 보험사 24시 긴급출동 → 비교견적 |
| 내 QR이 저장된 기기 | 맨 위에 **내 안심주차 QR**(QR·링크 복사·받은 연락) |

QR 주인은 같은 앱에서 "차주에게 연락하기" 대신 **받은 연락**(원터치 답장)이 보입니다 — 별도 주소·모드 전환 없이 기기 세션(`localStorage park.v2.owner`)으로만 판별합니다.

## 주소
- 직접: `https://soomonjjang-lab.github.io/pickle-mobile-chat/park/`
- 짧은 주소: `https://b.ddudun.kr/q/<코드>`, `https://b.ddudun.kr/d/<코드>` → 둘 다 `park/?code=<코드>`
- QR에 들어가는 주소: `https://b.ddudun.kr/q/<코드>`

## API (`/park/api/*`, `pickle-pc-control/pams-relay/park_routes.py`)
`health` · `car` · `inbox` · `register`(이름·우편주소 포함) · `request`(move/note) · `reply` · `status` · `car-update` · `quote` · `inquiry` · `ask` · `login*` · `push`
서버가 없거나 끊기면 기기(`park.v2`)에 저장해 두고 **연결되면 자동 재전송**합니다.

## 서버 배포 (사무실 PC)
1. `pickle-pc-control/pams-relay/park_routes.py` → PC의 `C:\Users\Public\pams-relay\`
2. `/claim` 을 서빙하는 진입점의 `do_GET`/`do_POST` 맨 앞에
   ```python
   import park_routes
   if park_routes.handle(self, method, parsed, qs): return
   ```
3. 재기동 후 `https://< 터널 >/park/api/health` → `{"ok":true,"service":"ansim-park"}`
4. `park/api.json` 의 `api` 값을 현재 터널 주소로 (app.js `DEFAULT_API`도 함께)

리드는 `park_data.json` 에 쌓이고 `GET /park/api/leads?key=<admin_key>&fmt=csv` 로 내려받습니다.

## 파일
`index.html` · `app.css` · `app.js` · `sw.js`(캐시 `park-v11`) · `manifest.json` · `vendor/qrcode.js` · `img/hero-car.jpg`·`img/visitor-car.jpg` · `sticker/`(55×55mm 발주 시안, 별도 페이지)
