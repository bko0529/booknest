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

export const isCoverUrl = (value: string) => /^(https?:\/\/|\/(?!\/))\S+$/.test(value);

// 정가의 90%. 딱 떨어지지 않으면 올림한다.
export const lowestPrice = (listPrice: number) => Math.ceil((listPrice * 9) / 10);

const required: [FieldName, string][] = [
  ["title", "제목을 입력해 주세요."],
  ["author", "저자를 입력해 주세요."],
  ["publisher", "출판사를 입력해 주세요."],
  ["publishedDate", "출간일을 입력해 주세요."],
  ["categoryId", "카테고리를 선택해 주세요."],
  ["coverUrl", "표지 이미지 주소를 입력해 주세요."],
  ["listPrice", "정가를 입력해 주세요."],
  ["price", "판매가를 입력해 주세요."],
  ["description", "책 소개를 입력해 주세요."],
  ["stock", "재고 수량을 입력해 주세요."],
];

// 서버도 같은 규칙으로 다시 검사한다. 여기서는 입력한 사람에게 빨리 알려주기만 한다.
export function validateBook(values: Values): Errors {
  const errors: Errors = {};
  for (const [name, message] of required) if (!values[name].trim()) errors[name] = message;
  if (!errors.coverUrl && !isCoverUrl(values.coverUrl.trim())) {
    errors.coverUrl = "http://, https://, / 중 하나로 시작하는 주소를 입력해 주세요.";
  }
  for (const name of ["listPrice", "price", "stock"] as const) {
    if (!errors[name] && !/^\d+$/.test(values[name].trim())) errors[name] = "숫자만 입력해 주세요.";
  }
  if (!errors.listPrice && !errors.price) {
    const listPrice = Number(values.listPrice);
    const price = Number(values.price);
    if (price < lowestPrice(listPrice) || price > listPrice) {
      errors.price = "판매가는 정가의 90% 이상, 정가 이하여야 합니다.";
    }
  }
  return errors;
}
