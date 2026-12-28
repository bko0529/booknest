-- 북네스트(BookNest) DB 스키마 / MySQL 8.4 LTS
-- MySQL Workbench에서 이 파일을 열고 번개 버튼(전체 실행)을 누르면 된다.
-- 주의: 아래 DROP 문 때문에 다시 실행하면 booknest DB의 기존 데이터가 모두 지워진다.
DROP DATABASE IF EXISTS booknest;
CREATE DATABASE booknest CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE booknest;

-- ========== 1. 회원 ==========
CREATE TABLE users (
  id                    BIGINT AUTO_INCREMENT PRIMARY KEY,
  email                 VARCHAR(100) NOT NULL UNIQUE COMMENT '로그인 아이디. 탈퇴 시 withdrawn_번호 로 바꾼다',
  password_hash         VARCHAR(255) NOT NULL COMMENT '비밀번호 원문은 저장하지 않는다',
  name                  VARCHAR(50)  NOT NULL,
  nickname              VARCHAR(30)  NOT NULL UNIQUE COMMENT '회원 중고 판매자 이름으로 표시',
  phone                 VARCHAR(20)  NULL UNIQUE COMMENT '탈퇴 시 NULL',
  birth_date            DATE         NULL,
  role                  ENUM('USER','ADMIN') NOT NULL DEFAULT 'USER',
  status                ENUM('ACTIVE','DORMANT','WITHDRAWN') NOT NULL DEFAULT 'ACTIVE' COMMENT '정상/휴면/탈퇴',
  login_fail_count      INT NOT NULL DEFAULT 0,
  last_active_at        DATETIME NULL COMMENT '최종 접속일. 이용할 때 하루 한 번 갱신하고, 1년 지나면 휴면. NULL이면 가입일 기준',
  bank_name             VARCHAR(30) NULL COMMENT '정산 계좌',
  account_number        VARCHAR(50) NULL,
  account_holder        VARCHAR(50) NULL,
  point_balance         INT NOT NULL DEFAULT 0 COMMENT '적립금 잔액',
  unshipped_warnings    INT NOT NULL DEFAULT 0 COMMENT '미발송 경고. 3회면 판매 제한',
  sell_restricted_until DATETIME NULL COMMENT '이 시각까지 판매 제한',
  bundle_discount       INT NULL COMMENT '묶음 할인 금액. NULL이면 할인 없음',
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (point_balance >= 0),
  CHECK (bundle_discount BETWEEN 500 AND 10000)
) COMMENT='회원';

