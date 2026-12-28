import { PRODUCT_TYPES, type SalesRow, sumConfirmedSales } from "./sales-reports.repository.ts";

const DAY = 24 * 60 * 60 * 1000;
const koreanMidnight = (date: string) => new Date(`${date}T00:00:00+09:00`);

// 기간의 판매량과 매출 (FR-MF-11). 두 날짜는 한국 날짜이고, 마지막 날도 들어간다.
export async function getSalesReport(from: string, to: string) {
  const rows = await sumConfirmedSales(koreanMidnight(from), new Date(koreanMidnight(to).getTime() + DAY));
  // 판매가 없는 유형도 0으로 보여준다.
  const sales: SalesRow[] = PRODUCT_TYPES.map(
    (type) => rows.find((row) => row.type === type) ?? { type, quantity: 0, revenue: 0 },
  );
  return {
    from,
    to,
    sales,
    totalQuantity: sales.reduce((sum, row) => sum + row.quantity, 0),
    totalRevenue: sales.reduce((sum, row) => sum + row.revenue, 0),
  };
}
