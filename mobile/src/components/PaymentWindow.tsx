import { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { type ApiError, postJson } from '../lib/api';
import { won } from '../lib/format';
import type { Order } from '../lib/types';
import { colors } from '../theme';
import { Button, Chips, ErrorText, Heading } from './ui';

const methods: [string, string][] = [
  ['card', '신용카드'],
  ['transfer', '계좌이체'],
  ['reject', '결제 실패해 보기'],
];

type Props = {
  order: Order;
  onPaid: (order: Order) => void;
  onClosed: (reason: ApiError) => void;
};

// 결제사가 보여줄 결제창을 흉내 낸다. 실제 결제사를 연결하면 이 창을 결제사의 창으로 바꾼다.
export function PaymentWindow({ order, onPaid, onClosed }: Props) {
  const [method, setMethod] = useState('card');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function pay() {
    setError(undefined);
    setPending(true);
    const result = await postJson<Order>(`/api/orders/${order.id}/pay`, {
      paymentKey: `mock-${method}-${order.orderNo}`,
    });
    setPending(false);
    if (result.ok) onPaid(result.data);
    // 결제 결과를 알 수 없으면 창을 닫지 않는다. 다시 눌러도 한 번만 결제된다.
    else if (['UNKNOWN', 'PAYMENT_IN_PROGRESS'].includes(result.error.code)) {
      setError(result.error.message);
    } else onClosed(result.error);
  }

  async function cancel() {
    if (pending) return;
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/orders/${order.id}/cancel-payment`, {});
    setPending(false);
    if (result.ok) {
      onClosed({ code: 'CANCELED', message: '결제를 취소했습니다.' });
    } else if (result.error.code === 'ALREADY_PAID') onPaid(order);
    else if (result.error.code === 'LOGIN_REQUIRED') onClosed(result.error);
    else setError(result.error.message);
  }

  return (
    // Android의 뒤로 가기도 취소로 처리한다.
    <Modal transparent animationType="fade" onRequestClose={cancel}>
      <View style={styles.back}>
        <View accessibilityViewIsModal style={styles.window}>
          <Heading>테스트 결제</Heading>
          <Text style={styles.sub}>
            연습용 결제창입니다. 실제 돈은 나가지 않습니다.
          </Text>
          <Text style={styles.amount}>{won(order.payAmount)}</Text>
          <Text style={styles.sub}>주문번호 {order.orderNo}</Text>
          <Chips
            label="결제 수단"
            role="radio"
            options={methods}
            selected={[method]}
            onPress={setMethod}
          />
          <Text style={styles.sub}>
            10분 안에 결제하지 않으면 주문이 취소됩니다.
          </Text>
          <ErrorText>{error}</ErrorText>
          <View style={styles.buttons}>
            <View style={styles.button}>
              <Button
                title="취소"
                kind="line"
                disabled={pending}
                onPress={cancel}
              />
            </View>
            <View style={styles.button}>
              <Button title="결제하기" disabled={pending} onPress={pay} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  window: {
    gap: 12,
    padding: 20,
    borderRadius: 8,
    backgroundColor: colors.background,
  },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  amount: { fontSize: 26, fontWeight: '700', color: colors.text },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 4 },
  button: { flex: 1 },
});
