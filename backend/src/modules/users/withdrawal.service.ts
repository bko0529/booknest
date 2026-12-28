import { randomBytes } from "node:crypto";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { removeImages } from "../../uploads.ts";
import { deleteHiddenProducts, PRODUCT_IMAGES } from "../member-products/member-products.service.ts";
import { expirePoints } from "../points/points.service.ts";
import { lockActiveUser, loginRequired } from "./account.service.ts";
import { countUnfinished, deletePrivateData, eraseUser, type Unfinished } from "./withdrawal.repository.ts";

const labels: Record<keyof Unfinished, string> = {
  ORDER: "처리 중인 주문",
  SALE: "처리 중인 판매",
  RETURN: "처리 중인 반품",
  DISPUTE: "처리 중인 분쟁",
  BUYBACK: "진행 중인 매입 신청",
  PRODUCT: "판매 중인 상품",
  SETTLEMENT: "정산 대기 금액",
};

export type Blocker = { code: keyof Unfinished; label: string; count: number };

const toBlockers = (unfinished: Unfinished): Blocker[] =>
  (Object.keys(labels) as Blocker["code"][])
    .map((code) => ({ code, label: labels[code], count: unfinished[code] }))
    .filter(({ count }) => count > 0);

// 탈퇴를 막는 일. 비어 있으면 탈퇴할 수 있다.
export async function getWithdrawalBlockers(userId: number): Promise<Blocker[]> {
  return toBlockers(await countUnfinished(userId));
}

// 적립금을 없애고 개인정보를 지운다. 주문, 결제, 정산 기록은 남긴다 (FR-UM-07).
export async function withdraw(userId: number): Promise<void> {
  const images = await withTransaction(async (conn) => {
    // 회원을 잠근 뒤에 다시 확인해서, 그사이 시작한 주문이나 거래를 놓치지 않는다.
    await lockActiveUser(conn, userId);
    const blockers = toBlockers(await countUnfinished(userId, conn));
    if (blockers.length > 0) {
      const list = blockers.map(({ label, count }) => `${label} ${count}건`).join(", ");
      throw new AppError(409, "WITHDRAWAL_BLOCKED", `${list}이 남아 있어 탈퇴할 수 없습니다.`);
    }
    await expirePoints(conn, userId);
    // 관리자가 숨긴 상품이 나중에 다시 보이지 않게 함께 삭제한다.
    const names = await deleteHiddenProducts(conn, userId);
    await deletePrivateData(conn, userId);
    if (!(await eraseUser(conn, userId, `withdrawn_${randomBytes(10).toString("hex")}`))) throw loginRequired();
    return names;
  });
  await removeImages(PRODUCT_IMAGES, images);
}
