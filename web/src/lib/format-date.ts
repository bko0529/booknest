const KOREA_OFFSET = 9 * 60 * 60 * 1000;

const koreanDate = (time: number) => new Date(time + KOREA_OFFSET).toISOString().slice(0, 10);

// 한국의 오늘 날짜. 날짜 입력칸에 넣을 때 쓴다. 예: 2026-12-22
export const koreanToday = () => koreanDate(Date.now());

// 서버가 보낸 시각을 한국 날짜로 바꾼다. 예: 2026.12.22
// 실행 환경마다 모양이 달라지지 않게 toLocaleDateString을 쓰지 않는다.
export const formatDate = (value: string) => koreanDate(Date.parse(value)).replaceAll("-", ".");
