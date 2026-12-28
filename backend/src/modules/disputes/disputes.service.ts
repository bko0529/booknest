import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { trackDelivery, type Tracking } from "../../external/courier.ts";
import { formatDate } from "../../format-date.ts";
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
import { calculateFaultRefund } from "../orders/refund.ts";
import { createSettlement } from "../settlements/settlements.service.ts";
import { lockUser } from "../users/users.repository.ts";
import {
  type BeforeRefund,
  canSeeImage,
  closeAsRefunded,
  closeAsSettled,
  type Dispute,
  DISPUTE_REASONS,
  type DisputeReason,
  findDispute,
  findDisputes,
  findReturnExpired,
  findSentBack,
  insertDispute,
  markDisputed,
  markItemSettled,
  markReturnWait,
  restrictSeller,
  saveReply,
  saveReturnTracking,
  undoRefunded,
} from "./disputes.repository.ts";

const PAGE_SIZE = 20;
export const DISPUTE_IMAGES = "disputes";
export const MAX_DISPUTE_IMAGES = 5;
const imageUrl = (name: string) => `/api/dispute-images/${name}`;

const stateChanged = () =>
  new AppError(409, "DISPUTE_CHANGED", "이미 처리했거나 상태가 바뀐 분쟁입니다. 새로고침한 뒤 확인해 주세요.");

// ---------- 신고 (FR-MK-08) ----------

type Ordered = { target: RefundTarget; items: OrderItemState[]; item: OrderItemState };

async function getOrdered(userId: number, itemId: number, conn?: PoolConnection): Promise<Ordered> {
  const target = await findRefundTarget(userId, itemId, conn);
  if (!target) throw new AppError(404, "ORDER_ITEM_NOT_FOUND", "주문한 상품을 찾을 수 없습니다.");
  const items = await findItemStates(target.orderId, conn);
  return { target, items, item: items.find((found) => found.id === itemId)! };
}

// 지금 고를 수 있는 신고 사유. 신고할 수 없는 상품이면 이유를 알려준다.
function getReasons({ target, item }: Ordered): readonly DisputeReason[] {
  if (target.sellerId === null) {
    throw new AppError(409, "NOT_MEMBER_PRODUCT", "북네스트가 판매한 상품은 분쟁 신고 대신 반품을 요청해 주세요.");
  }
  if (item.status === "DISPUTED") {
    throw new AppError(409, "ALREADY_DISPUTED", "이미 처리 중인 분쟁이 있습니다. 주문 상세에서 확인해 주세요.");
  }
  if (item.status === "CANCELED" || item.status === "REFUNDED") {
    throw new AppError(409, "ALREADY_REFUNDED", "이미 취소하거나 환불한 상품입니다.");
  }
  if (item.status === "ORDERED") {
    if (target.returnable) return DISPUTE_REASONS;
    if (target.overdue) return ["NOT_RECEIVED"];
    if (target.deliveryStatus !== "DELIVERED") {
      throw new AppError(
        409,
        "NOT_DELIVERED",
        "배송이 완료된 뒤 신고할 수 있습니다. 발송하고 14일이 지나도 도착하지 않으면 미수령으로 신고할 수 있습니다.",
      );
    }
  }
  throw new AppError(
    409,
    "DISPUTE_PERIOD_OVER",
    "분쟁 신고 기간이 지났습니다. 배송완료 후 7일 안에, 구매확정하기 전에 신고할 수 있습니다.",
  );
}

export async function getDisputePreview(userId: number, itemId: number) {
  const ordered = await getOrdered(userId, itemId);
  return { orderId: ordered.target.orderId, title: ordered.item.title, reasons: getReasons(ordered) };
}

