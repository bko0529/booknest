export type Person = { name: string; birthDate: string; phone: string };

// 본인인증에 보내는 정보를 확인한다. 서버도 같은 규칙으로 다시 검사한다.
export function validatePerson(person: Person): Partial<Person> {
  const errors: Partial<Person> = {};
  if (!person.name.trim()) errors.name = "이름을 입력해 주세요.";
  if (!person.birthDate) errors.birthDate = "생년월일을 입력해 주세요.";
  if (!/^01[016789]\d{7,8}$/.test(person.phone.replace(/[\s-]/g, ""))) {
    errors.phone = "전화번호를 확인해 주세요. 예: 010-1234-5678";
  }
  return errors;
}
