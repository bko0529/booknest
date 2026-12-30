import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Done } from '../components/Done';
import { LoginRequired } from '../components/LoginRequired';
import { NewPasswordField } from '../components/NewPasswordField';
import { Button, ErrorText, Field, FormScreen } from '../components/ui';
import { patchJson } from '../lib/api';
import { validatePassword } from '../lib/identity';

export const PasswordScreen = () => (
  <LoginRequired>
    <PasswordForm />
  </LoginRequired>
);

type FieldName = 'currentPassword' | 'newPassword';

// 현재 비밀번호를 확인하고 바꾼다 (FR-UM-05).
function PasswordForm() {
  const navigation = useNavigation();
  const [values, setValues] = useState({
    currentPassword: '',
    newPassword: '',
  });
  const [errors, setErrors] = useState<
    Partial<Record<FieldName | 'form', string>>
  >({});
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    const currentPassword = values.currentPassword
      ? undefined
      : '현재 비밀번호를 입력해 주세요.';
    const newPassword = validatePassword(values.newPassword);
    setErrors({ currentPassword, newPassword });
    if (currentPassword || newPassword) return;
    setPending(true);
    const result = await patchJson('/api/users/me/password', values);
    setPending(false);
    if (result.ok) return setDone(true);
    const { code, message } = result.error;
    setLocked(code === 'PASSWORD_LOCKED');
    setErrors(
      code === 'PASSWORD_MISMATCH'
        ? { currentPassword: message }
        : { form: message },
    );
  }

  if (done) return <Done>비밀번호를 바꿨습니다.</Done>;

  const field = (name: FieldName) => ({
    value: values[name],
    error: errors[name],
    onChangeText: (value: string) => {
      setValues(before => ({ ...before, [name]: value }));
      setErrors(before => ({ ...before, [name]: undefined }));
    },
  });

  return (
    <FormScreen>
      <Field
        {...field('currentPassword')}
        label="현재 비밀번호"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        maxLength={100}
      />
      <NewPasswordField {...field('newPassword')} />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '바꾸는 중...' : '비밀번호 바꾸기'}
        disabled={pending}
        onPress={submit}
      />
      {locked && (
        <Button
          title="비밀번호 재설정"
          kind="line"
          onPress={() => navigation.navigate('ResetPassword')}
        />
      )}
    </FormScreen>
  );
}
