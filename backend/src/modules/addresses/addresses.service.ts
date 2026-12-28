import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { lockActiveUser } from "../users/account.service.ts";
import {
  type AddressInput,
  clearDefault,
  countAddresses,
  insertAddress,
  updateAddress,
} from "./addresses.repository.ts";

const MAX_ADDRESSES = 5;

// 회원을 잠가서 동시에 등록해도 5개를 넘지 않고 기본 배송지가 하나만 남게 한다.
export async function addAddress(userId: number, input: AddressInput): Promise<number> {
  return withTransaction(async (conn) => {
    await lockActiveUser(conn, userId);
    const count = await countAddresses(conn, userId);
    if (count >= MAX_ADDRESSES) {
      throw new AppError(
        409,
        "ADDRESS_FULL",
        `배송지는 ${MAX_ADDRESSES}개까지 등록할 수 있습니다. 기존 배송지를 삭제한 뒤 다시 등록해 주세요.`,
      );
    }
    // 처음 등록한 배송지는 기본 배송지가 된다.
    const isDefault = input.isDefault || count === 0;
    if (isDefault) await clearDefault(conn, userId);
    return insertAddress(conn, userId, { ...input, isDefault });
  });
}

export async function editAddress(userId: number, id: number, input: AddressInput): Promise<void> {
  await withTransaction(async (conn) => {
    await lockActiveUser(conn, userId);
    if (input.isDefault) await clearDefault(conn, userId);
    // 없는 배송지이면 되돌리므로 원래 기본 배송지가 그대로 남는다.
    if (!(await updateAddress(conn, userId, id, input))) {
      throw new AppError(404, "ADDRESS_NOT_FOUND", "배송지를 찾을 수 없습니다.");
    }
  });
}
