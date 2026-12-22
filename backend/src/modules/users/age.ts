// 한국 날짜로 오늘을 "2026-12-22" 모양으로 돌려준다.
export function todayInKorea(now = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// 만 나이. 올해 생일이 지나지 않았으면 한 살을 뺀다.
export function ageOn(birthDate: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}
