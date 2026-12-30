import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { PersonFields } from '../components/PersonFields';
import {
  Button,
  ErrorText,
  Field,
  FormScreen,
  Heading,
} from '../components/ui';
import type { ApiError } from '../lib/api';
import { emptyPerson, validatePerson, verifyPerson } from '../lib/identity';
import { useSession } from '../lib/session';

// 이 오류를 받으면 본인인증을 해야 로그인할 수 있다.
const purposes: Record<string, 'UNLOCK_LOGIN' | 'REACTIVATE'> = {
  LOGIN_LOCKED: 'UNLOCK_LOGIN',
  ACCOUNT_DORMANT: 'REACTIVATE',
};

const emptyValues = { email: '', password: '', ...emptyPerson };
type Values = typeof emptyValues;
type FieldName = keyof Values;
type Errors = Partial<Record<FieldName | 'form', string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function validate(values: Values, needsIdentity: boolean): Errors {
  const errors: Errors = needsIdentity ? validatePerson(values) : {};
  if (!values.email.trim()) errors.email = '이메일을 입력해 주세요.';
  if (!values.password) errors.password = '비밀번호를 입력해 주세요.';
  return errors;
}

export function LoginScreen() {
  const navigation = useNavigation();
  const { login } = useSession();
  const [values, setValues] = useState(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [purpose, setPurpose] = useState<'UNLOCK_LOGIN' | 'REACTIVATE' | null>(
    null,
  );
  const [pending, setPending] = useState(false);

  function change(name: FieldName, value: string) {
    setValues(before => ({ ...before, [name]: value }));
    setErrors(before => ({ ...before, [name]: undefined }));
    // 다른 아이디로 바꾸면 본인인증이 필요한지 다시 확인한다.
    if (name === 'email') setPurpose(null);
  }

  async function requestLogin(): Promise<ApiError | null> {
    const { email, password } = values;
    if (!purpose) return login({ email, password });
    const verified = await verifyPerson(purpose, values);
    if (!verified.ok) return verified.error;
    return login({ email, password, ...verified.data });
  }

  async function submit() {
    const invalid = validate(values, purpose !== null);
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;

    setPending(true);
    const error = await requestLogin();
    setPending(false);
    if (!error) return navigation.goBack();
    if (error.code in purposes) setPurpose(purposes[error.code]);
    // 본인인증으로 잠금이 풀렸지만 비밀번호가 틀린 경우이다. 다음에는 인증 없이 시도한다.
    if (error.code === 'LOGIN_FAILED') setPurpose(null);
    setErrors({ form: error.message });
  }

  const field = (name: FieldName) => ({
    value: values[name],
    error: errors[name],
    onChangeText: (value: string) => change(name, value),
  });

  return (
    <FormScreen>
      <Field
        {...field('email')}
        label="이메일 (아이디)"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        maxLength={100}
      />
      <Field
        {...field('password')}
        label="비밀번호"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        maxLength={100}
      />
      <ErrorText>{errors.form}</ErrorText>
      {purpose && (
        <>
          <Heading>본인인증</Heading>
          <PersonFields values={values} errors={errors} onChange={change} />
        </>
      )}
      <Button
        title={
          pending
            ? '확인하는 중...'
            : purpose
            ? '본인인증하고 로그인'
            : '로그인'
        }
        disabled={pending}
        onPress={submit}
      />
      <Button
        title="회원가입"
        kind="line"
        onPress={() => navigation.navigate('Signup')}
      />
      <Button
        title="아이디 찾기"
        kind="line"
        onPress={() => navigation.navigate('FindEmail')}
      />
      <Button
        title="비밀번호 재설정"
        kind="line"
        onPress={() => navigation.navigate('ResetPassword')}
      />
    </FormScreen>
  );
}
