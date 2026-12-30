import { useNavigation } from '@react-navigation/native';
import { Fragment, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '../lib/session';
import { colors } from '../theme';
import { Button, Loading } from './ui';

// 로그인해야 볼 수 있는 화면을 감싼다. 보는 중에 로그인이 만료돼도 로그인 버튼을 보여준다.
export function LoginRequired({ children }: { children: ReactNode }) {
  const navigation = useNavigation();
  const { user, ready } = useSession();
  if (!ready) return <Loading />;
  if (!user) {
    return (
      <View style={styles.box}>
        <Text style={styles.text}>로그인이 필요합니다.</Text>
        <Button title="로그인" onPress={() => navigation.navigate('Login')} />
      </View>
    );
  }
  // 다른 회원으로 로그인하면 화면을 새로 시작한다.
  return <Fragment key={user.id}>{children}</Fragment>;
}

const styles = StyleSheet.create({
  box: { padding: 20, gap: 16 },
  text: { fontSize: 16, color: colors.text },
});
