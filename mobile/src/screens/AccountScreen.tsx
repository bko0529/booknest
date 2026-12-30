import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, FormScreen, Loading } from '../components/ui';
import { useSession } from '../lib/session';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

// 회원이 쓰는 기능의 입구 (FR-UM-09)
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
  if (!user) {
    return (
      <FormScreen>
        <Text style={styles.text}>로그인하면 책을 사고팔 수 있습니다.</Text>
        <Button title="로그인" onPress={() => navigation.navigate('Login')} />
        <Button
          title="회원가입"
          kind="line"
          onPress={() => navigation.navigate('Signup')}
        />
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      <Text style={styles.text}>{user.nickname}님, 반갑습니다.</Text>
      <View style={styles.menu}>
        <MenuItem
          title="주문 내역"
          onPress={() => navigation.navigate('Orders')}
        />
        <NotificationsItem key={user.id} />
        <MenuItem
          title="관심 도서"
          onPress={() => navigation.navigate('Wishlist')}
        />
        <MenuItem
          title="적립금 내역"
          onPress={() => navigation.navigate('Points')}
        />
        <MenuItem
          title="배송지 관리"
          onPress={() => navigation.navigate('Addresses')}
        />
        <MenuItem
          title="정산 계좌"
          onPress={() => navigation.navigate('SettlementAccount')}
        />
        <MenuItem
          title="계정 정보"
          onPress={() => navigation.navigate('Profile')}
        />
      </View>
      <Button
        title={pending ? '로그아웃하는 중...' : '로그아웃'}
        kind="line"
        disabled={pending}
        onPress={leave}
      />
    </FormScreen>
  );
}

// 읽지 않은 알림 수를 함께 보여준다 (FR-UM-11). 수를 받지 못해도 알림함은 열 수 있다.
function NotificationsItem() {
  const navigation = useNavigation();
  const { data, reload } = useLoad<{ unreadCount: number }>(
    '/api/notifications/unread-count',
  );
  useReturn(reload);
  const count = data?.unreadCount ?? 0;
  return (
    <MenuItem
      title={
        count > 0
          ? `알림함 (읽지 않음 ${count.toLocaleString('ko-KR')})`
          : '알림함'
      }
      onPress={() => navigation.navigate('Notifications')}
    />
  );
}

const MenuItem = ({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={title}
    onPress={onPress}
    style={({ pressed }) => [styles.item, pressed && styles.pressed]}
  >
    <Text style={styles.itemText}>{title}</Text>
    <Text style={styles.arrow}>›</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  text: { fontSize: 18, color: colors.text },
  menu: { borderTopWidth: 1, borderTopColor: colors.line },
  item: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  itemText: { fontSize: 16, color: colors.text },
  arrow: { fontSize: 22, color: colors.subText },
});
