import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { Button, ErrorText, Field, Heading } from '../components/ui';
import { type ApiError, postJson } from '../lib/api';
import { useSession } from '../lib/session';
import { colors } from '../theme';

const emptyValues = {
  email: '',
  password: '',
  name: '',
  birthDate: '',
  phone: '',
};
type FieldName = keyof typeof emptyValues;
type Errors = Partial<Record<FieldName | 'form', string>>;

// 이 오류를 받으면 본인인증을 해야 로그인할 수 있다.
const purposes: Record<string, string> = {
  LOGIN_LOCKED: 'UNLOCK_LOGIN',
  ACCOUNT_DORMANT: 'REACTIVATE',
};

// 20000102 → 2000-01-02
const toDate = (value: string) =>
  value.replace(/\D/g, '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

// 서버도 같은 규칙으로 다시 검사한다.
function validate(values: typeof emptyValues, needsIdentity: boolean): Errors {
  const errors: Errors = {};
  if (!values.email.trim()) errors.email = '이메일을 입력해 주세요.';
  if (!values.password) errors.password = '비밀번호를 입력해 주세요.';
  if (!needsIdentity) return errors;
  if (!values.name.trim()) errors.name = '이름을 입력해 주세요.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(toDate(values.birthDate))) {
    errors.birthDate = '생년월일을 숫자 8자리로 입력해 주세요.';
  }
  if (!/^01[016789]\d{7,8}$/.test(values.phone.replace(/[\s-]/g, ''))) {
    errors.phone = '전화번호를 확인해 주세요. 예: 010-1234-5678';
  }
  return errors;
}

export function LoginScreen() {
  const navigation = useNavigation();
  const { login } = useSession();
  const [values, setValues] = useState(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [purpose, setPurpose] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function change(name: FieldName, value: string) {
    setValues(before => ({ ...before, [name]: value }));
    setErrors(before => ({ ...before, [name]: undefined }));
    // 다른 아이디로 바꾸면 본인인증이 필요한지 다시 확인한다.
    if (name === 'email') setPurpose(null);
  }

  async function requestLogin(): Promise<ApiError | null> {
    const { email, password, name, birthDate, phone } = values;
    if (!purpose) return login({ email, password });
    const verified = await postJson<{ verificationToken: string }>(
      '/api/identity-verifications',
      { purpose, name, birthDate: toDate(birthDate), phone },
    );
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
    <ScrollView
      keyboardShouldPersistTaps="handled"
      // 키보드가 입력칸을 가리지 않게 화면을 올린다.
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={styles.content}
    >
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
          <Field {...field('name')} label="이름" maxLength={50} />
          <Field
            {...field('birthDate')}
            label="생년월일"
            placeholder="예: 20000102"
            keyboardType="number-pad"
            maxLength={10}
          />
          <Field
            {...field('phone')}
            label="전화번호"
            keyboardType="phone-pad"
            maxLength={20}
          />
          <Text style={styles.sub}>
            테스트용 인증입니다. 실제로 본인을 확인하지 않습니다.
          </Text>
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
      <Text style={styles.sub}>
        회원가입, 아이디 찾기, 비밀번호 재설정은 북네스트 웹에서 할 수 있습니다.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