export async function openDispute(
  userId: number,
  itemId: number,
  { reason, detail }: { reason: DisputeReason; detail: string },
  images: Buffer[],
): Promise<{ id: number }> {
  const check = async (conn?: PoolConnection) => {
    const ordered = await getOrdered(userId, itemId, conn);
    if (!getReasons(ordered).includes(reason)) {
      throw new AppError(409, "NOT_DELIVERED", "배송이 완료되지 않은 상품은 미수령으로만 신고할 수 있습니다.");
    }
    return ordered;
  };
  // 신고할 수 없는 상품이면 사진을 저장하지 않는다.
  await check();
  // 받지 못한 상품은 사진을 찍을 수 없다.
  if (reason !== "NOT_RECEIVED" && images.length === 0) {
    throw new AppError(400, "IMAGE_REQUIRED", "받은 상품의 상태를 확인할 수 있는 사진을 올려 주세요.");
  }
  const { id, sellerId, title } = await withImages(images, (imageUrls) =>
    withTransaction(async (conn) => {
      await lockUser(conn, userId);
      const { target, item } = await check(conn);
      if (!(await markDisputed(conn, itemId))) throw stateChanged();
      const id = await insertDispute(conn, itemId, { reason, detail, imageUrls });
      return { id, sellerId: target.sellerId!, title: item.title };
    }),
  );
  await tell(sellerId, id, "분쟁 신고", `'${short(title)}' 상품에 분쟁이 신고되었습니다. 3일 안에 소명을 등록해 주세요.`);
  return { id };
}

// 사진을 저장하고 work를 실행한다. work가 실패하면 사진을 지운다.
async function withImages<T>(images: Buffer[], work: (imageUrls: string[]) => Promise<T>): Promise<T> {
  const names = await saveImages(DISPUTE_IMAGES, images);
  try {
    return await work(names.map(imageUrl));
  } catch (error) {
    await removeImages(DISPUTE_IMAGES, names);
    throw error;
  }
}

// ---------- 조회, 소명 (FR-MK-09), 반송 ----------

async function requireDispute(id: number): Promise<Dispute> {
  const dispute = await findDispute(id);
  if (!dispute) throw notFound();
  return dispute;
}

const notFound = () => new AppError(404, "DISPUTE_NOT_FOUND", "분쟁을 찾을 수 없습니다.");

// 신고한 회원과 판매 회원만 볼 수 있다.
async function requireMine(userId: number, id: number, role?: "BUYER" | "SELLER") {
  const dispute = await requireDispute(id);
  const mine = dispute.buyerId === userId ? "BUYER" : dispute.sellerId === userId ? "SELLER" : null;
  if (!mine || (role && mine !== role)) throw notFound();
  return { dispute, role: mine };
}

// 두 회원과 관리자에게 함께 보여주는 내용
const common = (dispute: Dispute) => ({
  id: dispute.id,
  reason: dispute.reason,
  status: dispute.status,
  openedAt: dispute.openedAt,
  title: dispute.title,
  grade: dispute.grade,
  amount: dispute.amount,
  orderNo: dispute.orderNo,
  detail: dispute.detail,
  imageUrls: dispute.imageUrls ?? [],
  reply: dispute.reply,
  replyImageUrls: dispute.replyImageUrls ?? [],
  replyDeadline: dispute.replyDeadline,
  returnDeadline: dispute.returnDeadline,
  returnCarrier: dispute.returnCarrier,
  returnTrackingNo: dispute.returnTrackingNo,
  closedAt: dispute.closedAt,
});

export async function getMyDispute(userId: number, id: number) {
  const { dispute, role } = await requireMine(userId, id);
  const buyer = role === "BUYER";
  return {
    ...common(dispute),
    role,
    canReply: !buyer && dispute.canReply === 1,
    canSendBack: buyer && dispute.canSendBack === 1,
    // 주문 번호와 환불 금액은 구매 회원의 주문 정보라서 판매 회원에게 보내지 않는다.
    orderId: buyer ? dispute.orderId : null,
    refundAmount: buyer ? dispute.refundAmount : null,
    refundPoint: buyer ? dispute.refundPoint : null,
  };
}

export async function replyDispute(userId: number, id: number, reply: string, images: Buffer[]): Promise<void> {
  const { dispute } = await requireMine(userId, id, "SELLER");
  const closed = () =>
    new AppError(409, "REPLY_CLOSED", "소명을 등록할 수 없습니다. 이미 등록했거나 소명 기한 3일이 지났습니다.");
  if (!dispute.canReply) throw closed();
  await withImages(images, async (imageUrls) => {
    if (!(await saveReply(id, reply, imageUrls))) throw closed();
  });
}

