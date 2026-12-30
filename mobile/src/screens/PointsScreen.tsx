import { useNavigation } from '@react-navigation/native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { formatDate, won } from '../lib/format';
import { pointReasons } from '../lib/labels';
import type { PointHistory, Profile } from '../lib/types';
import { useLoad, usePages } from '../lib/use-load';
import { colors } from '../theme';

export const PointsScreen = () => (
  <LoginRequired>
    <Points />
  </LoginRequired>
);

// 보유 적립금과 쌓이고 쓴 내역을 보여준다 (FR-UM-09).
function Points() {
  const navigation = useNavigation();
  const { data: me } = useLoad<Profile>('/api/users/me');
  const pages = usePages<PointHistory>('/api/point-histories', 'histories');
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          {me && (
            <View accessible>
              <Text style={styles.sub}>보유 적립금</Text>
              <Text style={styles.balance}>{won(me.pointBalance)}</Text>
            </View>
          )}
          <Text style={styles.sub}>
            새 책과 직매입 중고는 구매확정하면 상품 금액에서 사용한 적립금을 뺀
            금액의 3%를 적립합니다.
          </Text>
        </View>
      }
      renderItem={({
        item: { reason, amount, orderId, orderNo, createdAt },
      }) => (
        <View style={styles.row}>
          <View style={styles.info}>
            <Text style={styles.reason}>{pointReasons[reason]}</Text>
            <Text style={styles.sub}>{formatDate(createdAt)}</Text>
            {orderId !== null && (
              <Text
                accessibilityRole="link"
                onPress={() => navigation.navigate('Order', { id: orderId })}
                style={styles.link}
              >
                주문번호 {orderNo}
              </Text>
            )}
          </View>
          <Text style={[styles.amount, amount > 0 && styles.plus]}>
            {amount > 0 && '+'}
            {won(amount)}
          </Text>
        </View>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="적립금 내역이 없습니다."
          more="내역 더 보기"
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 12, marginBottom: 12 },
  balance: { fontSize: 26, fontWeight: '700', color: colors.text },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  info: { flexShrink: 1, gap: 4 },
  reason: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  link: { fontSize: 14, color: colors.text, textDecorationLine: 'underline' },
  amount: { fontSize: 16, fontWeight: '700', color: colors.text },
  plus: { color: colors.green },
});
