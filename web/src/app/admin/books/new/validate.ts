import { checkCoverUrl, checkPrice } from "../rules";

export type Values = {
  title: string;
  author: string;
  publisher: string;
  publishedDate: string;
  categoryId: string;
  coverUrl: string;
  listPrice: string;
  price: string;
  description: string;
  toc: string;
  stock: string;
};
export type FieldName = keyof Values;
export type Errors = Partial<Record<FieldName | "form", string>>;

const required: [FieldName, string][] = [
  ["title", "제목을 입력해 주세요."],
  ["author", "저자를 입력해 주세요."],
  ["publisher", "출판사를 입력해 주세요."],
  ["publishedDate", "출간일을 입력해 주세요."],
  ["categoryId", "카테고리를 선택해 주세요."],
  ["listPrice", "정가를 입력해 주세요."],
  ["description", "책 소개를 입력해 주세요."],
  ["stock", "재고 수량을 입력해 주세요."],
];

// 서버도 같은 규칙으로 다시 검사한다. 여기서는 입력한 사람에게 빨리 알려주기만 한다.
export function validateBook(values: Values): Errors {
  const errors: Errors = {};
  for (const [name, message] of required) if (!values[name].trim()) errors[name] = message;
  errors.coverUrl = checkCoverUrl(values.coverUrl);
  for (const name of ["listPrice", "stock"] as const) {
    if (!errors[name] && !/^\d+$/.test(values[name].trim())) errors[name] = "숫자만 입력해 주세요.";
  }
  // 정가가 잘못됐으면 판매가의 범위는 정가를 고친 뒤에 확인한다.
  errors.price = checkPrice(values.price, errors.listPrice ? null : Number(values.listPrice));
  return errors;
}
