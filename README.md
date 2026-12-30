# 북네스트 (BookNest)

새 책과 중고 책을 한곳에서 비교하고 거래하는 온라인 도서 판매 시스템입니다.

- **새 책**: 북네스트가 직접 판매
- **직매입 중고**: 북네스트가 회원의 책을 사서 검수한 뒤 판매
- **회원 간 거래**: 회원끼리 거래하고, 구매확정 후 판매자에게 정산

회원은 웹과 앱에서, 관리자는 웹에서 이용합니다.

> 개발 중입니다. 웹 기능은 모두 만들었고, 지금은 앱을 만들고 있습니다. 결제, 배송 조회, AI 같은 외부 서비스는 모의로 동작합니다.

## 기술 스택

| 구분 | 기술 |
|---|---|
| 웹 | Next.js 16, TypeScript, Tailwind CSS |
| 앱 | React Native 0.89, TypeScript |
| 서버 | Node.js 26, Express 5, TypeScript |
| DB | MySQL 8.4 |
| 테스트 | Vitest, Supertest, Jest |

## 폴더

| 폴더 | 내용 |
|---|---|
| `web/` | 웹 (회원, 관리자) |
| `mobile/` | iOS, Android 앱 (회원) |
| `backend/` | API 서버 |
| `db/` | 테이블 생성 SQL |
| `docs/` | 요구사항 정의서, 기술 정의서, 개발 단계, ERD |

## 문서

- [요구사항 정의서](docs/요구사항_정의서.docx)
- [기술 정의서](docs/기술_정의서.docx)
- [개발 단계](docs/개발_단계.md)
- [DB 생성 SQL](db/booknest_schema.sql)

![전체 ERD](docs/erd/ERD_1_전체_관계.png)

## 실행 방법

Node.js 26과 MySQL 8.4가 필요합니다.

### 1. DB 만들기 (처음 한 번)

```bash
mysql -u root -p < db/booknest_schema.sql
```

다시 실행하면 `booknest` DB의 기존 데이터가 모두 지워집니다.

### 2. 서버

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

`npm run dev` 전에 `.env`의 `DB_PASSWORD`에 MySQL 비밀번호를 적습니다.
http://localhost:4000/api/health 에서 확인합니다.

관리자 계정은 회원가입으로 만들 수 없고, `backend` 폴더에서 아래 명령으로 만듭니다.

```bash
npm run create-admin
```

### 3. 웹 (새 터미널)

```bash
cd web
npm install
npm run dev
```

http://localhost:3000 에서 확인합니다.

### 4. 앱 (새 터미널)

맥에서 처음 한 번 준비합니다. [React Native 공식 설치 안내](https://reactnative.dev/docs/set-up-your-environment)도 참고합니다.

- 공통: `brew install watchman`
- iOS: App Store에서 Xcode를 설치하고 한 번 실행한 뒤 iOS 시뮬레이터를 받습니다.
- Android: JDK 17과 Android Studio를 설치하고 에뮬레이터를 만듭니다.

```bash
cd mobile
npm install
```

iOS는 아래 명령으로 실행합니다. `bundle`로 시작하는 두 줄은 처음 한 번, 그리고 앱 라이브러리를 추가했을 때만 실행합니다.

```bash
bundle install
bundle exec pod install --project-directory=ios
npm run ios
```

Android는 에뮬레이터를 켜고 실행합니다.

```bash
npm run android
```

Android 휴대폰을 USB로 연결했다면 `adb reverse tcp:4000 tcp:4000`을 먼저 실행해야 서버에 접속됩니다.

### 검사

서버 테스트는 MySQL을 켜고 실행합니다. 개발용과 다른 `booknest_test` DB를 매번 새로 만들어 쓰므로 `booknest` DB는 바뀌지 않습니다.

```bash
cd backend && npm run typecheck && npm test
cd ../web && npm run typecheck && npm run lint && npm run build
cd ../mobile && npm run typecheck && npm run lint && npm test
```

## 깃 사용 방법

`main`에는 바로 푸시하지 않고, 할 일마다 브랜치를 만들어 Pull Request로 합칩니다.

```bash
git switch main
git pull
git switch -c feature/signup
# 코드 작성
git add .
git commit -m "feat: 회원가입 API 추가 (FR-UM-01)"
git push -u origin feature/signup
```

| 시작 글자 | 쓰는 때 | 브랜치 예 |
|---|---|---|
| `feat` | 새 기능 | `feature/signup` |
| `fix` | 오류 수정 | `fix/login-error` |
| `docs` | 문서 | `docs/erd` |
| `test` | 테스트 | `test/refund` |
| `chore` | 설정, 라이브러리 | `chore/ci` |

Pull Request를 만들면 GitHub Actions가 서버와 DB, 웹, 앱을 자동으로 검사합니다. 세 가지가 모두 초록색일 때 합칩니다.

## 개발 단계

할 일과 요구사항 ID는 [개발 단계](docs/개발_단계.md)에서 관리합니다.

- [x] S1. 회원: 웹에서 가입하고 로그인할 수 있다.
- [x] S2. 도서: 관리자가 책을 등록하면 누구나 검색해서 볼 수 있다.
- [x] S3. 구매: 새 책을 장바구니에 담아 모의 결제까지 할 수 있다.
- [x] S4. 주문 이후: 발송, 취소, 반품, 구매확정이 규칙대로 처리된다.
- [x] S5. 회원 간 거래: 회원끼리 중고 책을 사고팔고 정산까지 된다.
- [x] S6. 매입과 운영: 북네스트가 중고 책을 사들여 팔고, 관리자 기능이 모두 된다.
- [x] S7. 북네스트만의 기능: 가격 제안, 독서 기록, AI 도우미, 제일 싼 조합 찾기를 웹에서 쓸 수 있다.
- [ ] S8. 앱과 배포: 휴대폰 앱에서 구매하고, 인터넷 주소로 접속할 수 있다.
