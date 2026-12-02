# 보험금 청구서 링크 (고객 작성 화면)

`https://soomonjjang-lab.github.io/pickle-mobile-chat/claim/?t={token}&api={서버}`

- 단일 HTML(빌드 없음). 5단계: 작성 → 서류 첨부 → 자필서명 → PDF 3종 → 팩스전송.
- `carriers.json` 은 보험사 40곳의 청구 팩스번호 표(서버 없이도 보험사 선택·팩스 자동입력이 동작하도록).
- PDF 생성·팩스는 백엔드 `pickle-pc-control/pams-relay/claim_routes.py` 가 처리합니다.
- 서버 주소는 링크의 `api=` 파라미터 또는 4단계 "서버 연결 설정"으로 지정합니다.

수정 시 주의
- 팩스번호를 바꾸면 `pams-relay/data/claim_carriers.json` 과 이 폴더의 `carriers.json` 을 함께 고쳐 주세요
  (`pams-relay/tools/gen_carriers.py` 로 생성).
- 실제 고객 정보로 시험하지 마세요.
