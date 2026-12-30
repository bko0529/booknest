import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { StyleSheet, Text, View } from 'react-native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { Button, Heading, LoadError, Loading } from '../components/ui';
import { won } from '../lib/format';
import type { OrderDetail } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;

export const OrderCompleteScreen = ({ route }: Props) => (
  <LoginRequired>
    <OrderComplete id={route.params.id} />
  </LoginRequired>
);

function OrderComplete({ id }: { id: number }) {
  const navigation = useNavigation();
  const {
    data: order,
    error,
    reload,
  } = useLoad<OrderDetail>(`/api/orders/${id}`);
  return (
    <View style={styles.content}>
      <Heading>주문이 완료되었습니다</Heading>
      <Text style={styles.text}>상품을 준비해 보내 드리겠습니다.</Text>
      {order ? (
        <Lines
          rows={[
            ['주문번호', order.orderNo],
            ['결제 금액', won(order.payAmount)],
            ['결제 수단', order.paymentMethod],
          ]}
        />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Loading />
      )}
      <Button
        title="주문 상세 보기"
        onPress={() =>
          navigation.dispatch(StackActions.replace('Order', { id }))
        }
      />
      <Button
        title="다른 책 보기"
        kind="line"
        onPress={() =>
          navigation.navigate('Tabs', { screen: 'Search' }, { pop: true })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  text: { fontSize: 16, color: colors.text },
});
