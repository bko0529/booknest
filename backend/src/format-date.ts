const KOREA_OFFSET = 9 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

// 한국 날짜. DB의 DATE와 비교할 때 쓴다. 예: 2026-12-22
export const koreanDate = (date: Date) => new Date(date.getTime() + KOREA_OFFSET).toISOString().slice(0, 10);
export const koreanTomorrow = () => koreanDate(new Date(Date.now() + DAY));

// 안내 문구에 넣을 한국 날짜. 예: 2026.12.22
// 실행 환경마다 모양이 달라지지 않게 toLocaleDateString을 쓰지 않는다.
export const formatDate = (date: Date) => koreanDate(date).replaceAll("-", ".");
