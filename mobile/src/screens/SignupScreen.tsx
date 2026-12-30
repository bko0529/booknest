import { StackActions, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NewPasswordField } from '../components/NewPasswordField';
import { PersonFields } from '../components/PersonFields';
import {
  Button,
  Checkbox,
  ErrorText,
  Field,
  FormScreen,
  Heading,
  LoadError,
  Loading,
} from '../components/ui';
import { type ApiError, postJson } from '../lib/api';
import { won } from '../lib/format';
import {
  emptyPerson,
  type Person,
  toDate,
  validatePassword,
  validatePerson,
  verifyPerson,
} from '../lib/identity';
import type { Term } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

export function SignupScreen() {
  const { data, error, reload } = useLoad<{ terms: Term[] }>('/api/terms');
  return (
    <FormScreen>
      {data ? (
        <SignupForm terms={data.terms} />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

const emptyAccount = { email: '', password: '', nickname: '' };
type Account = typeof emptyAccount;
// identity와 agreements는 입력칸이 아니라 묶음 아래에 보여줄 오류이다.
type Errors = Partial<
  Record<
    keyof Account | keyof Person | 'identity' | 'agreements' | 'form',
    string
  >
>;

// 서버도 같은 규칙으로 다시 검사한다.
function validateAccount(values: Account): Errors {
  const errors: Errors = {};
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) {
    errors.email = '이메일 형식을 확인해 주세요.';
  }
  const password = validatePassword(values.password);
  if (password) errors.password = password;
  if (!values.nickname.trim()) errors.nickname = '닉네임을 입력해 주세요.';
  return errors;
}

// 서버가 돌려준 오류를 어느 칸 아래에 보여줄지 정한다.
const errorPlaces: Record<string, keyof Errors> = {
  NICKNAME_TAKEN: 'nickname',
  UNDER_AGE: 'birthDate',
  AGREEMENT_REQUIRED: 'agreements',
  IDENTITY_FAILED: 'identity',
  IDENTITY_MISMATCH: 'identity',
  IDENTITY_NOT_VERIFIED: 'identity',
};

// 약관에 동의하고 본인인증을 한 뒤 가입한다 (FR-UM-01, FR-UM-10).
function SignupForm({ terms }: { terms: Term[] }) {
  const navigation = useNavigation();
  const [account, setAccount] = useState(emptyAccount);
  const [person, setPerson] = useState(emptyPerson);
  const [agreed, setAgreed] = useState<string[]>([]);
  const [verificationToken, setVerificationToken] = useState<string>();
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState<'verify' | 'signup'>();
  const [joined, setJoined] = useState<{
    nickname: string;
    pointBalance: number;
  }>();

  const clearError = (name: keyof Errors) =>
    setErrors(before => ({ ...before, [name]: undefined, form: undefined }));

  // 버튼은 맨 아래에 있으므로, 위쪽 칸에 오류가 있다는 것도 버튼 옆에서 알린다.
  const showErrors = (next: Errors) =>
    setErrors({ form: '입력한 내용을 다시 확인해 주세요.', ...next });

  function showServerError({ code, message }: ApiError) {
    const place = errorPlaces[code];
    if (place) showErrors({ [place]: message });
    else setErrors({ form: message });
  }

  function changePerson(name: keyof Person, value: string) {
    setPerson(before => ({ ...before, [name]: value }));
    clearError(name);
    // 인증한 뒤 이름, 생년월일, 전화번호를 바꾸면 다시 인증해야 한다.
    setVerificationToken(undefined);
  }

  async function verify() {
    const invalid = validatePerson(person);
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;
    setPending('verify');
    const result = await verifyPerson('SIGNUP', person);
    setPending(undefined);
    if (result.ok) setVerificationToken(result.data.verificationToken);
    else setErrors({ identity: result.error.message });
  }

  async function submit() {
    const missing = terms.find(({ type }) => !agreed.includes(type));
    const invalid: Errors = {
      ...validateAccount(account),
      ...validatePerson(person),
      ...(missing && { agreements: `${missing.title} 동의가 필요합니다.` }),
      ...(!verificationToken && { identity: '본인인증을 완료해 주세요.' }),
    };
    if (Object.keys(invalid).length > 0) return showErrors(invalid);

    setErrors({});
    setPending('signup');
    const result = await postJson<{ nickname: string; pointBalance: number }>(
      '/api/users',
      {
        ...account,
        ...person,
        birthDate: toDate(person.birthDate),
        verificationToken,
        agreements: terms.map(({ type, version }) => ({ type, version })),
      },
    );
    setPending(undefined);
    if (result.ok) return setJoined(result.data);
    if (result.error.code.startsWith('IDENTITY_')) {
      setVerificationToken(undefined);
    }
    showServerError(result.error);
  }

  if (joined) {
    return (
      <>
        <Heading>{joined.nickname}님, 가입을 축하합니다.</Heading>
        <Text style={styles.text}>
          가입 축하 적립금 {won(joined.pointBalance)}을 드렸습니다.
        </Text>
        <Button
          title="로그인하기"
          onPress={() => navigation.dispatch(StackActions.popTo('Login'))}
        />
      </>
    );
  }

  const field = (name: keyof Account) => ({
    value: account[name],
    error: errors[name],
    onChangeText: (value: string) => {
      setAccount(before => ({ ...before, [name]: value }));
      clearError(name);
    },
  });

  return (
    <>
      <Heading>약관 동의</Heading>
      {terms.map(term => (
        <Agreement
          key={term.type}
          term={term}
          checked={agreed.includes(term.type)}
          onChange={checked => {
            setAgreed(before =>
              checked
                ? [...before, term.type]
                : before.filter(type => type !== term.type),
            );
            clearError('agreements');
          }}
        />
      ))}
      <ErrorText>{errors.agreements}</ErrorText>

      <Heading>계정 정보</Heading>
      <Field
        {...field('email')}
        label="이메일 (아이디)"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={100}
      />
      <NewPasswordField {...field('password')} label="비밀번호" />
      <Field
        {...field('nickname')}
        label="닉네임"
        autoCapitalize="none"
        maxLength={30}
      />

      <Heading>본인인증</Heading>
      <PersonFields values={person} errors={errors} onChange={changePerson} />
      <Button
        title={
          verificationToken
            ? '본인인증 완료'
            : pending === 'verify'
            ? '인증하는 중...'
            : '본인인증'
        }
        kind="line"
        disabled={pending !== undefined || verificationToken !== undefined}
        onPress={verify}
      />
      <ErrorText>{errors.identity}</ErrorText>

      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending === 'signup' ? '가입하는 중...' : '가입하기'}
        disabled={pending !== undefined}
        onPress={submit}
      />
    </>
  );
}

type AgreementProps = {
  term: Term;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

function Agreement({ term, checked, onChange }: AgreementProps) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.agreement}>
      <Checkbox
        label={`${term.title} 동의 (필수)`}
        checked={checked}
        onChange={onChange}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${term.title} 전체 내용 ${open ? '닫기' : '보기'}`}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => setOpen(!open)}
      >
        <Text style={styles.link}>
          {open ? '전체 내용 닫기' : '전체 내용 보기'}
        </Text>
      </Pressable>
      {open && <Text style={styles.sub}>{term.content}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 24, color: colors.text },
  sub: { fontSize: 14, lineHeight: 22, color: colors.subText },
  agreement: {
    gap: 12,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  link: { fontSize: 14, color: colors.green, textDecorationLine: 'underline' },
});
