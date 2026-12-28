import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { requestPickup } from "../../external/courier.ts";
import { AppError } from "../../middlewares/error.ts";
import { removeImages, saveImages } from "../../uploads.ts";
import { notify } from "../notifications/notifications.service.ts";
import {
  changeDelivery,
  type DeliveryState,
  findItemStates,
  findRefundTarget,
  markItemRefunded,
  type OrderItemState,
  type RefundTarget,
  undoItemRefund,
} from "../orders/order-refund.repository.ts";
import { payBack } from "../orders/order-refund.service.ts";
import { calculateReturnRefund, type ReturnReason } from "../orders/refund.ts";
import { lockUser } from "../users/users.repository.ts";
import {
  changeReturnStatus,
  findCanceledItems,
  findReturn,
  findReturns,
  insertReturn,
  markRejected,
  markReturnRequested,
  type ReturnRequest,
  undoReturnRequested,
} from "./returns.repository.ts";

const PAGE_SIZE = 20;
export const RETURN_IMAGES = "returns";

type OrderedItem = { target: RefundTarget; items: OrderItemState[]; item: OrderItemState };

async function getOrderedItem(userId: number, itemId: number, conn?: PoolConnection): Promise<OrderedItem> {
  const target = await findRefundTarget(userId, itemId, conn);
  if (!target) throw new AppError(404, "ORDER_ITEM_NOT_FOUND", "주문한 상품을 찾을 수 없습니다.");
  const items = await findItemStates(target.orderId, conn);
  return { target, items, item: items.find((found) => found.id === itemId)! };
}

// 반품을 요청할 수 없으면 이유를 알려준다 (FR-PO-04).
function checkReturnable({ target, item }: OrderedItem): void {
  if (target.sellerId !== null) {
    throw new AppError(409, "MEMBER_PRODUCT", "회원 중고 상품은 반품 대신 분쟁 신고로 처리합니다.");
  }
  if (item.status === "RETURN_REQUESTED") {
    throw new AppError(409, "ALREADY_REQUESTED", "이미 처리 중인 반품 요청이 있습니다. 주문 상세에서 확인해 주세요.");
  }
  if (item.status === "CANCELED" || item.status === "REFUNDED") {
    throw new AppError(409, "ALREADY_REFUNDED", "이미 취소하거나 환불한 상품입니다.");
  }
  if (target.deliveryStatus !== "DELIVERED") {
    throw new AppError(409, "NOT_DELIVERED", "배송이 완료된 뒤 반품을 요청할 수 있습니다.");
  }
  if (item.status !== "ORDERED" || !target.returnable) {
    throw new AppError(409, "RETURN_PERIOD_OVER", "반품 요청 기간이 지났습니다. 배송완료 후 7일 안에, 구매확정하기 전에 요청할 수 있습니다.");
  }
}

function quoteReturn({ target, items, item }: OrderedItem, reason: ReturnReason) {
  const others = items.filter((other) => other.id !== item.id && other.deliveryId === target.deliveryId);
  // 발송 전에 취소한 상품은 받은 적이 없으므로 따지지 않는다.
  const allReturned = others.every(
    (other) =>
      other.status === "CANCELED" ||
      (other.status === "REFUNDED" && other.returnReason !== null && other.returnReason !== "CHANGE_OF_MIND"),
  );
  const refunded = items.reduce((sum, other) => sum + (other.refundAmount ?? 0), 0);
  return calculateReturnRefund(item, {
    reason,
    allReturned,
    shippingFee: target.shippingFee,
    refundable: target.payAmount - refunded,
  });
}

function getEstimate(ordered: OrderedItem, reason: ReturnReason) {
  const { shippingFee: _shippingFee, ...refund } = quoteReturn(ordered, reason);
  return refund;
}

// 단순 변심일 때와 판매한 쪽의 잘못일 때 돌려받을 금액을 함께 알려준다.
export async function getReturnPreview(userId: number, itemId: number) {
  const ordered = await getOrderedItem(userId, itemId);
  checkReturnable(ordered);
  const { target, item } = ordered;
  return {
    orderId: target.orderId,
    title: item.title,
    type: item.type,
    quantity: item.quantity,
    changeOfMind: getEstimate(ordered, "CHANGE_OF_MIND"),
    sellerFault: getEstimate(ordered, "DEFECT"),
  };
}

export type ReturnInput = { reason: ReturnReason; detail: string };

