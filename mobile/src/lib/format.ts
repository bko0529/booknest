import type { Address } from './types';

export const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

// 2026-12-30T01:02:03.000Z → 2026. 12. 30. 휴대폰이 어느 나라에 있어도 한국 날짜로 보여준다.
const KOREA_OFFSET = 9 * 60 * 60 * 1000;
const koreanTime = (time: number) =>
  new Date(time + KOREA_OFFSET).toISOString();
const koreanDate = (time: number) => koreanTime(time).slice(0, 10);
export const formatDate = (value: string) =>
  koreanDate(new Date(value).getTime()).replaceAll('-', '. ');

// 2026-12-30T01:02:03.000Z → 2026. 12. 30 10:02. 시간까지 알려야 하는 기한에 쓴다.
export const formatDateTime = (value: string) =>
  `${formatDate(value)} ${koreanTime(Date.parse(value)).slice(11, 16)}`;

// 한국의 오늘 날짜. 예: 2026-12-30
export const koreanToday = () => koreanDate(Date.now());

// 01012345678 → 010-1234-5678, 021234567 → 02-123-4567
export const formatPhone = (phone: string) =>
  phone.replace(/^(02|\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');

export const fullAddress = ({ zipcode, address, addressDetail }: Address) =>
  `(${zipcode}) ${address} ${addressDetail}`;

// 묶음 할인의 조건
export const bundleNote = (amount: number) =>
  `이 판매자의 책을 2권 이상 함께 사면 ${won(
    amount,
  )}을 할인합니다. 상품 금액이 할인 금액보다 클 때 적용합니다.`;
