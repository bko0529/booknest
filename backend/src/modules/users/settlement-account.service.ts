import { AppError } from "../../middlewares/error.ts";
import { getProfile, loginRequired } from "./account.service.ts";
import {
  findSettlementAccount,
  type SettlementAccount,
  updateSettlementAccount,
} from "./settlement-account.repository.ts";

// 아직 등록하지 않았으면 null이다.
export const getSettlementAccount = (userId: number): Promise<SettlementAccount | null> =>
  findSettlementAccount(userId);

// 회원마다 계좌는 하나이다. 이미 있으면 새 계좌로 바꾼다.
export async function saveSettlementAccount(userId: number, account: SettlementAccount): Promise<SettlementAccount> {
  const { name } = await getProfile(userId);
  if (account.accountHolder !== name) {
    throw new AppError(
      400,
      "ACCOUNT_HOLDER_MISMATCH",
      "예금주가 회원 이름과 다릅니다. 본인 이름으로 된 계좌를 입력해 주세요.",
    );
  }
  if (!(await updateSettlementAccount(userId, account))) throw loginRequired();
  return account;
}
