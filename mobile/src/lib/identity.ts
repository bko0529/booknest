import { postJson } from './api';

export type Person = { name: string; birthDate: string; phone: string };
export const emptyPerson: Person = { name: '', birthDate: '', phone: '' };

// 20000102 → 2000-01-02
export const toDate = (value: string) =>
  value.replace(/\D/g, '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

// 서버도 같은 규칙으로 다시 검사한다.
export function validatePerson(person: Person): Partial<Person> {
  const errors: Partial<Person> = {};
  if (!person.name.trim()) errors.name = '이름을 입력해 주세요.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(toDate(person.birthDate))) {
    errors.birthDate = '생년월일을 숫자 8자리로 입력해 주세요.';
  }
  if (!/^01[016789]\d{7,8}$/.test(person.phone.replace(/[\s-]/g, ''))) {
    errors.phone = '전화번호를 확인해 주세요. 예: 010-1234-5678';
  }
  return errors;
}

type Purpose =
  | 'SIGNUP'
  | 'FIND_EMAIL'
  | 'RESET_PASSWORD'
  | 'CHANGE_PHONE'
  | 'UNLOCK_LOGIN'
  | 'REACTIVATE';

// 본인인증을 하고, 다음 요청에 함께 보낼 토큰을 받는다 (FR-ES-01).
export const verifyPerson = (
  purpose: Purpose,
  { name, birthDate, phone }: Person,
) =>
  postJson<{ verificationToken: string }>('/api/identity-verifications', {
    purpose,
    name,
    birthDate: toDate(birthDate),
    phone,
  });

export const PASSWORD_HINT = '영문, 숫자, 특수문자를 모두 포함해 8~16자';

// 문제가 있으면 안내 문구를 돌려준다. 서버도 같은 규칙으로 다시 검사한다.
export const validatePassword = (password: string): string | undefined =>
  /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9])[\x21-\x7e]{8,16}$/.test(password)
    ? undefined
    : '비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8~16자로 입력해 주세요.';
