# 북네스트 (BookNest)

새 책과 중고 책을 한곳에서 비교하고 거래하는 온라인 도서 판매 시스템. 혼자 하는 개인 프로젝트다.

- 웹 `web/`: Next.js (회원, 관리자)
- 앱 `mobile/`: React Native CLI (회원). Expo는 쓰지 않는다.
- 서버 `backend/`: Express, TypeScript
- DB `db/`: MySQL 8.4

## 답변 방식

- 한국어로 짧고 쉽게, 비유를 섞어서 답한다.
- 기술이나 문법을 설명할 때는 기본 형식을 먼저 보여주고 설명한다.

## 작업 순서

- `docs/개발_단계.md` 순서대로 진행한다.
- 할 일마다 백엔드(API)와 테스트를 먼저 만들고, 이어서 웹 화면을 만든다. 둘 다 끝나면 다음 할 일로 넘어간다.
- 앱은 S8에서 만든다.
- 끝낸 일은 `docs/개발_단계.md`에서 `[x]`로 바꾼다.
- 요구사항에 없는 기능은 넣기 전에 나에게 물어본다.

## 기준 문서

- `docs/요구사항_정의서.docx`: 기능과 업무 규칙 (FR-UM-01 같은 ID)
- `docs/기술_정의서.docx`: API 규칙, 결제·환불·정산 처리, 예약 작업, 보안
- `db/booknest_schema.sql`: 테이블과 제약 조건

할 일을 시작할 때 관련 요구사항 ID의 상세 내용을 먼저 읽는다. docx는 텍스트로 바꿔서 읽는다.

```bash
textutil -convert txt -stdout docs/요구사항_정의서.docx | grep -A 15 'FR-UM-01$'
```

기술 결정이 바뀌면 기술 정의서를 먼저 고치고 코드를 바꾼다.

## 서버 코드 구조

`backend/src/modules/기능/` 안에서 역할을 나눈다. 요청은 위에서 아래로 흐른다.

| 파일 | 하는 일 | 하지 않는 일 |
|---|---|---|
| routes | 주소 연결, 로그인·권한 확인 | 업무 규칙 판단 |
| controller | 요청 값 검사(Zod), 응답 만들기 | SQL 실행 |
| service | 업무 규칙, 트랜잭션 | 요청·응답 객체 사용 |
| repository | SQL 실행 | 업무 규칙 판단 |

- 외부 API는 `backend/src/external/`에 모의 구현부터 만들고, 실제 구현과 함수 모양을 같게 한다.
- 예약 작업은 `backend/src/jobs/`에 둔다.

## 꼭 지킬 구현 규칙 (기술 정의서)

- 주소는 `/api/복수형-명사`, JSON은 camelCase, DB 컬럼은 snake_case로 쓴다.
- 오류 응답은 `{ "code": "OUT_OF_STOCK", "message": "재고가 부족합니다." }` 모양이다. `AppError`를 쓴다.
- 금액은 원 단위 정수다. 화면에서 보낸 금액을 믿지 않고 서버에서 다시 계산한다.
- SQL 값은 `?` 자리에 전달한다.
- 상태를 바꾸는 SQL에는 현재 상태 조건을 넣고, 바뀐 줄이 0개면 409를 돌려준다.
- 결제 같은 외부 API는 트랜잭션 밖에서 호출한다.
- 금액 계산은 기준 값의 앞뒤를 모두 테스트한다. 예: 19,999원과 20,000원.
- 테스트는 개발용과 다른 DB에서 실행한다.

## 명령어

```bash
cd backend && npm run dev                                       # 서버 (4000)
cd web && npm run dev                                           # 웹 (3000)

cd backend && npm run typecheck && npm test                     # 서버 검사
cd web && npm run typecheck && npm run lint && npm run build    # 웹 검사
cd mobile && npm run typecheck && npm run lint && npm test      # 앱 검사
```

- `db/booknest_schema.sql`을 실행하면 `booknest` DB의 기존 데이터가 모두 지워진다.
- 웹 코드를 쓰기 전에 `web/AGENTS.md`를 읽는다.

## 깃

- `main`에 바로 푸시하지 않는다. 할 일마다 브랜치를 만들고 PR로 합친다.
- 브랜치: `feature/signup`, `fix/login-error`, `docs/erd`, `test/refund`, `chore/ci`
- 커밋: `feat: 회원가입 API 추가 (FR-UM-01)`. 시작 글자는 `feat`, `fix`, `docs`, `test`, `chore` 중 하나다.
- PR의 자동 검사(서버와 DB, 웹, 앱)가 모두 통과한 뒤 합친다.

## 비밀 값

- 비밀번호와 API 키는 `backend/.env`에만 넣고 깃에 올리지 않는다.
- `backend/.env.example`에는 항목 이름만 적는다.
- 웹과 앱 코드에는 API 키를 넣지 않는다.
