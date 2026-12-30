import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Menu, MenuItem } from '../components/Menu';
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
        <SupportMenu />
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      <Text style={styles.text}>{user.nickname}님, 반갑습니다.</Text>
      <Menu title="사기">
        <MenuItem
          title="주문 내역"
          onPress={() => navigation.navigate('Orders')}
        />
        <MenuItem
          title="관심 도서"
          onPress={() => navigation.navigate('Wishlist')}
        />
      </Menu>
      <Menu title="팔기">
        <MenuItem
          title="팔 때 가격 비교"
          onPress={() => navigation.navigate('SellCompare')}
        />
        <MenuItem
          title="북네스트에 팔기"
          onPress={() => navigation.navigate('BuybackRequest')}
        />
        <MenuItem
          title="매입 신청 내역"
          onPress={() => navigation.navigate('Buybacks')}
        />
        <MenuItem
          title="내 상점"
          onPress={() => navigation.navigate('MyShop')}
        />
      </Menu>
      <Menu title="읽기">
        <MenuItem
          title="내 책장"
          onPress={() => navigation.navigate('Bookshelf')}
        />
      </Menu>
      <Menu title="내 정보">
        <NotificationsItem key={user.id} />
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
      </Menu>
      <SupportMenu />
      <Button
        title={pending ? '로그아웃하는 중...' : '로그아웃'}
        kind="line"
        disabled={pending}
        onPress={leave}
      />
    </FormScreen>
  );
}

// 자주 묻는 질문은 로그인하지 않아도 볼 수 있다 (FR-CS-01).
function SupportMenu() {
  const navigation = useNavigation();
  return (
    <Menu title="도움">
      <MenuItem
        title="고객센터"
        onPress={() => navigation.navigate('Support')}
      />
    </Menu>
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

const styles = StyleSheet.create({
  text: { fontSize: 18, color: colors.text },
});
