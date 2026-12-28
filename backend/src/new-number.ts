import { randomBytes } from "node:crypto";

// 주문번호와 매입 신청번호. 예: 20261228-9F2C41A07B
export const newNumber = () =>
  `${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).replaceAll("-", "")}-${randomBytes(5).toString("hex").toUpperCase()}`;
