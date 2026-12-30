import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  ErrorText,
  Heading,
  LoadError,
  Loading,
} from '../components/ui';
import { postJson } from '../lib/api';
import { won } from '../lib/format';
import type { CancelPreview } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ itemId: number }>;

export const CancelItemScreen = ({ route }: Props) => (
  <LoginRequired>
    <CancelItem itemId={route.params.itemId} />
  </LoginRequired>
);

// 취소하기 전에 돌려받을 금액을 보여준다.
function CancelItem({ itemId }: { itemId: number }) {
  const navigation = useNavigation();
  const {
    data: preview,
    error: loadError,
    reload,
  } = useLoad<CancelPreview>(`/api/order-items/${itemId}/cancel-preview`);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function cancel() {
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/order-items/${itemId}/cancel`, {});
    setPending(false);
    if (result.ok) navigation.goBack();
    else setError(result.error.message);
  }

  if (!preview) {
    return loadError ? (
      <View style={styles.content}>
        <LoadError message={loadError} onRetry={reload} />
      </View>
    ) : (
      <Loading />
    );
  }
  const { discountDeduction, shippingRefund, shippingDeduction } = preview;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>{preview.title}</Text>
        <Text style={styles.sub}>
          {preview.quantity}개
          {preview.quantity > 1 && ' (수량 전체를 함께 취소합니다)'}
        </Text>
      </View>
      <Heading>환불 금액</Heading>
      <Lines
        rows={[
          ['상품 금액', won(preview.itemsAmount)],
          ...only(discountDeduction, '뺄 묶음 할인', '-'),
          ...only(shippingRefund, '돌려받을 배송비', '+'),
          [
            '뺄 배송비',
            shippingDeduction > 0 ? `-${won(shippingDeduction)}` : won(0),
          ],
          ['적립금으로 돌려받을 금액', won(preview.refundPoint)],
        ]}
        total={['결제 수단으로 환불', won(preview.refundAmount)]}
      />
      {discountDeduction > 0 && (
        <Text style={styles.sub}>
          남은 상품이 묶음 할인 조건에 맞지 않아 할인받은 금액을 뺍니다.
        </Text>
      )}
      {shippingDeduction > 0 && (
        <Text style={styles.sub}>
          남은 상품이 20,000원 미만이 되어 무료였던 배송비를 뺍니다.
        </Text>
      )}
      <ErrorText>{error}</ErrorText>
      <Button
        title={pending ? '취소하는 중...' : '구매 취소하기'}
        disabled={pending}
        onPress={cancel}
      />
      <Button title="돌아가기" kind="line" onPress={navigation.goBack} />
    </ScrollView>
  );
}

// 금액이 있을 때만 보여줄 줄
const only = (amount: number, name: string, sign: string): [string, string][] =>
  amount > 0 ? [[name, `${sign}${won(amount)}`]] : [];

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
