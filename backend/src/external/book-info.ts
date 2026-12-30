import { defineExternal } from "./external.ts";

// 도서 정보 API (FR-ES-03). 지금은 모의 구현이며 책은 모두 지어낸 것이다.
export type BookInfo = {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedDate: string | null;
  listPrice: number;
  coverUrl: string | null;
};

const coverUrl = "/covers/sample.svg";
const books: BookInfo[] = [
  { isbn: "9788900000015", title: "달빛 서점의 고양이", author: "한서윤", publisher: "모의출판", publishedDate: "2024-03-15", listPrice: 16800, coverUrl },
  { isbn: "9788900000022", title: "처음 만나는 데이터베이스", author: "정도윤", publisher: "샘플북스", publishedDate: "2025-01-10", listPrice: 32000, coverUrl },
  { isbn: "9788900000039", title: "골목길 경제학", author: "오지훈", publisher: "모의출판", publishedDate: "2023-09-01", listPrice: 19000, coverUrl },
  { isbn: "9788900000046", title: "느리게 걷는 연습", author: "문가람", publisher: "예시책방", publishedDate: "2022-05-20", listPrice: 14500, coverUrl },
  { isbn: "9788900000053", title: "별을 세는 아이들", author: "서하린", publisher: "샘플북스", publishedDate: "2025-06-05", listPrice: 13000, coverUrl },
  { isbn: "9788900000060", title: "오래된 지도의 비밀", author: "강민재", publisher: "예시책방", publishedDate: null, listPrice: 21000, coverUrl: null },
];

// 일치하는 책이 없으면 null을 돌려준다. ISBN이 9999로 끝나면 API 연결 실패를 흉내 낸다.
export const findBookInfo = defineExternal(
  "도서 정보",
  async (_signal, isbn: string): Promise<BookInfo | null> => {
    if (isbn.endsWith("9999")) throw new Error("모의 연결 실패");
    return books.find((book) => book.isbn === isbn) ?? null;
  },
);

// 제목에 이 글자가 든 책을 찾는다. 띄어쓰기는 보지 않는다. 책장 사진에서 읽은 제목을 찾을 때 쓴다 (FR-MK-22).
export const searchBookInfo = defineExternal("도서 정보", async (_signal, title: string): Promise<BookInfo[]> => {
  const wanted = title.replace(/\s/g, "");
  return books.filter((book) => book.title.replace(/\s/g, "").includes(wanted));
});