export async function sendBack(userId: number, id: number, tracking: Tracking): Promise<void> {
  const { dispute } = await requireMine(userId, id, "BUYER");
  // 처음 받은 택배는 이미 배송완료이므로, 그 송장을 넣으면 보내지 않고도 환불된다.
  if (tracking.trackingNo === dispute.trackingNo && tracking.carrier === dispute.carrier) {
    throw new AppError(400, "SAME_TRACKING", "처음 받은 택배의 송장번호입니다. 돌려보낸 택배의 송장번호를 입력해 주세요.");
  }
  if (!(await saveReturnTracking(id, tracking))) {
    throw new AppError(409, "RETURN_CLOSED", "송장번호를 입력할 수 없습니다. 이미 입력했거나 반송 기한 7일이 지났습니다.");
  }
  await tell(
    dispute.sellerId,
    id,
    "분쟁 상품 반송",
    `'${short(dispute.title)}' 상품을 돌려보냈습니다. ${tracking.carrier} ${tracking.trackingNo}`,
  );
}

export async function checkImage(name: string, user: { id: number; role: string }): Promise<void> {
  if (await canSeeImage(imageUrl(name), user.role === "ADMIN" ? null : user.id)) return;
  throw new AppError(404, "IMAGE_NOT_FOUND", "사진을 찾을 수 없습니다.");
}

// ---------- 관리자 판정 (FR-MK-10) ----------

export async function getDisputes(page: number) {
  const { disputes, total } = await findDisputes(page, PAGE_SIZE);
  return { disputes: disputes.map((one) => ({ ...one, replied: one.replied === 1 })), total, page, pageSize: PAGE_SIZE };
}

// 아직 환불하지 않은 분쟁에는 예상 환불 금액을 함께 알려준다.
export async function getDisputeDetail(id: number) {
  const dispute = await requireDispute(id);
  const { buyerNickname, sellerNickname, restrictedUntil, refundAmount, refundPoint } = dispute;
  const estimate = dispute.closedAt ? null : quoteRefund(await getOrdered(dispute.buyerId, dispute.itemId));
  return {
    ...common(dispute),
    buyerNickname,
    sellerNickname,
    restrictedUntil,
    refundAmount,
    refundPoint,
    estimate: estimate && { refundAmount: estimate.refundAmount, refundPoint: estimate.refundPoint },
  };
}

export async function judgeRefund(id: number): Promise<void> {
  const dispute = await requireDispute(id);
  // 받지 못한 상품은 돌려보낼 수 없으므로 바로 환불한다.
  if (dispute.reason === "NOT_RECEIVED") return refund(dispute, "JUDGE_WAIT");
  if (!(await markReturnWait(id))) throw stateChanged();
  const { returnDeadline } = await requireDispute(id);
  const name = short(dispute.title);
  await tell(
    dispute.buyerId,
    id,
    "분쟁 환불 결정",
    `'${name}' 상품의 환불이 결정되었습니다. ${formatDate(returnDeadline!)}까지 상품을 착불로 보내고 송장번호를 입력해 주세요. 기한이 지나면 판매 회원에게 정산합니다.`,
  );
  await tell(
    dispute.sellerId,
    id,
    "분쟁 환불 결정",
    `'${name}' 상품의 환불이 결정되었습니다. 구매 회원이 상품을 착불로 돌려보내며, 도착하면 환불합니다.`,
  );
}

export const judgeSettle = async (id: number) => settle(await requireDispute(id), "JUDGE");

// 환불이 결정되어 판매 회원의 잘못이 확인된 분쟁에서만 제한할 수 있다 (FR-MK-06).
export async function restrictDisputeSeller(id: number): Promise<void> {
  const { status, sellerId } = await requireDispute(id);
  if (status !== "RETURN_WAIT" && status !== "CLOSED_REFUND") {
    throw new AppError(409, "NOT_SELLER_FAULT", "환불이 결정된 분쟁의 판매 회원만 제한할 수 있습니다.");
  }
  if (!(await restrictSeller(sellerId))) {
    throw new AppError(409, "ALREADY_RESTRICTED", "이미 판매 제한 중인 회원입니다.");
  }
  await tell(
    sellerId,
    id,
    "판매 제한",
    "분쟁 처리 결과에 따라 30일 동안 새로 판매 등록할 수 없습니다. 이미 판매 중인 상품은 그대로 판매합니다.",
  );
}

// ---------- 정산 또는 환불로 끝내기 ----------

