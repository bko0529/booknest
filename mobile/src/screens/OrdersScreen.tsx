import { useNavigation } from '@react-navigation/native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { LoginRequired } from '../components/LoginRequired';
import { OrderedItemRow } from '../components/OrderedItemRow';
import { Button, LoadError, Loading } from '../components/ui';
import { formatDate, won } from '../lib/format';
import type { OrderSummary } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const OrdersScreen = () => (
  <LoginRequired>
    <Orders />
  </LoginRequired>
);

function Orders() {
  const navigation = useNavigation();
  const { items, hasMore, loading, error, reload, loadMore } =
    usePages<OrderSummary>('/api/orders', 'orders');
  // 주문 상세에서 취소하거나 구매확정한 결과를 보여준다.
  useReturn(reload);

  return (
    <FlatList
      data={items}
      keyExtractor={order => String(order.id)}
      contentContainerStyle={styles.content}
      renderItem={({ item: order }) => (
        <View style={styles.order}>
          <Text accessibilityRole="header" style={styles.date}>
            {formatDate(order.orderedAt)}
          </Text>
          <Text style={styles.sub}>주문번호 {order.orderNo}</Text>
          <View>
            {order.items.map(item => (
              <OrderedItemRow key={item.id} item={item} />
            ))}
          </View>
          <Text style={styles.amount}>결제 금액 {won(order.payAmount)}</Text>
          <Button
            title="주문 상세 보기"
            kind="line"
            onPress={() => navigation.navigate('Order', { id: order.id })}
          />
        </View>
      )}
      ListEmptyComponent={
        !loading && !error ? (
          <View style={styles.order}>
            <Text style={styles.text}>주문한 내역이 없습니다.</Text>
            <Button
              title="도서 검색하기"
              kind="line"
              onPress={() =>
                navigation.navigate('Tabs', { screen: 'Search' }, { pop: true })
              }
            />
          </View>
        ) : undefined
      }
      ListFooterComponent={
        <>
          {loading && <Loading />}
          {error && (
            <LoadError
              message={error}
              onRetry={items.length > 0 ? loadMore : reload}
            />
          )}
          {!loading && !error && hasMore && (
            <Button title="주문 더 보기" kind="line" onPress={loadMore} />
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 32 },
  order: { gap: 8 },
  date: { fontSize: 17, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
  amount: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'right',
    color: colors.text,
  },
});
