import { StackActions, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { IdentityForm } from '../components/IdentityForm';
import { NewPasswordField } from '../components/NewPasswordField';
import { Button, ErrorText, FormScreen, Heading } from '../components/ui';
import { postJson } from '../lib/api';
import { validatePassword } from '../lib/identity';
import { useSession } from '../lib/session';
import { colors } from '../theme';

// 본인인증을 하고 새 비밀번호를 정한다 (FR-UM-04).
export function ResetPasswordScreen() {
  const navigation = useNavigation();
  const { forget } = useSession();
  const [verificationToken, setVerificationToken] = useState<string>();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    const invalid = validatePassword(password);
    setPasswordError(invalid);
    setFormError(undefined);
    if (invalid) return;
    setPending(true);
    const result = await postJson('/api/auth/reset-password', {
      verificationToken,
      password,
    });
    setPending(false);
    if (result.ok) {
      // 서버가 모든 로그인을 해제했으므로 이 휴대폰에서도 지운다.
      await forget();
      return setDone(true);
    }
    setFormError(result.error.message);
    // 인증이 만료됐거나 계정이 없으면 본인인증부터 다시 한다.
    if (
      ['IDENTITY_NOT_VERIFIED', 'ACCOUNT_NOT_FOUND'].includes(result.error.code)
    ) {
      setVerificationToken(undefined);
    }
  }

  if (done) {
    return (
      <FormScreen>
        <Heading>비밀번호를 바꿨습니다</Heading>
        <Text style={styles.text}>
          모든 기기에서 로그아웃했습니다. 새 비밀번호로 로그인해 주세요.
        </Text>
        <Button
          title="로그인하기"
          onPress={() => navigation.dispatch(StackActions.popTo('Login'))}
        />
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      {verificationToken ? (
        <>
          <NewPasswordField
            value={password}
            error={passwordError}
            onChangeText={value => {
              setPassword(value);
              setPasswordError(undefined);
            }}
          />
          <ErrorText>{formError}</ErrorText>
          <Button
            title={pending ? '바꾸는 중...' : '비밀번호 바꾸기'}
            disabled={pending}
            onPress={submit}
          />
        </>
      ) : (
        <IdentityForm
          purpose="RESET_PASSWORD"
          initialError={formError}
          onVerified={token => {
            setVerificationToken(token);
            return undefined;
          }}
        />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 24, color: colors.text },
});
