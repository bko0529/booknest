// 메인 화면과 검색 결과가 함께 쓰는 도서 한 칸
export type BookCard = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  // 새 책을 팔지 않거나 판매 중지했으면 둘 다 null
  newPrice: number | null;
  newStatus: "ON_SALE" | "SOLD_OUT" | null;
  usedLowestPrice: number | null;
};

// books는 b, 새 책 상품은 n으로 이름 붙여 쓴다.
export const CARD_COLUMNS = `b.id, b.title, b.author, b.publisher, b.cover_url AS coverUrl,
  n.price AS newPrice, n.status AS newStatus,
  (SELECT MIN(u.price) FROM products u
    WHERE u.book_id = b.id AND u.type <> 'NEW' AND u.status = 'ON_SALE') AS usedLowestPrice`;

// 판매 중지하거나 삭제한 새 책은 보여주지 않는다. 품절은 보여준다.
export const VISIBLE_NEW = "n.book_id = b.id AND n.type = 'NEW' AND n.status IN ('ON_SALE', 'SOLD_OUT')";
