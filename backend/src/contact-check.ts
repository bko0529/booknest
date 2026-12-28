import { AppError } from "./middlewares/error.ts";

// 도서 번호(ISBN)는 숫자 13자리라 계좌번호로 잘못 볼 수 있어 먼저 뺀다.
const ISBN = /(?<!\d)97[89](?:-?\d){10}(?!\d)/g;
// 010-1234-5678, 02) 123-4567, +82 10 1234 5678
const PHONE = /(?<!\d)(?:\+?82[\s.-]*\(?0?|0)\d{1,2}[\s.)-]*\d{3,4}[\s.-]*\d{4}(?!\d)/;
// 숫자 10~16자리. 사이에 - 나 . 를 넣은 것도 찾는다.
const ACCOUNT = /(?<!\d)\d(?:[.-]?\d){9,15}(?!\d)/;
// 책 이름에 자주 나오는 ASP.NET, VB.NET은 웹 주소로 보지 않는다.
const WEB_ADDRESS =
  /https?:\/\/|www\.|[a-z0-9가-힣-](?<!\b(?:asp|vb|ado))\.(?:com|net|org|kr|co|io|me|shop|store|site|link|ly|gg|app|dev|xyz|info|biz|한국)(?![a-z0-9])/i;

// 회원끼리 직접 연락해 거래하지 않게 막는 값의 이름. 없으면 null (FR-MK-15, FR-MK-18)
export function findContact(text: string): string | null {
  // 전각 숫자(０１０)도 같은 글자로 바꿔서 본다.
  const plain = text.normalize("NFKC").replace(ISBN, " ");
  if (PHONE.test(plain)) return "전화번호";
  if (ACCOUNT.test(plain)) return "계좌번호";
  if (WEB_ADDRESS.test(plain)) return "웹 주소";
  return null;
}

// name은 조사까지 붙여 받는다. 예: "질문에"
export function rejectContact(text: string | null, name: string): void {
  const found = text && findContact(text);
  if (!found) return;
  throw new AppError(400, "CONTACT_NOT_ALLOWED", `${name} ${found}를 적을 수 없습니다. 지우고 다시 등록해 주세요.`);
}
