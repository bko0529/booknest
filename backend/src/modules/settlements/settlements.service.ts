import type { PoolConnection } from "mysql2/promise";
import { sendPayout } from "../../external/settlement.ts";
import { koreanDate, koreanTomorrow } from "../../format-date.ts";
import { tradeStatus } from "../member-products/member-products.service.ts";
import { notify } from "../notifications/notifications.service.ts";
import {
  countSettlements,
  type DueSettlement,
  findDue,
  findSales,
  findSaleToSettle,
  findSettlements,
  insertSettlement,
  markDone,
  markHold,
  type SettlementStatus,
} from "./settlements.repository.ts";

const FEE_PERCENT = 10;
const PAGE_SIZE = 20;

// 판매 회원에게 보낼 금액 (FR-MK-07). 수수료의 1원 미만은 버리고, 배송비에는 수수료가 없다.
//
//   보낼 금액 = 실제 판매 금액 - 수수료 + 배송비
export function calculateSettlement(saleAmount: number, shippingFee: number): { fee: number; amount: number } {
  const fee = Math.floor((saleAmount * FEE_PERCENT) / 100);
  return { fee, amount: saleAmount - fee + shippingFee };
}

// 거래 완료된 회원 중고의 정산을 만든다. 돈은 다음 날 예약 작업이 보낸다.
// 배송비를 두 번 더하지 않도록, 배송을 잠그고 거래 완료로 바꾼 트랜잭션 안에서 부른다.
export async function createSettlement(conn: PoolConnection, sellerId: number, itemId: number): Promise<void> {
  const { saleAmount, shippingFee } = await findSaleToSettle(conn, itemId);
  await insertSettlement(conn, {
    userId: sellerId,
    itemId,
    shippingFee,
    ...calculateSettlement(saleAmount, shippingFee),
    scheduledDate: koreanTomorrow(),
  });
}

// 매입 대금의 정산을 만든다 (FR-BB-08). 매입 확정으로 바꾼 트랜잭션 안에서 부른다.
export async function createBuybackSettlement(
  conn: PoolConnection,
  userId: number,
  buybackRequestId: number,
  amount: number,
): Promise<void> {
  await insertSettlement(conn, { userId, buybackRequestId, fee: 0, shippingFee: 0, amount, scheduledDate: koreanTomorrow() });
}

// 예약 작업: 정산 예정일이 된 금액을 회원의 계좌로 보낸다 (FR-ES-06). 하나가 실패해도 나머지는 계속한다.
export async function sendDueSettlements(): Promise<void> {
  for (const settlement of await findDue(koreanDate(new Date()))) {
    try {
      await sendSettlement(settlement);
    } catch (error) {
      console.error(`정산 저장 실패: ${settlement.id}`, error);
    }
  }
}

// 돈을 보낸 뒤 저장하지 못해도, 다음에 같은 requestId로 요청하므로 두 번 보내지 않는다.
async function sendSettlement({ id, userId, buybackRequestId, amount, status, account }: DueSettlement): Promise<void> {
  const sent = await sendPayout({ requestId: `settlement-${id}`, ...account, amount }).then(
    () => true,
    () => false, // 실패 원인은 외부 API 공통 틀이 기록한다.
  );
  if (sent) await markDone(id);
  else await markHold(id, koreanTomorrow());
  // 계속 실패해도 보류는 처음 한 번만 알린다.
  if (!sent && status === "HOLD") return;
  const money = `${buybackRequestId === null ? "판매" : "매입"} 대금 ${amount.toLocaleString("ko-KR")}원`;
  await notify([userId], {
    type: "SETTLEMENT",
    title: sent ? "정산 완료" : "정산 보류",
    content: sent
      ? `${money}을 정산 계좌로 보냈습니다.`
      : `${money}을 보내지 못했습니다. 다음 날 다시 보내겠습니다. 정산 계좌를 확인해 주세요.`,
    linkPath:
      buybackRequestId === null
        ? `/my-shop/settlements?status=${sent ? "DONE" : "HOLD"}`
        : `/my-page/buybacks/${buybackRequestId}`,
  });
}

export async function getSettlements(userId: number, status: SettlementStatus, page: number) {
  const [counts, settlements] = await Promise.all([
    countSettlements(userId),
    findSettlements(userId, status, page, PAGE_SIZE),
  ]);
  return { settlements, status, counts, total: counts[status], page, pageSize: PAGE_SIZE };
}

export async function getSales(userId: number, page: number) {
  const { sales, total } = await findSales(userId, page, PAGE_SIZE);
  return {
    sales: sales.map(({ itemStatus, deliveryStatus, ...sale }) => ({
      ...sale,
      status: tradeStatus({ status: "SOLD", itemStatus, deliveryStatus }),
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}
