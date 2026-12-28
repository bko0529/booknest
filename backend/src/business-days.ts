// 공휴일 목록. 해마다 다음 해의 공휴일과 대체공휴일을 추가한다.
// 출처: 한국천문연구원 월력요항 (https://astro.kasi.re.kr/kor/life/post/calendarData?year=2027)
// 임시공휴일이 정해지면 여기에 넣는다. 이미 정해진 발송 기한은 바뀌지 않는다.
const HOLIDAYS: Record<number, string[]> = {
  2026: [], // 이 목록을 만든 2026년 12월 26일 뒤로는 공휴일이 없다.
  2027: [
    "01-01", // 새해
    "02-06", "02-07", "02-08", "02-09", // 설날과 대체공휴일
    "03-01", // 삼일절
    "05-01", "05-03", // 노동절과 대체공휴일
    "05-05", // 어린이날
    "05-13", // 부처님오신날
    "06-06", // 현충일
    "07-17", "07-19", // 제헌절과 대체공휴일
    "08-15", "08-16", // 광복절과 대체공휴일
    "09-14", "09-15", "09-16", // 추석
    "10-03", "10-04", // 개천절과 대체공휴일
    "10-09", "10-11", // 한글날과 대체공휴일
    "12-25", "12-27", // 성탄절과 대체공휴일
  ],
};

const DAY = 24 * 60 * 60 * 1000;
const KOREA_OFFSET = 9 * 60 * 60 * 1000;

// 영업일은 주말과 공휴일을 뺀 날이다. date는 한국 날짜의 0시를 UTC로 나타낸 값이다.
function isBusinessDay(date: Date): boolean {
  if (date.getUTCDay() === 0 || date.getUTCDay() === 6) return false;
  const holidays = HOLIDAYS[date.getUTCFullYear()];
  if (!holidays) console.error(`공휴일 목록에 ${date.getUTCFullYear()}년을 추가해야 합니다.`);
  return !holidays?.includes(date.toISOString().slice(5, 10));
}

// from의 다음 날부터 영업일을 세어, days번째 영업일이 끝나는 시각(한국 시각 23:59:59)을 돌려준다.
export function endOfBusinessDay(from: Date, days: number): Date {
  let date = new Date(Math.floor((from.getTime() + KOREA_OFFSET) / DAY) * DAY);
  for (let left = days; left > 0; ) {
    date = new Date(date.getTime() + DAY);
    if (isBusinessDay(date)) left--;
  }
  return new Date(date.getTime() - KOREA_OFFSET + DAY - 1000);
}
