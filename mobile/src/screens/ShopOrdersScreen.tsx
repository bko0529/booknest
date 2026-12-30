import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import {
  checkTracking,
  noTracking,
  type TrackingErrors,
  TrackingFields,
} from '../components/TrackingFields';
import { Button, ErrorText } from '../components/ui';
import { postJson } from '../lib/api';
import { formatDate, formatPhone } from '../lib/format';
import { grades } from '../lib/labels';
import type { WaitingDelivery } from '../lib/types';
import { useLoad, usePages } from '../lib/use-load';
import { colors } from '../theme';

export const ShopOrdersScreen = () => (
  <LoginRequired>
    <ShopOrders />
  </LoginRequired>
);

// 내가 판 상품 중 발송할 주문 (FR-MK-03, FR-MK-04)
function ShopOrders() {
  const pages = usePages<WaitingDelivery>('/api/deliveries', 'deliveries');
  const carriers = useLoad<{ carriers: string[] }>('/api/carriers');
  const [notice, setNotice] = useState<string>();
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.sub}>
            주문일로부터 영업일 3일 안에 발송해 주세요. 기한이 지나면 주문이
            자동으로 취소되고 미발송 경고를 받습니다. 경고가 3회 쌓이면 30일
            동안 새로 판매 등록할 수 없습니다.
          </Text>
          {notice && (
            <Text accessibilityLiveRegion="polite" style={styles.notice}>
              {notice}
            </Text>
          )}
          {carriers.error && <ErrorText>{carriers.error}</ErrorText>}
          {pages.total > 0 && (
            <Text style={styles.text}>
              발송할 주문 {pages.total.toLocaleString('ko-KR')}건 (기한이 먼저인
              순서)
            </Text>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <DeliveryCard
          // 취소된 상품이 빠지면 새로 그린다.
          key={item.items.map(({ id }) => id).join()}
          delivery={item}
          carriers={carriers.data?.carriers ?? []}
          onChanged={message => {
            setNotice(message);
            pages.reload();
          }}
        />
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="발송할 주문이 없습니다."
          more="주문 더 보기"
        />
      }
    />
  );
}

type CardProps = {
  delivery: WaitingDelivery;
  carriers: string[];
  onChanged: (message?: string) => void;
};

function DeliveryCard({ delivery, carriers, onChanged }: CardProps) {
  const { id, orderNo, shipDeadline } = delivery;
  const [tracking, setTracking] = useState(noTracking);
  const [errors, setErrors] = useState<TrackingErrors & { form?: string }>({});
  const [pending, setPending] = useState(false);

  async function ship() {
    const found = checkTracking(tracking);
    setErrors(found ?? {});
    if (found) return;
    setPending(true);
    const result = await postJson(`/api/deliveries/${id}/ship`, {
      ...tracking,
      itemIds: delivery.items.map(item => item.id),
    });
    setPending(false);
    if (result.ok) {
      const { carrier, trackingNo } = tracking;
      return onChanged(
        `주문번호 ${orderNo}의 발송 처리를 마쳤습니다. (${carrier} ${trackingNo.trim()})`,
      );
    }
    setErrors({ form: result.error.message });
    // 취소된 상품을 목록에서 빼고 다시 보여준다.
    if (result.error.code === 'ITEMS_CHANGED') onChanged(result.error.message);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>주문번호 {orderNo}</Text>
      {shipDeadline && (
        <Text style={styles.deadline}>{formatDate(shipDeadline)}까지 발송</Text>
      )}
      <Text style={styles.sub}>주문일 {formatDate(delivery.orderedAt)}</Text>
      {delivery.items.map(item => (
        <Text key={item.id} style={styles.text}>
          {item.title} ({item.grade && `등급 ${grades[item.grade]}, `}
          {item.quantity}개)
        </Text>
      ))}
      <View style={styles.address}>
        <Text style={styles.text}>
          {delivery.recipient} · {formatPhone(delivery.phone)}
        </Text>
        <Text style={styles.text}>
          ({delivery.zipcode}) {delivery.address}
        </Text>
        {delivery.deliveryMessage && (
          <Text style={styles.text}>요청사항: {delivery.deliveryMessage}</Text>
        )}
      </View>
      <TrackingFields
        carriers={carriers}
        value={tracking}
        errors={errors}
        onChange={(name, value) => {
          setTracking(before => ({ ...before, [name]: value }));
          setErrors(before => ({ ...before, [name]: undefined }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '처리하는 중...' : '발송 처리'}
        label={`주문번호 ${orderNo} 발송 처리`}
        disabled={pending}
        onPress={ship}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 12, marginBottom: 12 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  notice: {
    padding: 12,
    borderRadius: 6,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    backgroundColor: colors.greenSoft,
  },
  card: {
    gap: 10,
    marginBottom: 16,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  deadline: { fontSize: 15, fontWeight: '700', color: colors.green },
  address: { padding: 12, borderRadius: 6, backgroundColor: colors.soft },
});
