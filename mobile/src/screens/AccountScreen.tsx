import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Loading } from '../components/ui';
import { useSession } from '../lib/session';
import { colors } from '../theme';

export function AccountScreen() {
  const navigation = useNavigation();
  const { user, ready, logout } = useSession();
  const [pending, setPending] = useState(false);

  // 로그아웃하면 초기 화면으로 보낸다 (FR-UM-03).
  async function leave() {
    setPending(true);
    await logout();
    setPending(false);
    navigation.navigate('Tabs', { screen: 'Home' });
  }

  if (!ready) return <Loading />;
  return (
    <View style={styles.content}>
      {user ? (
        <>
          <Text style={styles.text}>{user.nickname}님, 반갑습니다.</Text>
          <Button
            title={pending ? '로그아웃하는 중...' : '로그아웃'}
            kind="line"
            disabled={pending}
            onPress={leave}
          />
        </>
      ) : (
        <>
          <Text style={styles.text}>로그인하면 책을 사고팔 수 있습니다.</Text>
          <Button title="로그인" onPress={() => navigation.navigate('Login')} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  text: { fontSize: 18, color: colors.text },
});
