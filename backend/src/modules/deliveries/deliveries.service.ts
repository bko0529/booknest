import { trackDelivery, type Tracking } from "../../external/courier.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify } from "../notifications/notifications.service.ts";
import {
  findItemsToShip,
  findOnTheWay,
  findOurDelivery,
  findWaiting,
  markDelivered,
  markPreparing,
  markShipped,
  markShipping,
} from "./deliveries.repository.ts";

const PAGE_SIZE = 20;

export async function getWaitingDeliveries(page: number) {
  const { deliveries, total } = await findWaiting(page, PAGE_SIZE);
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

async function getOurDelivery(id: number) {
  const delivery = await findOurDelivery(id);
  if (!delivery) throw new AppError(404, "DELIVERY_NOT_FOUND", "발송할 주문을 찾을 수 없습니다.");
  return delivery;
}

export async function startPreparing(id: number): Promise<void> {
  await getOurDelivery(id);
  if (!(await markPreparing(id))) {
    throw new AppError(409, "NOT_READY", "상품 준비를 시작할 수 없는 주문입니다. 새로고침한 뒤 확인해 주세요.");
  }
}

// 구매 취소와 동시에 요청되면 먼저 처리된 것만 반영한다 (FR-PO-03).
export async function ship(id: number, tracking: Tracking): Promise<void> {
  const { userId, orderId, orderNo } = await getOurDelivery(id);
  if (!(await markShipped(id, tracking))) {
    throw new AppError(409, "NOT_SHIPPABLE", "이미 발송했거나 취소된 주문입니다. 새로고침한 뒤 확인해 주세요.");
  }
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
