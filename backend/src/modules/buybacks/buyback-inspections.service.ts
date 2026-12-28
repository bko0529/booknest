import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { formatDate } from "../../format-date.ts";
import { AppError } from "../../middlewares/error.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { notify } from "../notifications/notifications.service.ts";
import { payBuybackPoints } from "../points/points.service.ts";
import { createBuybackSettlement } from "../settlements/settlements.service.ts";
import {
  findItems,
  findReplyExpired,
  type InspectedItem,
  type Judgement,
  markDecided,
  markReplyWait,
  type RequestOwner,
  saveDecision,
  saveJudgement,
} from "./buyback-inspections.repository.ts";
import { calculatePayout, calculateReturnFee, payoutAmount } from "./buyback-payout.ts";
import {
  type BuybackStatus,
  changeRequestStatus,
  findAllRequests,
  findAnyRequest,
  findRequest,
  findRequestItems,
} from "./buyback-requests.repository.ts";

const PAGE_SIZE = 20;

const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const notFound = () => new AppError(404, "BUYBACK_NOT_FOUND", "매입 신청을 찾을 수 없습니다.");
const stateChanged = () =>
  new AppError(409, "BUYBACK_CHANGED", "이미 처리했거나 상태가 바뀐 신청입니다. 새로고침한 뒤 확인해 주세요.");
const itemsChanged = () => new AppError(400, "ITEMS_MISMATCH", "빠진 책이 있습니다. 새로고침한 뒤 다시 시도해 주세요.");

// ---------- 검수 (FR-BB-06) ----------

