import type { PoolConnection } from "mysql2/promise";
import { AppError } from "../../middlewares/error.ts";
import {
  addPoints,
  findPointBalance,
  findPointHistories,
  insertPointHistory,
  subtractPoints,
} from "./points.repository.ts";

const MIN_POINT = 1000;
const POINT_UNIT = 100;
const EARN_PERCENT = 3;
const PAGE_SIZE = 20;

const notEnough = () => new AppError(409, "POINT_NOT_ENOUGH", "보유한 적립금보다 많이 사용할 수 없습니다.");

// 적립금을 쓸 수 있는 금액인지 확인한다 (FR-OR-07). 0원은 쓰지 않는 것이다.
// itemsAmount는 배송비를 뺀 상품 금액이다. 적립금으로 배송비를 낼 수는 없다.
export function checkPointUse(amount: number, { balance, itemsAmount }: { balance: number; itemsAmount: number }): void {
  if (amount === 0) return;
  if (amount < MIN_POINT || amount % POINT_UNIT !== 0) {
    throw new AppError(400, "INVALID_POINT", "적립금은 1,000원 이상부터 100원 단위로 사용할 수 있습니다.");
  }
  if (amount > balance) throw notEnough();
  if (amount > itemsAmount) {
    throw new AppError(409, "POINT_OVER_AMOUNT", "상품 금액보다 많은 적립금은 사용할 수 없습니다.");
  }
}

// 결제를 요청할 때 먼저 뺀다. 동시에 요청해도 잔액보다 많이 쓰지 못한다.
export async function usePoints(conn: PoolConnection, userId: number, orderId: number, amount: number): Promise<void> {
  if (amount === 0) return;
  if (!(await subtractPoints(conn, userId, amount))) throw notEnough();
  await insertPointHistory(conn, { userId, amount: -amount, reason: "USE", orderId });
}

// 결제가 실패하거나 취소되거나 10분이 지나면 되돌린다.
// 두 번 되돌리지 않도록 주문 상태를 바꾼 트랜잭션 안에서 부른다.
export async function restorePoints(
  conn: PoolConnection,
  userId: number,
  orderId: number,
  amount: number,
): Promise<void> {
  if (amount === 0) return;
  await addPoints(conn, userId, amount);
  await insertPointHistory(conn, { userId, amount, reason: "RESTORE", orderId });
}

// 구매확정하면 받을 적립금 (FR-PO-06). 상품 금액에서 적립금 사용분을 뺀 금액의 3%이고 1원 미만은 버린다.
// 배송비와 회원 중고 상품에는 적립하지 않는다.
export function calculateEarnedPoints(item: {
  sellerId: number | null;
  price: number;
  quantity: number;
  pointUsed: number;
}): number {
  if (item.sellerId !== null) return 0;
  return Math.floor(((item.price * item.quantity - item.pointUsed) * EARN_PERCENT) / 100);
}

// 두 번 지급하지 않도록 구매확정으로 바꾼 트랜잭션 안에서 부른다.
export async function earnPoints(conn: PoolConnection, userId: number, orderId: number, amount: number): Promise<void> {
  if (amount === 0) return;
  await addPoints(conn, userId, amount);
  await insertPointHistory(conn, { userId, amount, reason: "PURCHASE", orderId });
}

// 책을 판 대금을 적립금으로 준다 (FR-BB-08). 두 번 지급하지 않도록 정산 완료로 바꾼 트랜잭션 안에서 부른다.
export async function payBuybackPoints(
  conn: PoolConnection,
  userId: number,
  buybackRequestId: number,
  amount: number,
): Promise<void> {
  if (amount === 0) return;
  await addPoints(conn, userId, amount);
  await insertPointHistory(conn, { userId, amount, reason: "BUYBACK", buybackRequestId });
}

// 탈퇴하면 남은 적립금을 없앤다 (FR-UM-07). 회원을 잠근 트랜잭션 안에서 부른다.
export async function expirePoints(conn: PoolConnection, userId: number): Promise<void> {
  const balance = await findPointBalance(userId, conn);
  if (balance === 0) return;
  if (!(await subtractPoints(conn, userId, balance))) throw notEnough();
  await insertPointHistory(conn, { userId, amount: -balance, reason: "EXPIRE" });
}

export async function getPointHistories(userId: number, page: number) {
  const [balance, found] = await Promise.all([findPointBalance(userId), findPointHistories(userId, page, PAGE_SIZE)]);
  return { balance, ...found, page, pageSize: PAGE_SIZE };
}

// 사용한 적립금을 상품 금액의 비율로 나눈다. 1원 미만은 버리고, 남은 금액은 금액이 가장 큰 상품에 더한다.
// 상품 하나만 취소해도 돌려줄 적립금을 알 수 있다.
export function allocatePoints(point: number, amounts: number[]): number[] {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  // 곱한 값이 매우 커질 수 있어 BigInt로 계산한다.
  const shares = amounts.map((amount) => Number((BigInt(point) * BigInt(amount)) / BigInt(total)));
  const rest = point - shares.reduce((sum, share) => sum + share, 0);
  shares[amounts.indexOf(Math.max(...amounts))]! += rest;
  return shares;
}
