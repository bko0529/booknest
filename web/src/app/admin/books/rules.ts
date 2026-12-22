import type { AdminBook } from "@/lib/api";

export const statusLabels: Record<AdminBook["status"], string> = {
  ON_SALE: "판매중",
  SOLD_OUT: "품절",
  STOPPED: "판매 중지",
};

// 도서 등록과 수정이 함께 쓰는 규칙. 서버도 같은 규칙으로 다시 검사한다.
const isCoverUrl = (value: string) => /^(https?:\/\/|\/(?!\/))\S+$/.test(value);

export function checkCoverUrl(value: string): string | undefined {
  if (!value.trim()) return "표지 이미지 주소를 입력해 주세요.";
  if (!isCoverUrl(value.trim())) return "http://, https://, / 중 하나로 시작하는 주소를 입력해 주세요.";
}

// 정가의 90%. 딱 떨어지지 않으면 올림한다.
const lowestPrice = (listPrice: number) => Math.ceil((listPrice * 9) / 10);

export function checkPrice(value: string, listPrice: number | null): string | undefined {
  if (!value.trim()) return "판매가를 입력해 주세요.";
  if (!/^\d+$/.test(value.trim())) return "숫자만 입력해 주세요.";
  if (listPrice === null) return undefined;
  const price = Number(value);
  if (price < lowestPrice(listPrice) || price > listPrice) return "판매가는 정가의 90% 이상, 정가 이하여야 합니다.";
}

export function priceHint(listPrice: number): string | undefined {
  if (!(listPrice > 0)) return undefined;
  return `${lowestPrice(listPrice).toLocaleString("ko-KR")}원~${listPrice.toLocaleString("ko-KR")}원 (정가의 90% 이상)`;
}
