import { z } from "zod";

export const isbn = z.string("ISBN을 입력해 주세요.").regex(/^\d{13}$/, "ISBN은 13자리 숫자로 입력해 주세요.");

export const text = (label: string, max: number) =>
  z
    .string(`${label} 입력해 주세요.`)
    .trim()
    .min(1, `${label} 입력해 주세요.`)
    .max(max, `${label} ${max.toLocaleString("ko-KR")}자까지 입력할 수 있습니다.`);

export const integer = (label: string, min: number, max: number) =>
  z
    .int(`${label} 숫자로 입력해 주세요.`)
    .min(min, `${label} ${min} 이상으로 입력해 주세요.`)
    .max(max, `${label} ${max.toLocaleString("ko-KR")} 이하로 입력해 주세요.`);

export const bookId = z.coerce.number("도서 번호를 확인해 주세요.").int().positive("도서 번호를 확인해 주세요.");

// 새 책 한 종류의 재고 한도
export const MAX_STOCK = 1_000_000;

// 등록할 때와 수정할 때 같은 규칙을 쓴다 (FR-MF-01, FR-MF-04).
export const editableFields = {
  coverUrl: text("표지 이미지 주소를", 500).regex(
    /^(https?:\/\/|\/(?!\/))\S+$/,
    "표지 이미지 주소는 http://, https://, / 중 하나로 시작해야 합니다.",
  ),
  price: integer("판매가를", 1, 10_000_000),
  description: text("책 소개를", 10_000),
  // 목차만 필수가 아니다.
  toc: z
    .string("목차를 확인해 주세요.")
    .trim()
    .max(10_000, "목차를 10,000자까지 입력할 수 있습니다.")
    .nullish()
    .transform((value) => value || null),
};
