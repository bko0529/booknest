import { defineExternal } from "./external.ts";

// 배송사 API (FR-ES-05). 지금은 모의 구현이며 실제 배송을 조회하지 않는다.
export const carriers = ["CJ대한통운", "우체국택배", "한진택배", "롯데택배", "로젠택배"] as const;
export type Carrier = (typeof carriers)[number];
export type Tracking = { carrier: Carrier; trackingNo: string };
export type TrackingStatus = "SHIPPED" | "SHIPPING" | "DELIVERED";

const looked = new Set<string>();

// 배송이 진행되는 것처럼, 처음 조회하면 배송중이고 그다음부터 배송완료이다.
// 송장번호가 0000으로 끝나면 API 연결 실패를 흉내 낸다.
export const trackDelivery = defineExternal(
  "배송 조회",
  async (_signal, { carrier, trackingNo }: Tracking): Promise<TrackingStatus> => {
    if (trackingNo.endsWith("0000")) throw new Error("모의 연결 실패");
    const key = `${carrier} ${trackingNo}`;
    if (looked.has(key)) return "DELIVERED";
    looked.add(key);
    return "SHIPPING";
  },
);

export type PickupRequest = { requestId: string; name: string; phone: string; zipcode: string; address: string };

// 회원의 집에서 상품을 가져오도록 접수한다. requestId가 같으면 여러 번 요청해도 한 번만 접수한다.
export const requestPickup = defineExternal("상품 회수 접수", async (_signal, _request: PickupRequest): Promise<void> => {});
