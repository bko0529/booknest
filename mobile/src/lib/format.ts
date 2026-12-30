export const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

// 2026-12-30T01:02:03.000Z → 2026. 12. 30. 휴대폰이 어느 나라에 있어도 한국 날짜로 보여준다.
const KOREA_OFFSET = 9 * 60 * 60 * 1000;
export function formatDate(value: string): string {
  const date = new Date(new Date(value).getTime() + KOREA_OFFSET);
  return date.toISOString().slice(0, 10).replaceAll('-', '. ');
}
