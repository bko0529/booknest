import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify, shorten } from "../notifications/notifications.service.ts";
import { lockUser } from "../users/users.repository.ts";
import {
  bookExists,
  findWish,
  findWishedBookIds,
  insertWish,
  updateTargetPrice,
  type Wisher,
} from "./wishlists.repository.ts";

const MAX_WISHES = 100;
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;

// 이미 등록한 도서이면 그대로 둔다. 버튼을 두 번 눌러도 오류가 나지 않는다.
export async function addWish(userId: number, bookId: number): Promise<void> {
  if (!(await bookExists(bookId))) throw new AppError(404, "BOOK_NOT_FOUND", "도서를 찾을 수 없습니다.");
  await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const wished = await findWishedBookIds(conn, userId);
    if (wished.includes(bookId)) return;
    if (wished.length >= MAX_WISHES) {
      throw new AppError(
        409,
        "WISHLIST_FULL",
        `관심 도서는 ${MAX_WISHES}권까지 등록할 수 있습니다. 기존 관심 도서를 해제한 뒤 다시 등록해 주세요.`,
      );
    }
    await insertWish(conn, userId, bookId);
  });
}

// 관심 도서마다 희망 가격을 정하거나 바꾸거나 지운다 (FR-SC-11).
export async function setTargetPrice(userId: number, bookId: number, targetPrice: number | null): Promise<void> {
  const notWished = () => new AppError(404, "WISH_NOT_FOUND", "관심 도서로 등록한 뒤 희망 가격을 정해 주세요.");
  const wish = await findWish(userId, bookId);
  if (!wish) throw notWished();
  if (targetPrice !== null && targetPrice > wish.listPrice) {
    throw new AppError(400, "PRICE_OUT_OF_RANGE", `희망 가격은 정가(${won(wish.listPrice)})보다 높을 수 없습니다.`);
  }
  if (!(await updateTargetPrice(userId, bookId, targetPrice))) throw notWished();
}

const gradeNames = { BEST: "최상", GOOD: "상", FAIR: "중" };
type Listed = { bookId: number; title: string; price: number } & (
  | { type: "NEW" }
  | { type: "BUYBACK" | "MEMBER"; grade: keyof typeof gradeNames }
);
const nameOf = (product: Listed): string =>
  product.type === "NEW"
    ? "새 책"
    : `${product.type === "BUYBACK" ? "직매입" : "회원"} 중고(${gradeNames[product.grade]})`;

// 새로 등록한 상품을 알린다. 희망 가격을 정한 회원에게는 조건에 맞는 상품만,
// 정하지 않은 회원에게는 중고 상품만 알린다 (FR-SC-08, FR-SC-11). 희망 가격은 배송비를 뺀 판매가와 비교한다.
export async function notifyListed(wishers: Wisher[], product: Listed): Promise<void> {
  const book = `「${shorten(product.title)}」 ${nameOf(product)}${product.type === "NEW" ? "이" : "가"}`;
  const linkPath = `/books/${product.bookId}`;
  if (product.type !== "NEW") {
    await notify(wishers.filter(({ targetPrice }) => targetPrice === null).map(({ userId }) => userId), {
      type: "WISHLIST",
      title: "관심 도서 중고 등록",
      content: `${book} ${won(product.price)}에 올라왔습니다.`,
      linkPath,
    });
  }
  await notify(wishers.filter(({ targetPrice }) => targetPrice !== null && product.price <= targetPrice).map(({ userId }) => userId), {
    type: "WISHLIST",
    title: "희망 가격 상품 등록",
    content: `${book} 희망 가격 이하인 ${won(product.price)}에 올라왔습니다.`,
    linkPath,
  });
}

// 희망 가격보다 높던 판매가가 희망 가격 이하로 바뀌었을 때만 알린다 (FR-SC-11).
export async function notifyPriceDrop(wishers: Wisher[], product: Listed, previousPrice: number): Promise<void> {
  const reached = wishers.filter(
    ({ targetPrice }) => targetPrice !== null && previousPrice > targetPrice && product.price <= targetPrice,
  );
  await notify(reached.map(({ userId }) => userId), {
    type: "WISHLIST",
    title: "희망 가격 도달",
    content: `「${shorten(product.title)}」 ${nameOf(product)}의 판매가가 희망 가격 이하인 ${won(product.price)}으로 바뀌었습니다.`,
    linkPath: `/books/${product.bookId}`,
  });
}

// 품절이던 새 책이 다시 들어왔을 때 알린다. 희망 가격을 정했으면 조건에 맞을 때만 알린다 (FR-SC-08, FR-SC-11).
export async function notifyRestocked(
  wishers: Wisher[],
  { bookId, title, price }: { bookId: number; title: string; price: number },
): Promise<void> {
  await notify(wishers.filter(({ targetPrice }) => targetPrice === null || price <= targetPrice).map(({ userId }) => userId), {
    type: "WISHLIST",
    title: "관심 도서 재입고",
    content: `「${shorten(title)}」 새 책이 다시 들어왔습니다.`,
    linkPath: `/books/${bookId}`,
  });
}
