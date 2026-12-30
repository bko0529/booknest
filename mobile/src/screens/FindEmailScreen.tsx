import { StackActions, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { IdentityForm } from '../components/IdentityForm';
import { Button, FormScreen, Heading } from '../components/ui';
import { postJson } from '../lib/api';
import { colors } from '../theme';

// 본인인증을 하면 가입한 아이디를 일부 가려서 보여준다 (FR-UM-04).
export function FindEmailScreen() {
  const navigation = useNavigation();
  const [maskedEmail, setMaskedEmail] = useState<string>();

  async function find(verificationToken: string) {
    const result = await postJson<{ maskedEmail: string }>(
      '/api/auth/find-email',
      { verificationToken },
    );
    if (!result.ok) return result.error.message;
    setMaskedEmail(result.data.maskedEmail);
  }

  return (
    <FormScreen>
      {maskedEmail ? (
        <>
          <Text style={styles.text}>가입한 아이디입니다.</Text>
          <Heading>{maskedEmail}</Heading>
          <Button
            title="로그인하기"
            onPress={() => navigation.dispatch(StackActions.popTo('Login'))}
          />
          <Button
            title="비밀번호 재설정"
            kind="line"
            onPress={() =>
              navigation.dispatch(StackActions.replace('ResetPassword'))
            }
          />
        </>
      ) : (
        <IdentityForm purpose="FIND_EMAIL" onVerified={find} />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, color: colors.text },
});
