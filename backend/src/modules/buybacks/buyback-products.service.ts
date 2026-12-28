import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify } from "../notifications/notifications.service.ts";
import { findWisherIds } from "../wishlists/wishlists.repository.ts";
import { findWaitingItems, insertBuybackProduct, lockWaitingItem } from "./buyback-products.repository.ts";

const PAGE_SIZE = 20;
const gradeNames = { BEST: "최상", GOOD: "상", FAIR: "중" };
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;

export async function listWaitingItems(page: number) {
  return { ...(await findWaitingItems(page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

// 판매 중인 새 책보다 싸야 한다. 판매 중인 새 책이 없으면 정가와 비교한다 (FR-BB-09).
export function checkProductPrice(price: number, { newPrice, listPrice }: { newPrice: number | null; listPrice: number }): void {
  if (price < (newPrice ?? listPrice)) return;
  const compared = newPrice === null ? `정가(${won(listPrice)})` : `새 책 판매가(${won(newPrice)})`;
  throw new AppError(400, "PRICE_OUT_OF_RANGE", `판매가는 ${compared}보다 낮아야 합니다.`);
}

// 매입한 책 한 권을 상품 하나로 등록한다. 등급은 검수에서 판정한 등급을 그대로 쓰고, 상품번호는 products의 id다.
// 관심 도서로 등록한 회원에게 알린다 (FR-SC-08).
export async function registerBuybackProduct(itemId: number, price: number): Promise<{ id: number }> {
  const { id, item, wisherIds } = await withTransaction(async (conn) => {
    const item = await lockWaitingItem(conn, itemId);
    if (!item) {
      throw new AppError(409, "NOT_REGISTRABLE", "이미 등록했거나 매입이 확정되지 않은 책입니다. 새로고침한 뒤 확인해 주세요.");
    }
    checkProductPrice(price, item);
    const id = await insertBuybackProduct(conn, item, price);
    return { id, item, wisherIds: await findWisherIds(conn, item.bookId) };
  });
  await notify(wisherIds, {
    type: "WISHLIST",
    title: "관심 도서 중고 등록",
    content: `「${item.title}」 직매입 중고(${gradeNames[item.grade]})가 ${won(price)}에 올라왔습니다.`,
    linkPath: `/books/${item.bookId}`,
  });
  return { id };
}
