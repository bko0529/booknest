const KOREA_OFFSET = 9 * 60 * 60 * 1000;

// 서버가 보낸 시각을 한국 날짜로 바꾼다. 예: 2026.12.22
// 실행 환경마다 모양이 달라지지 않게 toLocaleDateString을 쓰지 않는다.
export const formatDate = (value: string) =>
  new Date(Date.parse(value) + KOREA_OFFSET).toISOString().slice(0, 10).replaceAll("-", ".");