CREATE TABLE addresses (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id        BIGINT NOT NULL,
  recipient      VARCHAR(50)  NOT NULL,
  phone          VARCHAR(20)  NOT NULL,
  zipcode        VARCHAR(10)  NOT NULL,
  address        VARCHAR(200) NOT NULL,
  address_detail VARCHAR(200) NOT NULL,
  is_default     BOOLEAN NOT NULL DEFAULT FALSE,
  default_user_id BIGINT GENERATED ALWAYS AS (CASE WHEN is_default THEN user_id END) VIRTUAL
                 COMMENT '자동 계산: 기본 배송지를 회원당 1개로 제한',
  UNIQUE KEY uq_default_address (default_user_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='배송지 (회원당 최대 5개)';

CREATE TABLE sessions (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE COMMENT '토큰 원문은 저장하지 않는다(SHA-256)',
  client     ENUM('WEB','APP') NOT NULL COMMENT '웹은 쿠키, 앱은 휴대폰 보안 저장소에 토큰을 둔다',
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX (expires_at)
) COMMENT='로그인 세션';

CREATE TABLE identity_verifications (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  token_hash CHAR(64) NOT NULL UNIQUE COMMENT '인증을 마친 화면에 준 토큰의 SHA-256',
  purpose    ENUM('SIGNUP','FIND_EMAIL','RESET_PASSWORD','CHANGE_PHONE','UNLOCK_LOGIN','REACTIVATE') NOT NULL
             COMMENT '회원가입/아이디 찾기/비밀번호 재설정/전화번호 변경/로그인 제한 해제/휴면 해제',
  name       VARCHAR(50) NOT NULL,
  birth_date DATE NOT NULL,
  phone      VARCHAR(20) NOT NULL,
  expires_at DATETIME NOT NULL COMMENT '인증 후 10분',
  used_at    DATETIME NULL COMMENT '한 번 쓰면 다시 쓸 수 없다',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (expires_at)
) COMMENT='본인인증 결과 (만료되면 삭제)';

CREATE TABLE user_agreements (
  user_id   BIGINT NOT NULL,
  type      ENUM('TERMS','PRIVACY','AI_SEND') NOT NULL COMMENT '이용약관/개인정보 수집·이용/AI로 글과 사진 전송',
  version   VARCHAR(20) NOT NULL COMMENT '동의한 약관의 버전',
  agreed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, type, version),
  FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='약관 동의';

CREATE TABLE notifications (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT NOT NULL,
  type       ENUM('ORDER','DELIVERY','TRADE','BUYBACK','SETTLEMENT','WISHLIST','INQUIRY','ACCOUNT') NOT NULL
             COMMENT '주문/배송/회원 거래/매입/정산/관심도서/문의/계정',
  title      VARCHAR(100) NOT NULL,
  content    VARCHAR(300) NOT NULL,
  link_path  VARCHAR(200) NULL COMMENT '누르면 열 화면. 예: /orders/12',
  read_at    DATETIME NULL COMMENT 'NULL이면 읽지 않음',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '90일이 지나면 삭제',
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX (user_id, created_at), INDEX (user_id, read_at), INDEX (created_at)
) COMMENT='알림함';

-- ========== 2. 도서와 상품 ==========
CREATE TABLE categories (
  id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
) COMMENT='카테고리';

INSERT INTO categories (name) VALUES
  ('소설'), ('시·에세이'), ('인문'), ('역사'), ('사회·정치'), ('경제·경영'), ('자기계발'), ('과학'),
  ('컴퓨터·IT'), ('예술'), ('외국어'), ('어린이'), ('청소년'), ('만화'), ('기타');

CREATE TABLE books (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  category_id    BIGINT NULL,
  isbn           CHAR(13) NOT NULL UNIQUE,
  title          VARCHAR(200) NOT NULL,
  author         VARCHAR(100) NOT NULL,
  publisher      VARCHAR(100) NOT NULL,
  published_date DATE NULL,
  list_price     INT NOT NULL COMMENT '정가',
  cover_url      VARCHAR(500) NULL,
  description    TEXT NULL,
  toc            TEXT NULL COMMENT '목차',
  rating_avg     DECIMAL(3,2) NOT NULL DEFAULT 0,
  review_count   INT NOT NULL DEFAULT 0,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX (title), INDEX (author), INDEX (publisher),
  CHECK (list_price > 0)
) COMMENT='도서 (ISBN 하나 = 한 줄)';

CREATE TABLE wishlists (
  user_id    BIGINT NOT NULL,
  book_id    BIGINT NOT NULL,
  target_price INT NULL COMMENT '희망 가격. 이 가격 이하의 상품이 나오면 알린다',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, book_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (book_id) REFERENCES books(id),
  CHECK (target_price > 0)
) COMMENT='관심도서 (회원당 최대 100권)';

-- ========== 3. 직매입 (products가 buyback_items를 참조하므로 먼저 만든다) ==========
CREATE TABLE buyback_prices (
  book_id    BIGINT NOT NULL,
  grade      ENUM('BEST','GOOD','FAIR') NOT NULL COMMENT '최상/상/중',
  price      INT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (book_id, grade),
  FOREIGN KEY (book_id) REFERENCES books(id),
  CHECK (price > 0)
) COMMENT='매입가 (줄이 없으면 매입 불가)';

CREATE TABLE buyback_requests (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  request_no     VARCHAR(30) NOT NULL UNIQUE,
  user_id        BIGINT NOT NULL,
  payout_method  ENUM('CASH','POINT') NOT NULL,
  status         ENUM('PICKUP_WAIT','PICKED_UP','INSPECTING','REPLY_WAIT','CONFIRMED','COMPLETED','RETURNED','CANCELED')
                 NOT NULL DEFAULT 'PICKUP_WAIT' COMMENT '수거대기/수거완료/검수중/회원확인대기/매입확정/정산완료/반송/취소',
  pickup_no      VARCHAR(50) NULL,
  pickup_address VARCHAR(400) NOT NULL,
  reply_deadline DATETIME NULL COMMENT '변경 매입가 응답 기한(3일)',
  return_fee     INT NOT NULL DEFAULT 0 COMMENT '실제로 뺀 반송 배송비. 최대 2,500원, 매입 금액까지만',
  final_amount   INT NULL COMMENT '확정된 매입 금액 합계',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='매입신청 (한 번의 신청)';

CREATE TABLE buyback_items (
  id              BIGINT AUTO_INCREMENT PRIMARY KEY,
  request_id      BIGINT NOT NULL,
  book_id         BIGINT NOT NULL,
  requested_grade ENUM('BEST','GOOD','FAIR') NOT NULL,
  expected_price  INT NOT NULL COMMENT '신청 당시 매입가. 나중에 매입가가 바뀌어도 유지',
  grade_prices    JSON NOT NULL COMMENT '신청 당시 등급별 매입가. 판정 등급이 신청 등급보다 낮을 때 사용',
  judged_grade    ENUM('BEST','GOOD','FAIR','REJECT') NULL,
  final_price     INT NULL,
  decision        ENUM('PENDING','ACCEPTED','RETURNED') NOT NULL DEFAULT 'PENDING',
  FOREIGN KEY (request_id) REFERENCES buyback_requests(id),
  FOREIGN KEY (book_id) REFERENCES books(id)
) COMMENT='매입신청 도서 (책 한 권 = 한 줄, 신청당 최대 30권)';

CREATE TABLE products (
  id              BIGINT AUTO_INCREMENT PRIMARY KEY,
  book_id         BIGINT NOT NULL,
  type            ENUM('NEW','BUYBACK','MEMBER') NOT NULL COMMENT '새 책/직매입 중고/회원 중고',
  price           INT NOT NULL,
  status          ENUM('ON_SALE','SOLD_OUT','HELD','SOLD','STOPPED','HIDDEN','DELETED') NOT NULL DEFAULT 'ON_SALE'
                  COMMENT '판매중/품절/선점/판매완료/판매중지/숨김/삭제',
  stock           INT NULL COMMENT '새 책만 사용',
  grade           ENUM('BEST','GOOD','FAIR') NULL COMMENT '중고만 사용',
  seller_id       BIGINT NULL COMMENT '회원 중고만 사용',
  shipping_fee    INT NULL COMMENT '회원 중고만 사용 (0~4,000원)',
  description     VARCHAR(500) NULL COMMENT '회원 중고 상태 설명',
  image_urls      JSON NULL COMMENT '회원 중고 사진 1~5장',
  owner_note      VARCHAR(100) NULL COMMENT '전 주인의 한 줄 (회원 중고)',
  accepts_offers  BOOLEAN NOT NULL DEFAULT FALSE COMMENT '가격 제안을 받을지 (회원 중고)',
  buyback_item_id BIGINT NULL UNIQUE COMMENT '직매입 중고만 사용: 어떤 매입에서 온 책인지',
  hidden_reason   VARCHAR(300) NULL COMMENT '관리자가 숨긴 사유 (회원 중고)',
  held_by         BIGINT NULL COMMENT '선점한 회원',
  held_until      DATETIME NULL COMMENT '선점 만료 시각(10분)',
  new_book_id     BIGINT GENERATED ALWAYS AS (CASE WHEN type = 'NEW' THEN book_id END) VIRTUAL
                  COMMENT '자동 계산: 새 책 상품을 도서당 1개로 제한',
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_new_product (new_book_id),
  FOREIGN KEY (book_id) REFERENCES books(id),
  FOREIGN KEY (seller_id) REFERENCES users(id),
  FOREIGN KEY (held_by) REFERENCES users(id),
  FOREIGN KEY (buyback_item_id) REFERENCES buyback_items(id),
  INDEX (book_id, type, status, price),
  CHECK (price > 0),
  CHECK (stock >= 0),
  CHECK (shipping_fee BETWEEN 0 AND 4000),
  CONSTRAINT chk_member_only CHECK (type = 'MEMBER' OR (owner_note IS NULL AND accepts_offers = FALSE)),
  CONSTRAINT chk_hidden CHECK (status <> 'HIDDEN' OR (type = 'MEMBER' AND hidden_reason IS NOT NULL)),
  CONSTRAINT chk_type_columns CHECK (
       (type = 'NEW'     AND stock IS NOT NULL AND grade IS NULL     AND seller_id IS NULL)
    OR (type = 'BUYBACK' AND stock IS NULL     AND grade IS NOT NULL AND seller_id IS NULL AND buyback_item_id IS NOT NULL)
    OR (type = 'MEMBER'  AND stock IS NULL     AND grade IS NOT NULL AND seller_id IS NOT NULL AND shipping_fee IS NOT NULL))
) COMMENT='판매상품 (클래스 4개를 한 테이블로)';

CREATE TABLE product_reports (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_id  BIGINT NOT NULL,
  reporter_id BIGINT NOT NULL COMMENT '신고한 회원. 판매 회원에게 알리지 않는다',
  reason      ENUM('NOT_BOOK','FALSE_INFO','INAPPROPRIATE','ETC') NOT NULL COMMENT '책 아님/거짓 정보/부적절/기타',
  detail      VARCHAR(300) NOT NULL,
  status      ENUM('WAITING','HIDDEN','DISMISSED') NOT NULL DEFAULT 'WAITING' COMMENT '처리대기/숨김/문제없음',
  handled_by  BIGINT NULL COMMENT '처리한 관리자',
  handled_at  DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (product_id, reporter_id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (reporter_id) REFERENCES users(id),
  FOREIGN KEY (handled_by) REFERENCES users(id),
  INDEX (status, created_at)
) COMMENT='판매 글 신고 (상품마다 회원당 한 번)';

CREATE TABLE price_offers (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT NOT NULL,
  buyer_id   BIGINT NOT NULL,
  price      INT NOT NULL COMMENT '제안한 가격',
  status     ENUM('WAITING','ACCEPTED','REJECTED','EXPIRED','USED') NOT NULL DEFAULT 'WAITING'
             COMMENT '답변대기/수락/거절/만료/구매에 사용',
  expires_at DATETIME NOT NULL COMMENT '답변 기한 48시간, 수락하면 구매 기한 24시간으로 바꾼다',
  waiting_product_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'WAITING' THEN product_id END) VIRTUAL
             COMMENT '자동 계산: 답을 기다리는 제안을 회원과 상품마다 1개로 제한',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_waiting_offer (waiting_product_id, buyer_id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (buyer_id) REFERENCES users(id),
  INDEX (status, expires_at),
  CHECK (price > 0)
) COMMENT='가격 제안';

CREATE TABLE product_questions (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_id  BIGINT NOT NULL,
  user_id     BIGINT NOT NULL COMMENT '질문한 회원',
  question    VARCHAR(300) NOT NULL,
  answer      VARCHAR(300) NULL COMMENT '판매 회원의 답변',
  answered_at DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='상품 질문과 답변';

CREATE TABLE listing_drafts (
  user_id    BIGINT NOT NULL,
  book_id    BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, book_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (book_id) REFERENCES books(id)
) COMMENT='판매 준비 목록 (책장 사진으로 고른 도서)';

-- ========== 4. 주문 ==========
CREATE TABLE cart_items (
  user_id    BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  quantity   INT NOT NULL DEFAULT 1,
  price_when_added INT NOT NULL COMMENT '담을 때 가격. 가격이 바뀌면 알려준다',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, product_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  CHECK (quantity >= 1)
) COMMENT='장바구니';

CREATE TABLE orders (
  id               BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_no         VARCHAR(30) NOT NULL UNIQUE,
  user_id          BIGINT NOT NULL,
  status           ENUM('PENDING','PAID','FAILED') NOT NULL DEFAULT 'PENDING' COMMENT '결제대기/결제완료/결제실패',
  items_amount     INT NOT NULL COMMENT '상품 금액 합계',
  shipping_amount  INT NOT NULL DEFAULT 0 COMMENT '주문 당시 배송비 합계',
  discount_amount  INT NOT NULL DEFAULT 0 COMMENT '주문 당시 묶음 할인 합계',
  point_used       INT NOT NULL DEFAULT 0,
  pay_amount       INT NOT NULL COMMENT '실제 결제 금액',
  payment_method   VARCHAR(30) NULL,
  payment_key      VARCHAR(200) NULL UNIQUE COMMENT '결제 API가 준 번호. 환불할 때 쓴다',
  recipient        VARCHAR(50)  NOT NULL COMMENT '주문 당시 배송지를 복사해 둔다',
  recipient_phone  VARCHAR(20)  NOT NULL,
  zipcode          VARCHAR(10)  NOT NULL,
  address          VARCHAR(400) NOT NULL,
  delivery_message VARCHAR(50) NULL,
  expires_at       DATETIME NOT NULL COMMENT '결제 기한(10분). 지나면 재고와 선점을 되돌린다',
  paid_at          DATETIME NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX (status, expires_at),
  CHECK (point_used >= 0),
  CHECK (discount_amount >= 0),
  CHECK (pay_amount = items_amount - discount_amount + shipping_amount - point_used)
) COMMENT='주문 (결제 한 번 = 한 줄)';

CREATE TABLE deliveries (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id      BIGINT NOT NULL,
  seller_id     BIGINT NULL COMMENT 'NULL이면 북네스트가 발송',
  status        ENUM('READY','PREPARING','SHIPPED','SHIPPING','DELIVERED','CANCELED') NOT NULL DEFAULT 'READY'
                COMMENT '결제완료(발송 전)/상품준비/발송/배송중/배송완료/취소. 회원 중고는 READY에서 SHIPPING으로 바뀐다',
  shipping_fee  INT NOT NULL DEFAULT 0 COMMENT '지금까지 실제로 받은 배송비. 일부 취소하면 다시 계산한다',
  discount_amount INT NOT NULL DEFAULT 0 COMMENT '지금 적용된 묶음 할인. 일부 취소하면 다시 계산한다',
  carrier       VARCHAR(30) NULL,
  tracking_no   VARCHAR(50) NULL,
  ship_deadline DATETIME NULL COMMENT '회원 중고: 영업일 3일',
  shipped_at    DATETIME NULL,
  delivered_at  DATETIME NULL COMMENT '7일 뒤 자동 구매확정',
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (seller_id) REFERENCES users(id),
  INDEX (status, ship_deadline), INDEX (status, delivered_at)
) COMMENT='배송 (보내는 사람별로 한 줄)';

CREATE TABLE order_items (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id      BIGINT NOT NULL,
  delivery_id   BIGINT NOT NULL,
  product_id    BIGINT NOT NULL,
  quantity      INT NOT NULL DEFAULT 1,
  unit_price    INT NOT NULL COMMENT '주문 당시 가격을 복사해 둔다. 수락된 제안이 있으면 제안 가격',
  discount_amount INT NOT NULL DEFAULT 0 COMMENT '이 상품에 나눠진 묶음 할인',
  point_used    INT NOT NULL DEFAULT 0 COMMENT '이 상품에 나눠진 적립금. 부분 환불 계산용',
  status        ENUM('ORDERED','CANCELED','RETURN_REQUESTED','DISPUTED','CONFIRMED','REFUNDED') NOT NULL DEFAULT 'ORDERED'
                COMMENT '주문됨/취소/반품요청/분쟁중/구매확정/환불완료',
  refund_amount INT NULL COMMENT '결제 수단으로 돌려준 금액',
  refund_point  INT NULL COMMENT '적립금으로 돌려준 금액',
  seller_rating TINYINT NULL COMMENT '판매자 평점 1~5',
  confirmed_at  DATETIME NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (delivery_id) REFERENCES deliveries(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  CHECK (quantity >= 1),
  CHECK (seller_rating BETWEEN 1 AND 5)
) COMMENT='주문상품 (취소, 반품, 구매확정은 여기 단위)';

-- ========== 5. 주문 이후 ==========
CREATE TABLE return_requests (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_item_id BIGINT NOT NULL,
  reason        ENUM('CHANGE_OF_MIND','DEFECT','WRONG_ITEM','GRADE_MISMATCH') NOT NULL,
  detail        VARCHAR(300) NOT NULL,
  image_urls    JSON NULL,
  status        ENUM('REQUESTED','APPROVED','REJECTED','COMPLETED') NOT NULL DEFAULT 'REQUESTED',
  reject_reason VARCHAR(300) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_item_id) REFERENCES order_items(id)
) COMMENT='반품 (새 책, 직매입 중고)';

CREATE TABLE disputes (
  id               BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_item_id    BIGINT NOT NULL UNIQUE,
  reason           ENUM('GRADE_MISMATCH','WRONG_BOOK','NOT_RECEIVED') NOT NULL,
  detail           VARCHAR(500) NOT NULL,
  image_urls       JSON NULL,
  reply            VARCHAR(500) NULL COMMENT '판매 회원 소명',
  reply_image_urls JSON NULL,
  reply_deadline   DATETIME NOT NULL COMMENT '소명 기한(3일)',
  status           ENUM('REPLY_WAIT','JUDGE_WAIT','RETURN_WAIT','CLOSED_REFUND','CLOSED_SETTLE') NOT NULL DEFAULT 'REPLY_WAIT'
                   COMMENT '소명대기/판정대기/반송대기/환불종료/정산종료. 미수령은 반송대기 없이 환불',
  return_deadline  DATETIME NULL COMMENT '반송 기한(환불 결정 후 7일)',
  return_carrier   VARCHAR(30) NULL COMMENT '반송 택배사',
  return_tracking_no VARCHAR(50) NULL COMMENT '반송 송장번호',
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at        DATETIME NULL,
  FOREIGN KEY (order_item_id) REFERENCES order_items(id)
) COMMENT='분쟁 (회원 중고)';

CREATE TABLE reviews (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id       BIGINT NOT NULL,
  book_id       BIGINT NOT NULL,
  order_item_id BIGINT NOT NULL COMMENT '구매확정한 상품인지 확인용',
  rating        TINYINT NOT NULL,
  content       VARCHAR(500) NOT NULL,
  image_urls    JSON NULL,
  removed_at    DATETIME NULL COMMENT '관리자가 삭제한 시각. 줄을 남겨 다시 등록하지 못하게 한다. 본인이 삭제하면 줄을 지운다',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, book_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (book_id) REFERENCES books(id),
  FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CHECK (rating BETWEEN 1 AND 5)
) COMMENT='리뷰 (도서마다 한 번)';

CREATE TABLE settlements (
  id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id            BIGINT NOT NULL COMMENT '돈을 받을 회원',
  order_item_id      BIGINT NULL UNIQUE COMMENT '회원 중고 판매 대금일 때',
  buyback_request_id BIGINT NULL UNIQUE COMMENT '매입 대금일 때',
  fee                INT NOT NULL DEFAULT 0 COMMENT '실제 판매 금액의 수수료 10%. 배송비에는 적용하지 않는다',
  shipping_fee       INT NOT NULL DEFAULT 0 COMMENT '함께 보낼 배송비. 배송마다 한 번만 더한다',
  amount             INT NOT NULL COMMENT '실제 보낼 금액 (실제 판매 금액 - 수수료 + 배송비)',
  status             ENUM('SCHEDULED','DONE','HOLD') NOT NULL DEFAULT 'SCHEDULED' COMMENT '정산예정/완료/보류',
  scheduled_date     DATE NOT NULL,
  settled_at         DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  FOREIGN KEY (buyback_request_id) REFERENCES buyback_requests(id),
  INDEX (status, scheduled_date),
  CONSTRAINT chk_settle_source CHECK ((order_item_id IS NULL) <> (buyback_request_id IS NULL))
) COMMENT='정산 (계좌로 보낼 돈)';

CREATE TABLE point_histories (
  id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id            BIGINT NOT NULL,
  amount             INT NOT NULL COMMENT '지급은 +, 사용은 -',
  reason             ENUM('SIGNUP','PURCHASE','BUYBACK','USE','RESTORE','EXPIRE') NOT NULL
                     COMMENT '가입/구매확정 3%/매입 110%/사용/복구/탈퇴 소멸',
  order_id           BIGINT NULL,
  buyback_request_id BIGINT NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (buyback_request_id) REFERENCES buyback_requests(id)
) COMMENT='적립금 내역';

-- ========== 6. 고객센터 ==========
CREATE TABLE inquiries (
  id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id            BIGINT NOT NULL,
  category           ENUM('ORDER','RETURN','BUYBACK','MEMBER_TRADE','ACCOUNT','ETC') NOT NULL,
  title              VARCHAR(100) NOT NULL,
  content            VARCHAR(1000) NOT NULL,
  image_urls         JSON NULL,
  order_item_id      BIGINT NULL COMMENT '관련 주문/거래 첨부',
  buyback_request_id BIGINT NULL COMMENT '관련 매입 신청 첨부',
  status             ENUM('WAITING','ANSWERED') NOT NULL DEFAULT 'WAITING',
  answer             VARCHAR(1000) NULL,
  answered_by        BIGINT NULL COMMENT '답변한 관리자',
  answered_at        DATETIME NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (answered_by) REFERENCES users(id),
  FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  FOREIGN KEY (buyback_request_id) REFERENCES buyback_requests(id),
  INDEX (status, created_at)
) COMMENT='문의';

CREATE TABLE faqs (
  id       BIGINT AUTO_INCREMENT PRIMARY KEY,
  category VARCHAR(30)  NOT NULL,
  question VARCHAR(200) NOT NULL,
  answer   TEXT NOT NULL
) COMMENT='자주 묻는 질문';

-- ========== 7. 독서 기록과 AI ==========
CREATE TABLE bookshelf_items (
  user_id     BIGINT NOT NULL,
  book_id     BIGINT NOT NULL,
  status      ENUM('READING','DONE') NOT NULL DEFAULT 'READING' COMMENT '읽는 중/다 읽음',
  started_on  DATE NULL,
  finished_on DATE NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, book_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (book_id) REFERENCES books(id),
  CHECK (finished_on >= started_on)
) COMMENT='내 책장';

CREATE TABLE reading_notes (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT NOT NULL,
  book_id    BIGINT NOT NULL,
  sentence   VARCHAR(200) NULL COMMENT '마음에 든 문장',
  page       INT NULL,
  thought    VARCHAR(500) NULL COMMENT '감상',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id, book_id) REFERENCES bookshelf_items(user_id, book_id) ON DELETE CASCADE,
  CONSTRAINT chk_note_content CHECK (sentence IS NOT NULL OR thought IS NOT NULL)
) COMMENT='독서 기록 (본인만 볼 수 있다)';

CREATE TABLE ai_usages (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT NOT NULL,
  feature    ENUM('SEARCH','LISTING','GRADE','SHELF') NOT NULL COMMENT '책 찾기/판매 글/등급/책장 사진',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX (user_id, created_at)
) COMMENT='AI 사용 횟수 (회원당 하루 20번)';
