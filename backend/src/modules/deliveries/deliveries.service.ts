import { withTransaction } from "../../db.ts";
import { trackDelivery, type Tracking } from "../../external/courier.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify } from "../notifications/notifications.service.ts";
import {
  findDelivery,
  findItemsToShip,
  findOnTheWay,
  findWaiting,
  lockItemIds,
  markDelivered,
  markPreparing,
  markShipped,
  markShipping,
} from "./deliveries.repository.ts";

const PAGE_SIZE = 20;

// 아래 함수의 sellerId는 보내는 판매 회원이다. null이면 북네스트가 보내는 배송을 다룬다.
export async function getWaitingDeliveries(sellerId: number | null, page: number) {
  const { deliveries, total } = await findWaiting(sellerId, page, PAGE_SIZE);
  const items = await findItemsToShip(deliveries.map((delivery) => delivery.id));
  return {
    deliveries: deliveries.map((delivery) => ({
      ...delivery,
      items: items
        .filter((item) => item.deliveryId === delivery.id)
        .map(({ id, title, type, grade, quantity }) => ({ id, title, type, grade, quantity })),
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

async function getDelivery(sellerId: number | null, id: number) {
  const delivery = await findDelivery(sellerId, id);
  if (!delivery) throw new AppError(404, "DELIVERY_NOT_FOUND", "발송할 주문을 찾을 수 없습니다.");
  return delivery;
}

export async function startPreparing(id: number): Promise<void> {
  await getDelivery(null, id);
  if (!(await markPreparing(id))) {
    throw new AppError(409, "NOT_READY", "상품 준비를 시작할 수 없는 주문입니다. 새로고침한 뒤 확인해 주세요.");
  }
}

// 구매 취소와 동시에 요청되면 먼저 처리된 것만 반영한다 (FR-PO-03).
// itemIds는 보내는 사람이 화면에서 본 상품이다. 그사이 취소된 상품이 있으면 보내지 않고 다시 확인하게 한다.
export async function ship(
  id: number,
  tracking: Tracking,
  itemIds: number[],
  sellerId: number | null = null,
): Promise<void> {
  const { userId, orderId, orderNo } = await getDelivery(sellerId, id);
  await withTransaction(async (conn) => {
    const current = await lockItemIds(conn, id);
    if (!(await markShipped(conn, sellerId, id, tracking))) {
      const reason = sellerId === null ? "이미 발송했거나 취소된" : "이미 발송했거나, 취소됐거나, 발송 기한이 지난";
      throw new AppError(409, "NOT_SHIPPABLE", `${reason} 주문입니다. 새로고침한 뒤 확인해 주세요.`);
    }
    if (current.some((itemId) => !itemIds.includes(itemId)) || itemIds.some((itemId) => !current.includes(itemId))) {
      throw new AppError(409, "ITEMS_CHANGED", "그사이 취소된 상품이 있습니다. 보낼 상품을 다시 확인해 주세요.");
    }
  });
  await notify([userId], {
    type: "DELIVERY",
    title: "상품 발송",
    content: `주문번호 ${orderNo}의 상품을 발송했습니다. ${tracking.carrier} ${tracking.trackingNo}`,
    linkPath: `/my-page/orders/${orderId}`,
  });
}

// 예약 작업: 보낸 배송의 상태를 배송사에서 조회해 반영한다 (FR-ES-05).
export async function updateDeliveries(): Promise<void> {
  for (const { id, ...tracking } of await findOnTheWay()) {
    // 실패 원인은 외부 API 공통 틀이 기록한다. 조회하지 못한 배송은 다음 시각에 다시 조회한다.
    const status = await trackDelivery(tracking).catch(() => null);
    if (status === "SHIPPING") await markShipping(id);
    if (status === "DELIVERED") await markDelivered(id);
  }
}