export async function listAllRequests(page: number) {
  return { ...(await findAllRequests(page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

async function requireRequest(id: number) {
  const request = await findAnyRequest(id);
  if (!request) throw notFound();
  return request;
}

export async function getAnyRequest(id: number) {
  const [{ userId: _userId, ...request }, items] = await Promise.all([requireRequest(id), findRequestItems(id)]);
  return { ...request, payoutAmount: payoutAmount(request), items };
}

export async function startInspection(id: number): Promise<void> {
  await requireRequest(id);
  if (!(await changeRequestStatus(id, "PICKED_UP", "INSPECTING"))) throw stateChanged();
}

export type JudgedGrade = Judgement["judgedGrade"];

// 신청 등급 이상이면 신청할 때의 매입가로 산다. 더 낮으면 신청할 때 그 등급의 매입가를 회원에게 물어보고,
// 매입 불가이거나 그 등급을 사들이지 않으면 반송한다.
export function judge(item: Omit<InspectedItem, "finalPrice" | "decision">, judgedGrade: JudgedGrade): Judgement {
  const { id } = item;
  if (judgedGrade === "REJECT") return { id, judgedGrade, finalPrice: null, decision: "RETURNED" };
  if (GRADES.indexOf(judgedGrade) <= GRADES.indexOf(item.requestedGrade)) {
    return { id, judgedGrade, finalPrice: item.expectedPrice, decision: "ACCEPTED" };
  }
  const finalPrice = item.gradePrices[judgedGrade];
  return { id, judgedGrade, finalPrice, decision: finalPrice === null ? "RETURNED" : "PENDING" };
}

export async function inspect(id: number, judged: { id: number; grade: JudgedGrade }[]): Promise<void> {
  const request = await requireRequest(id);
  const items = await findItems(id);
  const grades = new Map(judged.map((item) => [item.id, item.grade]));
  if (judged.length !== items.length || items.some((item) => !grades.has(item.id))) throw itemsChanged();
  const judgements = items.map((item) => judge(item, grades.get(item.id)!));
  const asks = judgements.some((item) => item.decision !== "ACCEPTED");

  const payout = await withTransaction(async (conn) => {
    for (const judgement of judgements) await saveJudgement(conn, judgement);
    if (!asks) return finish(conn, request, "INSPECTING");
    if (!(await markReplyWait(conn, id))) throw stateChanged();
    return null;
  });
  if (payout) return tell(request, "매입 확정", payout);

  const { replyDeadline } = await requireRequest(id);
  const sum = (prices: (number | null)[]) => prices.reduce<number>((total, price) => total + (price ?? 0), 0);
  const before = won(sum(items.map((item) => item.expectedPrice)));
  const after = won(sum(judgements.map((item) => item.finalPrice)));
  await tell(
    request,
    "매입가 변경",
    `검수 결과 매입가 합계가 ${before}에서 ${after}으로 바뀌었습니다. ${formatDate(replyDeadline!)}까지 확인해 주세요. 답이 없으면 매입가가 바뀐 책을 반송합니다.`,
  );
}

const tell = ({ id, userId, requestNo }: RequestOwner, title: string, content: string) =>
  notify([userId], { type: "BUYBACK", title, content: `신청번호 ${requestNo}: ${content}`, linkPath: `/my-page/buybacks/${id}` });

// ---------- 변경 매입가 확인 (FR-BB-07) ----------

// 매입가가 낮아진 책마다 동의하거나 반송을 고른다. 매입 불가인 책은 고를 수 없다.
export async function reply(userId: number, id: number, answers: { id: number; accept: boolean }[]): Promise<void> {
  const request = await findRequest(userId, id);
  if (!request) throw notFound();
  if (request.status !== "REPLY_WAIT") throw stateChanged();
  if (!request.canReply) {
    throw new AppError(409, "REPLY_EXPIRED", "응답 기한이 지났습니다. 매입가가 바뀐 책은 반송합니다.");
  }
  await withTransaction(async (conn) => {
    const pending = (await findItems(id, conn)).filter((item) => item.decision === "PENDING");
    const accepts = new Map(answers.map((answer) => [answer.id, answer.accept]));
    if (answers.length !== pending.length || pending.some((item) => !accepts.has(item.id))) throw itemsChanged();
    for (const item of pending) await saveDecision(conn, item.id, accepts.get(item.id) ? "ACCEPTED" : "RETURNED");
    await finish(conn, { ...request, userId }, "REPLY_WAIT");
  });
}

// 예약 작업: 3일 안에 답하지 않으면 반송을 고른 것으로 처리한다. 하나가 실패해도 나머지는 계속한다.
export async function expireBuybackReplies(): Promise<void> {
  for (const request of await findReplyExpired()) {
    try {
      const result = await withTransaction(async (conn) => {
        for (const item of await findItems(request.id, conn)) await saveDecision(conn, item.id, "RETURNED");
        return finish(conn, request, "REPLY_WAIT");
      });
      await tell(request, "매입가 응답 기한 만료", `3일 안에 답이 없어 매입가가 바뀐 책을 반송합니다. ${result}`);
    } catch (error) {
      console.error(`매입가 응답 만료 실패: ${request.id}`, error);
    }
  }
}

// ---------- 매입 정산 (FR-BB-08) ----------

// 모든 책을 살지 돌려보낼지 정해졌을 때 부른다. 회원에게 알릴 결과를 돌려준다.
// 두 번 정산하지 않도록 from 상태일 때만 처리한다.
async function finish(conn: PoolConnection, request: RequestOwner, from: BuybackStatus): Promise<string> {
  const { id, userId, payoutMethod } = request;
  const items = await findItems(id, conn);
  const accepted = items.filter((item) => item.decision === "ACCEPTED");
  const finalAmount = accepted.reduce((sum, item) => sum + item.finalPrice!, 0);
  const returnFee = calculateReturnFee(finalAmount, accepted.length < items.length);
  const amount = calculatePayout(payoutMethod, finalAmount, returnFee);

  // 계좌로 보낼 돈이 있으면 다음 날 보낸 뒤에 정산 완료가 된다.
  const later = payoutMethod === "CASH" && amount > 0;
  const status = accepted.length === 0 ? "RETURNED" : later ? "CONFIRMED" : "COMPLETED";
  if (!(await markDecided(conn, id, from, { status, finalAmount, returnFee }))) throw stateChanged();
  if (accepted.length === 0) return "신청한 책을 모두 반송합니다.";
  if (later) {
    await createBuybackSettlement(conn, userId, id, amount);
    return `매입 대금 ${won(amount)}을 다음 날 정산 계좌로 보냅니다.`;
  }
  if (payoutMethod === "POINT") await payBuybackPoints(conn, userId, id, amount);
  return amount > 0 ? `매입 대금으로 적립금 ${won(amount)}을 드렸습니다.` : "반송 배송비를 빼면 드릴 매입 대금이 없습니다.";
}
