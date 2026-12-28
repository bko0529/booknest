import { withTransaction } from "../../db.ts";
import { cancelPickup, requestPickup, trackPickup } from "../../external/courier.ts";
import { AppError } from "../../middlewares/error.ts";
import { newNumber } from "../../new-number.ts";
import { findAddresses } from "../addresses/addresses.repository.ts";
import { lockActiveUser } from "../users/account.service.ts";
import { findSettlementAccount } from "../users/settlement-account.repository.ts";
import { type Grade, toPrices } from "./buyback-prices.repository.ts";
import { MAX_ON_SALE } from "./buyback-prices.service.ts";
import { payoutAmount } from "./buyback-payout.ts";
import {
  changeRequestStatus,
  findBuybackPrices,
  findPickupWaiting,
  findRequest,
  findRequestItems,
  findRequests,
  insertRequest,
  type PayoutMethod,
  type RequestDetail,
} from "./buyback-requests.repository.ts";

const PAGE_SIZE = 20;
const MIN_AMOUNT = 10_000;

export type RequestInput = {
  // price는 회원이 화면에서 본 매입가이다. 저장하지 않고, 그사이 바뀌었는지 확인할 때만 쓴다.
  items: { isbn: string; grade: Grade; price: number }[];
  addressId: number;
  payoutMethod: PayoutMethod;
};

// 지금 매입가로 다시 계산한다 (FR-BB-02).
async function priceItems(items: RequestInput["items"]) {
  const prices = await findBuybackPrices([...new Set(items.map((item) => item.isbn))]);
  const priced = items.map((item) => {
    const found = prices.find((price) => price.isbn === item.isbn && price.grade === item.grade);
    if (!found || found.onSaleCount >= MAX_ON_SALE) {
      throw new AppError(409, "NOT_BUYABLE", "지금 매입하지 않는 도서가 있습니다. 신청 목록을 확인해 주세요.");
    }
    return found;
  });
  if (priced.some((found, index) => found.price !== items[index]!.price)) {
    throw new AppError(409, "PRICE_CHANGED", "그사이 매입가가 바뀐 도서가 있습니다. 금액을 확인하고 다시 신청해 주세요.");
  }
  if (priced.reduce((sum, { price }) => sum + price, 0) < MIN_AMOUNT) {
    throw new AppError(400, "AMOUNT_TOO_LOW", "예상 매입가 합계가 10,000원 이상이어야 신청할 수 있습니다.");
  }
  return priced.map((found) => ({ ...found, gradePrices: toPrices(prices.filter((price) => price.isbn === found.isbn)) }));
}

// 수거를 먼저 접수하고, 접수되면 신청을 저장한다 (FR-BB-02, FR-BB-03). 접수하지 못하면 신청도 하지 않는다.
export async function createRequest(userId: number, input: RequestInput): Promise<{ id: number }> {
  const items = await priceItems(input.items);
  const address = (await findAddresses(userId)).find((found) => found.id === input.addressId);
  if (!address) throw new AppError(404, "ADDRESS_NOT_FOUND", "수거 주소를 다시 선택해 주세요.");
  if (input.payoutMethod === "CASH" && !(await findSettlementAccount(userId))) {
    throw new AppError(409, "SETTLEMENT_ACCOUNT_REQUIRED", "매입 대금을 받을 정산 계좌를 먼저 등록해 주세요.");
  }

  const requestNo = newNumber();
  const { recipient: name, phone, zipcode } = address;
  const street = `${address.address} ${address.addressDetail}`;
  try {
    const { pickupNo } = await requestPickup({ requestId: requestNo, name, phone, zipcode, address: street });
    const pickupAddress = `(${zipcode}) ${street}`.slice(0, 400);
    const { payoutMethod } = input;
    const id = await withTransaction(async (conn) => {
      await lockActiveUser(conn, userId);
      return insertRequest(conn, { requestNo, userId, payoutMethod, pickupNo, pickupAddress, items });
    });
    return { id };
  } catch (error) {
    // 답을 받지 못했어도 접수됐을 수 있으므로, 저장하지 않은 신청의 책을 가지러 가지 않게 취소한다.
    await cancelPickup(requestNo).catch(() => null);
    throw error;
  }
}

export async function listRequests(userId: number, page: number) {
  return { ...(await findRequests(userId, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

async function requireRequest(userId: number, id: number): Promise<RequestDetail> {
  const request = await findRequest(userId, id);
  if (!request) throw new AppError(404, "BUYBACK_NOT_FOUND", "매입 신청을 찾을 수 없습니다.");
  return request;
}

export async function getRequest(userId: number, id: number) {
  const [request, items] = await Promise.all([requireRequest(userId, id), findRequestItems(id)]);
  return { ...request, payoutAmount: payoutAmount(request), items };
}

const alreadyPickedUp = () => new AppError(409, "ALREADY_PICKED_UP", "이미 책을 수거해서 취소할 수 없습니다.");

// 먼저 취소로 바꿔서 두 번 취소되지 않게 하고, 수거를 취소하지 못하면 되돌린다 (FR-BB-05).
export async function cancelRequest(userId: number, id: number): Promise<void> {
  const { requestNo, status } = await requireRequest(userId, id);
  if (status === "CANCELED") throw new AppError(409, "ALREADY_CANCELED", "이미 취소한 매입 신청입니다.");
  if (!(await changeRequestStatus(id, "PICKUP_WAIT", "CANCELED"))) throw alreadyPickedUp();
  let canceled: boolean;
  try {
    canceled = await cancelPickup(requestNo);
  } catch (error) {
    await changeRequestStatus(id, "CANCELED", "PICKUP_WAIT");
    throw error;
  }
  if (!canceled) {
    await changeRequestStatus(id, "CANCELED", "PICKED_UP");
    throw alreadyPickedUp();
  }
}

// 예약 작업: 택배 기사가 책을 가져간 신청을 수거 완료로 바꾼다 (FR-BB-03).
export async function updatePickups(): Promise<void> {
  for (const { id, requestNo } of await findPickupWaiting()) {
    // 조회하지 못한 신청은 다음 시각에 다시 조회한다.
    const status = await trackPickup(requestNo).catch(() => null);
    if (status === "PICKED_UP") await changeRequestStatus(id, "PICKUP_WAIT", "PICKED_UP");
  }
}
