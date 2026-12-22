import { defineExternal } from "./external.ts";

// 주소 조회 API (FR-ES-02). 지금은 모의 구현이며 주소는 모두 지어낸 것이다.
export type AddressInfo = { zipcode: string; address: string };

const addresses: AddressInfo[] = [
  { zipcode: "00101", address: "모의특별시 책방구 달빛로 1" },
  { zipcode: "00102", address: "모의특별시 책방구 달빛로 25" },
  { zipcode: "00103", address: "모의특별시 책방구 서점길 7" },
  { zipcode: "00204", address: "모의특별시 독서구 책갈피로 12" },
  { zipcode: "00205", address: "모의특별시 독서구 도서관길 30" },
  { zipcode: "00301", address: "예시도 샘플시 이야기로 100" },
  { zipcode: "00302", address: "예시도 샘플시 문장길 8" },
  { zipcode: "00401", address: "예시도 견본군 종이면 연필로 5" },
];

// 검색어의 낱말이 모두 들어 있는 주소를 돌려준다. 없으면 빈 배열이다.
// 검색어에 9999가 있으면 API 연결 실패를 흉내 낸다.
export const searchAddresses = defineExternal(
  "주소 조회",
  async (_signal, query: string): Promise<AddressInfo[]> => {
    if (query.includes("9999")) throw new Error("모의 연결 실패");
    const words = query.split(/\s+/).filter(Boolean);
    return addresses.filter(({ zipcode, address }) => words.every((word) => `${zipcode} ${address}`.includes(word)));
  },
);