export async function requestReturn(
  userId: number,
  itemId: number,
  { reason, detail }: ReturnInput,
  images: Buffer[],
): Promise<{ id: number }> {
  if (reason !== "CHANGE_OF_MIND" && images.length === 0) {
    throw new AppError(400, "IMAGE_REQUIRED", "상품의 상태를 확인할 수 있는 사진을 올려 주세요.");
  }
  // 요청할 수 없는 상품이면 사진을 저장하지 않는다.
  checkReturnable(await getOrderedItem(userId, itemId));
  const names = await saveImages(RETURN_IMAGES, images);
  try {
    return await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      checkReturnable(await getOrderedItem(userId, itemId, conn));
      if (!(await markReturnRequested(conn, itemId))) throw stateChanged();
      const imageUrls = names.map((name) => `/api/admin/return-images/${name}`);
      return { id: await insertReturn(conn, itemId, { reason, detail, imageUrls }) };
    });
  } catch (error) {
    await removeImages(RETURN_IMAGES, names);
    throw error;
  }
}

const stateChanged = () =>
  new AppError(409, "RETURN_CHANGED", "이미 처리했거나 상태가 바뀐 요청입니다. 새로고침한 뒤 확인해 주세요.");

export async function getCanceledItems(page: number) {
  return { ...(await findCanceledItems(page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function getReturns(page: number) {
  return { ...(await findReturns(page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

async function requireReturn(id: number): Promise<ReturnRequest> {
  const request = await findReturn(id);
  if (!request) throw new AppError(404, "RETURN_NOT_FOUND", "반품 요청을 찾을 수 없습니다.");
  return request;
}

// 아직 환불하지 않은 요청에는 예상 환불 금액을 함께 알려준다.
export async function getReturnDetail(id: number) {
  const { userId, ...request } = await requireReturn(id);
  const open = request.status === "REQUESTED" || request.status === "APPROVED";
  const estimate = open ? getEstimate(await getOrderedItem(userId, request.itemId), request.reason) : null;
  return { ...request, imageUrls: request.imageUrls ?? [], estimate };
}

// 승인하고 배송사에 상품 회수를 접수한다 (FR-MF-08). 접수하지 못하면 승인하기 전으로 되돌린다.
export async function approveReturn(id: number): Promise<void> {
  const request = await requireReturn(id);
  if (!(await changeReturnStatus(id, "REQUESTED", "APPROVED"))) throw stateChanged();
  const { recipient: name, phone, zipcode, address } = request;
  try {
    await requestPickup({ requestId: `return-${id}`, name, phone, zipcode, address });
  } catch (error) {
    await changeReturnStatus(id, "APPROVED", "REQUESTED");
    throw error;
  }
  await notifyResult(request, "반품 승인", "반품을 승인했습니다. 택배 기사가 상품을 가지러 갑니다.");
}

export async function rejectReturn(id: number, rejectReason: string): Promise<void> {
  const request = await requireReturn(id);
  await withTransaction(async (conn) => {
    const rejected =
      (await markRejected(conn, id, rejectReason)) && (await undoReturnRequested(conn, request.itemId));
    if (!rejected) throw stateChanged();
  });
  await notifyResult(request, "반품 거절", "반품 요청을 거절했습니다. 거절 사유를 주문 상세에서 확인해 주세요.");
}

// 돌아온 상품의 검수를 마치고 환불한다 (FR-MF-08). resellable이 false면 불량품이라 다시 팔지 않는다.
export async function completeReturn(id: number, resellable: boolean): Promise<void> {
  const request = await requireReturn(id);
  const { userId, itemId } = request;
  const work = await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const ordered = await getOrderedItem(userId, itemId, conn);
    const { target, item } = ordered;
    const refund = quoteReturn(ordered, request.reason);
    const before: DeliveryState = { status: target.deliveryStatus, shippingFee: target.shippingFee };
    const after: DeliveryState = { ...before, shippingFee: refund.shippingFee };
    const saved =
      (await changeReturnStatus(id, "APPROVED", "COMPLETED", conn)) &&
      (await markItemRefunded(conn, itemId, "RETURN_REQUESTED", refund)) &&
      (await changeDelivery(conn, target.deliveryId, before, after));
    if (!saved) throw stateChanged();
    return { target, item, refund, before, after };
  });
  await payBack(userId, {
    ...work,
    requestId: `return-${id}`,
    restock: resellable,
    undo: async (conn) =>
      (await changeReturnStatus(id, "COMPLETED", "APPROVED", conn)) && (await undoItemRefund(conn, itemId, "RETURN_REQUESTED")),
  });
  await notifyResult(request, "환불 완료", "반품한 상품을 확인하고 환불했습니다.");
}

const notifyResult = ({ userId, orderId, orderNo }: ReturnRequest, title: string, content: string) =>
  notify([userId], {
    type: "ORDER",
    title,
    content: `주문번호 ${orderNo}: ${content}`,
    linkPath: `/my-page/orders/${orderId}`,
  });
