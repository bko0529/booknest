const KOREA_OFFSET = 9 * 60 * 60 * 1000;

// 안내 문구에 넣을 한국 날짜. 예: 2026.12.22
// 실행 환경마다 모양이 달라지지 않게 toLocaleDateString을 쓰지 않는다.
export const formatDate = (date: Date) =>
  new Date(date.getTime() + KOREA_OFFSET).toISOString().slice(0, 10).replaceAll("-", ".");
