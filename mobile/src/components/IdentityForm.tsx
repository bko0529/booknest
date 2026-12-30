import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  emptyPerson,
  type Person,
  validatePerson,
  verifyPerson,
} from '../lib/identity';
import { colors } from '../theme';
import { PersonFields } from './PersonFields';
import { Button, ErrorText } from './ui';

type Props = {
  purpose: 'FIND_EMAIL' | 'RESET_PASSWORD' | 'CHANGE_PHONE';
  description?: string;
  phoneLabel?: string;
  initialError?: string;
  // 인증한 뒤 할 일. 실패하면 보여줄 문구를 돌려준다.
  onVerified: (
    verificationToken: string,
  ) => Promise<string | undefined> | undefined;
};

// 이름, 생년월일, 전화번호로 본인인증을 하는 폼
export function IdentityForm({
  purpose,
  description = '가입할 때 입력한 정보로 본인인증을 해 주세요.',
  phoneLabel,
  initialError,
  onVerified,
}: Props) {
  const [values, setValues] = useState(emptyPerson);
  const [errors, setErrors] = useState<Partial<Person>>({});
  const [formError, setFormError] = useState(initialError);
  const [pending, setPending] = useState(false);

  function change(name: keyof Person, value: string) {
    setValues(before => ({ ...before, [name]: value }));
    setErrors(before => ({ ...before, [name]: undefined }));
  }

  async function submit() {
    const invalid = validatePerson(values);
    setErrors(invalid);
    setFormError(undefined);
    if (Object.keys(invalid).length > 0) return;
    setPending(true);
    const result = await verifyPerson(purpose, values);
    const error = result.ok
      ? await onVerified(result.data.verificationToken)
      : result.error.message;
    setPending(false);
    setFormError(error);
  }

  return (
    <>
      <Text style={styles.text}>{description}</Text>
      <PersonFields
        values={values}
        errors={errors}
        phoneLabel={phoneLabel}
        onChange={change}
      />
      <ErrorText>{formError}</ErrorText>
      <Button
        title={pending ? '확인하는 중...' : '본인인증'}
        disabled={pending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
});
