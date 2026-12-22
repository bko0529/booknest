export const PASSWORD_HINT = "영문, 숫자, 특수문자를 모두 포함해 8~16자";

// 문제가 있으면 안내 문구를 돌려준다. 서버도 같은 규칙으로 다시 검사한다.
export function validatePassword(password: string): string | undefined {
  if (/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9])[\x21-\x7e]{8,16}$/.test(password)) return undefined;
  return "비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8~16자로 입력해 주세요.";
}
