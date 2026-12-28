import { expect, it } from "vitest";
import { findContact } from "../src/contact-check.ts";

it.each([
  ["010-1234-5678로 연락 주세요", "전화번호"],
  ["01012345678", "전화번호"],
  ["010 1234 5678", "전화번호"],
  ["０１０.１２３４.５６７８", "전화번호"],
  ["02)123-4567", "전화번호"],
  ["+82 10-1234-5678", "전화번호"],
  ["신한 110-123-456789", "계좌번호"],
  ["1101234567", "계좌번호"],
  ["https://example.com/a", "웹 주소"],
  ["WWW.example.org", "웹 주소"],
  ["open.kakao.com/o/abc", "웹 주소"],
  ["reader@example.co.kr", "웹 주소"],
  ["네이버.com에서 봐요", "웹 주소"],
])("%s → %s", (text, found) => expect(findContact(text)).toBe(found));

it.each([
  "2020년 5월 3일에 샀고 320쪽까지 읽었어요.",
  "2020.05.03에 산 3판 2쇄예요. 정가 18,000원.",
  "ISBN 9788912345678과 978-89-1234-567-8이 같은 책인가요?",
  "ASP.NET 책이에요. 표지는 깨끗합니다.",
  "밑줄이 있나요? 네. 조금 있어요...",
  "계좌 123456789", // 9자리는 계좌번호로 보지 않는다.
])("%s는 등록할 수 있다", (text) => expect(findContact(text)).toBeNull());
