export const isbnMessage = '978이나 979로 시작하는 숫자 13자리입니다.';

// 책의 바코드는 978이나 979로 시작하는 13자리다 (FR-SC-10).
export const isIsbn = (code: string) => /^97[89]\d{10}$/.test(code);

// 978-89-... 처럼 적어도 받는다.
export const cleanIsbn = (value: string) => value.replace(/[\s-]/g, '');
