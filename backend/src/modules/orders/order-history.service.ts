import { AppError } from "../../middlewares/error.ts";
import { bundleBySeller } from "../cart/shipping-fee.ts";
import { calculateEarnedPoints } from "../points/points.service.ts";
import { findOrderedItems, findOrderInfo, findOrders, type OrderedItem } from "./order-history.repository.ts";

const PAGE_SIZE = 20;

const toItem = ({ id, productId, bookId, title, coverUrl, type, grade, price, quantity, status }: OrderedItem) => ({
  id, productId, bookId, title, coverUrl, type, grade, price, quantity, status,
});

export async function getOrderHistory(userId: number, page: number) {
  const { orders, total } = await findOrders(userId, page, PAGE_SIZE);
  const items = await findOrderedItems(orders.map((order) => order.id));
  return {
    orders: orders.map((order) => ({ ...order, items: items.filter((item) => item.orderId === order.id).map(toItem) })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

// 상품을 보내는 사람별로 묶어서 보여준다.
export async function getOrderDetail(userId: number, id: number) {
  const order = await findOrderInfo(userId, id);
  if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "주문을 찾을 수 없습니다.");
  const groups = bundleBySeller(await findOrderedItems([id])).map(([sellerId, items]) => {
    const rating = items.find((item) => item.sellerRating !== null)?.sellerRating ?? null;
    return {
      sellerId,
      sellerNickname: items[0]!.sellerNickname,
      shippingFee: items[0]!.shippingFee,
      discountAmount: items[0]!.discountAmount,
      carrier: items[0]!.carrier,
      trackingNo: items[0]!.trackingNo,
      // 회원 중고를 구매확정하면 이 주문의 판매자 평점을 한 번 남길 수 있다.
      sellerRating: rating,
      canRateSeller: sellerId !== null && rating === null && items.some((item) => item.status === "CONFIRMED"),
      items: items.map((item) => ({
        ...toItem(item),
        ownerNote: item.ownerNote,
        refundAmount: item.refundAmount,
        refundPoint: item.refundPoint,
        canReturn: item.canReturn === 1,
        canConfirm: item.canConfirm === 1,
        canDispute: item.canDispute === 1,
        disputeId: item.disputeId,
        // 구매확정하면 받을 적립금. 이미 확정한 상품이면 받은 적립금이다.
        earnedPoint: calculateEarnedPoints(item),
        returnStatus: item.returnStatus,
        rejectReason: item.rejectReason,
      })),
    };
  });
  return { ...order, groups };
}
