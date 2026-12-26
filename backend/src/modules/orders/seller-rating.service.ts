import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { lockUser } from "../users/users.repository.ts";
import { findItemsOfSeller, saveSellerRating } from "./seller-rating.repository.ts";

const alreadyRated = () => new AppError(409, "ALREADY_RATED", "이미 이 주문의 판매자 평점을 남겼습니다.");

// 한 주문에서 판매자마다 한 번만 평점을 남긴다 (FR-PO-08).
// 같은 판매자의 책을 여러 권 샀으면 구매확정한 첫 상품에 저장해서 평균에 한 번만 들어가게 한다.
export async function rateSeller(userId: number, orderId: number, sellerId: number, rating: number): Promise<void> {
  await withTransaction(async (conn) => {
    // 동시에 두 번 남겨도 하나만 저장되게 한 번에 하나씩 처리한다.
    await lockUser(conn, userId);
    const items = await findItemsOfSeller(conn, { userId, orderId, sellerId });
    if (items.length === 0) throw new AppError(404, "ORDER_NOT_FOUND", "이 판매자에게 산 주문을 찾을 수 없습니다.");
    if (items.some((item) => item.sellerRating !== null)) throw alreadyRated();
    const confirmed = items.find((item) => item.status === "CONFIRMED");
    if (!confirmed) throw new AppError(409, "NOT_CONFIRMED", "구매확정한 뒤 판매자 평점을 남길 수 있습니다.");
    if (!(await saveSellerRating(conn, confirmed.id, rating))) throw alreadyRated();
  });
}
