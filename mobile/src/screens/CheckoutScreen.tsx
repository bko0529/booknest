import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import {
  type Delivery,
  DeliverySection,
  fillDelivery,
} from '../components/DeliverySection';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { PaymentWindow } from '../components/PaymentWindow';
import {
  Button,
  ErrorText,
  Field,
  Heading,
  LoadError,
  Loading,
} from '../components/ui';
import { postJson, toQuery } from '../lib/api';
import { bundleNote, won } from '../lib/format';
import { grades, productTypes } from '../lib/labels';
import type { Address, Order, OrderPreview } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

// 살 상품의 번호와 수량. 예: "12:2,15:1"
type Props = StaticScreenProps<{ items: string }>;

export const CheckoutScreen = ({ route }: Props) => (
  <LoginRequired>
    <Checkout items={route.params.items} />
  </LoginRequired>
);

function Checkout({ items }: { items: string }) {
  // 쓸 수 있는 금액인지와 결제 금액은 서버가 계산한다. 쓸 수 없으면 앞서 적용한 금액을 그대로 둔다.
  const [point, setPoint] = useState('0');
  const preview = useLoad<OrderPreview>(
    `/api/order-previews?${toQuery([
      ['items', items],
      ['point', point],
    ])}`,
  );
  const addresses = useLoad<{ addresses: Address[] }>('/api/addresses');

  if (!preview.data || !addresses.data) {
    const error = preview.error ?? addresses.error;
    return error ? (
      <View style={styles.content}>
        <LoadError
          message={error}
          onRetry={() => {
            preview.reload();
            addresses.reload();
          }}
        />
      </View>
    ) : (
      <Loading />
    );
  }
  return (
    <CheckoutForm
      preview={preview.data}
      pointError={preview.error}
      calculating={preview.loading}
      onPoint={next => (next === point ? preview.reload() : setPoint(next))}
      addresses={addresses.data.addresses}
    />
  );
}

type FormProps = {
  preview: OrderPreview;
  pointError?: string;
  calculating: boolean;
  onPoint: (point: string) => void;
  addresses: Address[];
};

function CheckoutForm({
  preview,
  pointError,
  calculating,
  onPoint,
  addresses,
}: FormProps) {
  const navigation = useNavigation();
  // 기본 배송지가 없으면 회원이 직접 고른다.
  const [delivery, setDelivery] = useState<Delivery>({
    ...fillDelivery(addresses.find(address => address.isDefault)),
    deliveryMessage: '',
  });
  const [pointText, setPointText] = useState('');
  const [order, setOrder] = useState<Order>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  // 결제를 마치면 뒤로 가도 구매 화면이 다시 나오지 않게 바꿔 넣는다.
  function finish({ id }: Order) {
    setOrder(undefined);
    navigation.dispatch(StackActions.replace('OrderComplete', { id }));
  }

  // 결제 대기 주문을 만들고 결제창을 연다. 금액은 서버가 다시 계산한다 (FR-OR-09).
  async function start() {
    if (delivery.addressId === undefined) {
      return setError('배송지를 선택해 주세요.');
    }
    setError(undefined);
    setPending(true);
    const result = await postJson<Order>('/api/orders', {
      ...delivery,
      items: preview.groups
        .flatMap(group => group.items)
        .map(({ productId, quantity }) => ({ productId, quantity })),
      point: preview.pointUsed,
    });
    setPending(false);
    if (!result.ok) setError(result.error.message);
    // 적립금으로 모두 냈으면 결제창 없이 끝난다.
    else if (result.data.status === 'PAID') finish(result.data);
    else setOrder(result.data);
  }

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
    >
      <View style={styles.section}>
        <Heading>주문 상품</Heading>
        {preview.groups.map(group => (
          <View key={group.sellerId ?? 'booknest'} style={styles.group}>
            <Text style={styles.title}>
              {group.sellerId === null
                ? '북네스트 배송'
                : `${group.sellerNickname}님 배송`}{' '}
              (배송비 {won(group.shippingFee)})
            </Text>
            {group.items.map(item => (
              <View key={item.productId} style={styles.item}>
                <View style={styles.cover}>
                  <BookCover url={item.coverUrl} />
                </View>
                <View style={styles.info}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.sub}>
                    {productTypes[item.type]}
                    {item.grade && ` · 등급 ${grades[item.grade]}`} ·{' '}
                    {item.quantity}개
                  </Text>
                  {item.offered && (
                    <Text style={styles.good}>
                      수락된 가격 제안으로 삽니다.
                    </Text>
                  )}
                </View>
                <Text style={styles.title}>
                  {won(item.price * item.quantity)}
                </Text>
              </View>
            ))}
            {group.discountAmount > 0 ? (
              <Text style={styles.good}>
                2권 이상 묶음 할인 -{won(group.discountAmount)}
              </Text>
            ) : (
              group.bundleDiscount !== null && (
                <Text style={styles.sub}>
                  {bundleNote(group.bundleDiscount)}
                </Text>
              )
            )}
          </View>
        ))}
      </View>

      <DeliverySection
        initialAddresses={addresses}
        delivery={delivery}
        onChange={changes => setDelivery(before => ({ ...before, ...changes }))}
      />

      <View style={styles.section}>
        <Heading>적립금</Heading>
        <Field
          label={`사용할 적립금 (보유 ${won(preview.pointBalance)})`}
          value={pointText}
          error={pointError}
          onChangeText={setPointText}
          keyboardType="number-pad"
          maxLength={11}
        />
        <Text style={styles.sub}>
          1,000원 이상부터 100원 단위로 쓸 수 있습니다. 배송비에는 쓸 수
          없습니다.
        </Text>
        <Button
          title="적립금 적용"
          kind="line"
          disabled={calculating}
          // 빈칸은 쓰지 않는 것으로 본다. 1,000처럼 쉼표를 넣어도 된다.
          onPress={() => {
            Keyboard.dismiss();
            onPoint(pointText.replace(/[\s,]/g, '') || '0');
          }}
        />
      </View>

      <View style={styles.summary}>
        <Heading>결제 금액</Heading>
        <Lines
          rows={[
            ['상품 금액', won(preview.itemsAmount)],
            ['묶음 할인', minus(preview.discountAmount)],
            ['배송비', won(preview.shippingFee)],
            ['적립금 사용', minus(preview.pointUsed)],
          ]}
          total={['최종 결제 금액', won(preview.payAmount)]}
        />
        <ErrorText>{error}</ErrorText>
        <Button
          title={`${won(preview.payAmount)} 결제하기`}
          disabled={pending || calculating}
          onPress={start}
        />
      </View>
      {order && (
        <PaymentWindow
          order={order}
          onPaid={finish}
          onClosed={reason => {
            setOrder(undefined);
            setError(reason.message);
          }}
        />
      )}
    </ScrollView>
  );
}

const minus = (amount: number) => (amount > 0 ? `-${won(amount)}` : won(0));

const styles = StyleSheet.create({
  content: { padding: 20, gap: 32 },
  section: { gap: 12 },
  group: { gap: 8 },
  item: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 56 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  good: { fontSize: 14, color: colors.green },
  summary: {
    gap: 14,
    padding: 16,
    borderRadius: 8,
    backgroundColor: colors.soft,
  },
});
