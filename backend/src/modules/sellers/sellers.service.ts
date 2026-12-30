import { AppError } from "../../middlewares/error.ts";
import { findSeller, findSellerProducts } from "./sellers.repository.ts";

const PAGE_SIZE = 20;

// 판매자의 닉네임, 평균 평점, 묶음 할인, 판매 중인 상품 (FR-SC-09). 지금 파는 상품이 없어도 판매자는 보여준다.
export async function getSellerPage(id: number, page: number) {
  const seller = await findSeller(id);
  if (!seller) throw new AppError(404, "SELLER_NOT_FOUND", "판매자를 찾을 수 없습니다.");
  return { ...seller, ...(await findSellerProducts(id, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}
