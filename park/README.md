# 안심주차 웹앱 (`/park/`)

똘마니2 · 2026-12-03 · 1번 최종 수렴안(`#7367049221`) + 성현 님 수정 지시(`#7366926177`, `#7366448144`, `#7368725490`) 반영

**v2 디자인 전면 개편(12-03 14:30)** — Pretendard, 딥네이비/블루·에메랄드, 카드 그림자 계층, 유리창 스티커 목업.
화면 구조: 홈 · 방문자(/q/) · 차주(/d/) · 내 차량 · 알림 · 소통 · 마이 + 하단 5탭.

- 방문자: `https://b.ddudun.kr/q/<코드>` → `park/?q=<코드>`
- 차주: `https://b.ddudun.kr/d/<코드>` → `park/?d=<코드>`
- 직접: `https://soomonjjang-lab.github.io/pickle-mobile-chat/park/`

## 화면
| 화면 | 내용 |
|---|---|
| 방문자 `/q/` | 번호판·주차상태 · 정형 메시지 3종(출차/이중주차/특이사항)만 허용 · 이동 요청 · 하단 슬라이드 3장(비교견적 / 24시 긴급출동·간편청구 / 지인 QR 선물) |
| 차주 `/d/` | 상단 내 보험사 24시 출동 `tel:` · 중단 내 QR·주차상태·받은 요청·원터치 정형 답장 · 하단 자동차 다이렉트 비교견적 보기 · 스티커 발주 |
| 소통 | 공개 FAQ 기반 AI 상담(과실비율·보상 단정 금지) + `담당자에게 1:1 상담 남기기` |
| 무료 QR | 차량번호·연락처·보험사 + `[필수] 개인정보 수집·이용 및 제3자 제공 동의` → 코드 발급 |
| 선물 | 받는 분 번호 → 초대 링크 생성(문자 자동발송은 꺼 둠) |
| 마이 | 기기 세션·웹 푸시 설정·안심번호(050) 안내·개인정보 안내 |

차주 판별은 **URL 토큰이 아니라 기기 세션**(`localStorage park.v1.owner` + 서버 토큰 해시)으로만 합니다. 새 기기는 차주 폰 승인 후 열립니다.

## 서버 배포 (사무실 PC) — 리드 실수집에 필요
1. `pickle-pc-control/pams-relay/park_routes.py` 를 PC의 `C:\Users\Public\pams-relay\` 로 복사
2. PC에서 `/claim` 을 서빙하는 파이썬 진입점(예: `pams_relay.py` 또는 `claim_router_pc.py`를 부르는 러너)의
   `do_GET`/`do_POST` 맨 앞에 3줄 추가
   ```python
   import park_routes
   if park_routes.handle(self, method, parsed, qs):
       return
   ```
3. 재기동 후 `https://<현재 터널>/park/api/health` 가 `{"ok":true,"service":"ansim-park"}` 인지 확인
4. `park/api.json` 의 `api` 가 그 터널 주소인지 확인 (현재 값 그대로면 됨)
5. 확인: `python3 park_routes.py` 로 단독 실행 후 `python3 test_park_routes.py` (29항목)

리드는 `park_data.json` 에 쌓이고 `GET /park/api/leads?key=<admin_key>&fmt=csv` 로 내려받습니다.
관리키는 첫 실행 때 `park_config.json` 에 자동 생성됩니다(커밋 금지).

## 서버 (`pickle-pc-control/pams-relay/park_routes.py`)
- 단독 실행: `PARK_WEB_DIR=<이 폴더> python3 park_routes.py` (기본 8797)
- pams_relay에 붙일 때: `do_GET`/`do_POST` 맨 앞에 `import park_routes; if park_routes.handle(self, method, parsed, qs): return`
- 데이터: `park_data.json` (차량·요청·리드·로그인·푸시). 관리키는 `park_config.json` 자동 생성.
- 리드 내려받기: `GET /park/api/leads?key=<admin_key>&fmt=csv`
- 서버가 꺼져 있으면 앱은 **기기 저장 모드**로 동작하고 화면 상단/마이에 표시됩니다. 서버 주소는 `park/api.json` 한 파일로 바꿉니다.

## 개인정보·보안
- 공개 봇은 공개 FAQ만 답합니다. 사내 보리 KB(`bori_kb.json`)는 외부 배포 금지 자료라 공개 웹앱에 내보내지 않습니다.
- 비교견적·상담 리드는 동의문(수집항목·목적·보유기간·제3자 제공)을 화면에 명시하고 체크한 경우에만 저장합니다.
- QR에는 개인정보·토큰이 없습니다. 스티커에는 코드만 인쇄합니다.

## 스티커
발주용 시안은 `pickle-pc-control/docs/park-sticker/` (55×55mm 앞면 반전/뒷면, SVG·600dpi PNG·PDF, 생성기 `make_sticker.py`).
공개 사본은 `park/sticker/` — 발주 시트 페이지 `park/sticker/`(index.html) + `preview_sheet.png`·앞뒷면 PNG·PDF.

- 바탕: 검정 카드(#0C0E12), QR은 흰색 quiet zone 안. QR 27mm.
- 앞면(방문자): 잠시 주차 중 → QR → 카메라로 스캔 / 차량 이동 연락 / b.ddudun.kr/q/코드
- 뒷면(운전석): 내 보험사 24시 출동 → QR(b.ddudun.kr/d/코드) → 자동차 다이렉트 비교견적 보기
- 검증: OpenCV 디코드 600dpi·400px·240px·블러 통과, PDF 실사이즈 54.99mm