async function settle({ id, itemId, buyerId, sellerId, title }: Dispute, by: "JUDGE" | "RETURN_EXPIRED"): Promise<void> {
  await withTransaction(async (conn) => {
    await lockUser(conn, buyerId);
    // 배송비를 두 번 정산하지 않도록 배송을 잠근다.
    await findRefundTarget(buyerId, itemId, conn);
    if (!((await closeAsSettled(conn, id, by)) && (await markItemSettled(conn, itemId)))) throw stateChanged();
    await createSettlement(conn, sellerId, itemId);
  });
  const why = by === "JUDGE" ? "분쟁을 확인한 결과" : "반송 기한이 지나";
  const content = `'${short(title)}' 상품은 ${why} 거래 완료로 처리했습니다.`;
  await tell(buyerId, id, "분쟁 처리 결과", content);
  await tell(sellerId, id, "분쟁 처리 결과", `${content} 판매 대금은 다음 날 정산 계좌로 보냅니다.`);
}

function quoteRefund({ target, items, item }: Ordered) {
  const others = items.filter((other) => other.id !== item.id && other.deliveryId === target.deliveryId);
  const refunded = items.reduce((sum, other) => sum + (other.refundAmount ?? 0), 0);
  return calculateFaultRefund(item, {
    allReturned: others.every((other) => other.status === "CANCELED" || other.status === "REFUNDED"),
    shippingFee: target.shippingFee,
    refundable: target.payAmount - refunded,
  });
}

// from 상태의 분쟁을 환불로 끝낸다. 환불하지 못하면 from 상태로 되돌린다.
async function refund({ id, itemId, buyerId, sellerId, title }: Dispute, from: BeforeRefund): Promise<void> {
  const work = await withTransaction(async (conn) => {
    await lockUser(conn, buyerId);
    const ordered = await getOrdered(buyerId, itemId, conn);
    const { target, item } = ordered;
    const refund = quoteRefund(ordered);
    const before: DeliveryState = { status: target.deliveryStatus, shippingFee: target.shippingFee };
    const after: DeliveryState = { ...before, shippingFee: refund.shippingFee };
    const saved =
      (await closeAsRefunded(conn, id, from)) &&
      (await markItemRefunded(conn, itemId, "DISPUTED", refund)) &&
      (await changeDelivery(conn, target.deliveryId, before, after));
    if (!saved) throw stateChanged();
    return { target, item, refund, before, after };
  });
  // 처리는 마쳤지만 환불이 늦어지는 경우에도 두 회원에게 결과를 알린다.
  const delayed = await payBack(buyerId, {
    ...work,
    requestId: `dispute-${id}`,
    restock: false, // 상품은 판매 회원에게 있다. 다시 팔려면 새로 등록한다.
    undo: async (conn) => (await undoRefunded(conn, id, from)) && (await undoItemRefund(conn, itemId, "DISPUTED")),
  }).then(
    () => null,
    (error) => {
      if (error instanceof AppError && error.code === "REFUND_DELAYED") return error;
      throw error;
    },
  );
  const name = short(title);
  await tell(
    buyerId,
    id,
    "분쟁 처리 결과",
    `'${name}' 상품의 분쟁을 환불로 처리했습니다. ${delayed ? "환불은 확인한 뒤 진행해 드리겠습니다." : "결제한 금액을 환불했습니다."}`,
  );
  await tell(sellerId, id, "분쟁 처리 결과", `'${name}' 상품의 분쟁을 환불로 처리했습니다. 이 거래는 취소되어 정산하지 않습니다.`);
  if (delayed) throw delayed;
}

// 예약 작업: 돌려보낸 상품이 판매 회원에게 도착했으면 환불한다. 하나가 실패해도 나머지는 계속한다.
export async function refundReturnedDisputes(): Promise<void> {
  for (const { id, ...tracking } of await findSentBack()) {
    // 조회하지 못한 배송은 다음 시각에 다시 조회한다.
    const status = await trackDelivery(tracking).catch(() => null);
    if (status === "DELIVERED") await run(id, async () => refund(await requireDispute(id), "RETURN_WAIT"));
  }
}

// 예약 작업: 7일 안에 돌려보내지 않은 분쟁을 정산으로 끝낸다.
export async function settleExpiredReturns(): Promise<void> {
  for (const id of await findReturnExpired()) {
    await run(id, async () => settle(await requireDispute(id), "RETURN_EXPIRED"));
  }
}

async function run(id: number, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(`분쟁 자동 처리 실패: ${id}`, error);
  }
}

// 알림은 300자까지 저장하므로 긴 책 제목은 줄인다.
const short = (title: string) => (title.length > 50 ? `${title.slice(0, 50)}…` : title);

const tell = (userId: number, id: number, title: string, content: string) =>
  notify([userId], { type: "TRADE", title, content, linkPath: `/disputes/${id}` });
