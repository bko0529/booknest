import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { type ReactNode, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { OrderedItemRow } from '../components/OrderedItemRow';
import {
  Button,
  Chips,
  ErrorText,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { postJson } from '../lib/api';
import { formatDate, formatPhone, won } from '../lib/format';
import { returnStatuses } from '../lib/labels';
import type { OrderDetail } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;
type Group = OrderDetail['groups'][number];
type Item = Group['items'][number];

export const OrderScreen = ({ route }: Props) => (
  <LoginRequired>
    <Order id={route.params.id} />
  </LoginRequired>
);

function Order({ id }: { id: number }) {
  const {
    data: order,
    error,
    reload,
  } = useLoad<OrderDetail>(`/api/orders/${id}`);
  // 구매 취소 화면에서 돌아오면 바뀐 상태를 보여준다.
  useReturn(reload);
  if (!order) {
    return error ? (
      <View style={styles.content}>
        <LoadError message={error} onRetry={reload} />
      </View>
    ) : (
      <Loading />
    );
  }
  const canceled = order.groups
    .flatMap(group => group.items)
    .filter(item => item.refundAmount !== null);
  const sum = (name: 'refundAmount' | 'refundPoint') =>
    canceled.reduce((total, item) => total + (item[name] ?? 0), 0);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {error && <LoadError message={error} onRetry={reload} />}
      <Section title="주문 정보">
        <Lines
          rows={[
            ['주문일', formatDate(order.orderedAt)],
            ['주문번호', order.orderNo],
          ]}
        />
      </Section>
      <Section title="주문 상품">
        {order.groups.map(group => (
          <Delivery
            key={group.sellerId ?? 'booknest'}
            orderId={order.id}
            group={group}
            onChanged={reload}
          />
        ))}
      </Section>
      <Section title="배송지">
        <Lines
          rows={[
            ['수령인', order.recipient],
            ['연락처', formatPhone(order.phone)],
            ['주소', `(${order.zipcode}) ${order.address}`],
            ['배송 요청사항', order.deliveryMessage ?? '없음'],
          ]}
        />
      </Section>
      <Section title="결제 정보">
        <Lines
          rows={[
            ['상품 금액', won(order.itemsAmount)],
            ...only(order.discountAmount > 0, [
              ['묶음 할인', `-${won(order.discountAmount)}`],
            ]),
            ['배송비', won(order.shippingFee)],
            [
              '적립금 사용',
              order.pointUsed > 0 ? `-${won(order.pointUsed)}` : won(0),
            ],
            ['결제 금액', won(order.payAmount)],
            ['결제 수단', order.paymentMethod],
            ...only(canceled.length > 0, [
              ['환불한 금액', won(sum('refundAmount'))],
              ['돌려받은 적립금', won(sum('refundPoint'))],
            ]),
          ]}
        />
      </Section>
    </ScrollView>
  );
}

// 조건에 맞을 때만 보여줄 줄
const only = (condition: boolean, rows: [string, string][]) =>
  condition ? rows : [];

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <View style={styles.section}>
    <Heading>{title}</Heading>
    {children}
  </View>
);

type DeliveryProps = { orderId: number; group: Group; onChanged: () => void };

// 보내는 사람마다 나눈 배송 하나
function Delivery({ orderId, group, onChanged }: DeliveryProps) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>
        {group.sellerId === null
          ? '북네스트 배송'
          : `${group.sellerNickname}님 배송`}{' '}
        (배송비 {won(group.shippingFee)}
        {group.discountAmount > 0 &&
          `, 묶음 할인 -${won(group.discountAmount)}`}
        )
      </Text>
      {group.trackingNo && (
        <Text style={styles.text}>
          송장번호 {group.carrier} {group.trackingNo}
        </Text>
      )}
      {group.items.map(item => (
        <OrderedItemRow key={item.id} item={item}>
          <ItemDetail item={item} onChanged={onChanged} />
        </OrderedItemRow>
      ))}
      {group.sellerRating !== null && (
        <Text style={styles.text}>
          판매자 평점 {group.sellerRating}점을 남겼습니다.
        </Text>
      )}
      {group.canRateSeller && group.sellerId !== null && (
        <SellerRatingForm
          orderId={orderId}
          sellerId={group.sellerId}
          nickname={group.sellerNickname ?? ''}
          onRated={onChanged}
        />
      )}
    </View>
  );
}

type ItemProps = { item: Item; onChanged: () => void };

function ItemDetail({ item, onChanged }: ItemProps) {
  const navigation = useNavigation();
  const { id: itemId, disputeId } = item;
  const confirmed = item.status === 'CONFIRMED';
  return (
    <>
      {item.ownerNote && (
        <Text style={styles.note}>전 주인의 한 줄: {item.ownerNote}</Text>
      )}
      {item.refundAmount !== null && (
        <Text style={styles.sub}>
          환불 {won(item.refundAmount)}, 돌려받은 적립금{' '}
          {won(item.refundPoint ?? 0)}
        </Text>
      )}
      {item.returnStatus && (
        <Text style={styles.sub}>
          반품 처리 상태: {returnStatuses[item.returnStatus]}
          {item.rejectReason && ` (사유: ${item.rejectReason})`}
        </Text>
      )}
      {confirmed && item.earnedPoint > 0 && (
        <Text style={styles.sub}>받은 적립금 {won(item.earnedPoint)}</Text>
      )}
      {item.canConfirm && <ConfirmButton item={item} onConfirmed={onChanged} />}
      <View style={styles.links}>
        {(item.status === 'READY' || item.status === 'PREPARING') && (
          <LinkText
            label={`${item.title} 구매 취소`}
            onPress={() => navigation.navigate('CancelItem', { itemId })}
          >
            구매 취소
          </LinkText>
        )}
        {item.canReturn && (
          <LinkText
            label={`${item.title} 반품 요청`}
            onPress={() => navigation.navigate('ReturnItem', { itemId })}
          >
            반품 요청
          </LinkText>
        )}
        {item.canDispute && (
          <LinkText
            label={`${item.title} 분쟁 신고`}
            onPress={() => navigation.navigate('DisputeItem', { itemId })}
          >
            분쟁 신고
          </LinkText>
        )}
        {disputeId !== null && (
          <LinkText
            label={`${item.title} 분쟁 내용 보기`}
            onPress={() => navigation.navigate('Dispute', { id: disputeId })}
          >
            분쟁 내용 보기
          </LinkText>
        )}
        {confirmed && (
          <LinkText
            label={`${item.title} 리뷰`}
            onPress={() => navigation.navigate('Book', { id: item.bookId })}
          >
            리뷰
          </LinkText>
        )}
      </View>
    </>
  );
}

function ConfirmButton({
  item,
  onConfirmed,
}: {
  item: Item;
  onConfirmed: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const ask = () =>
    Alert.alert(
      '구매확정할까요?',
      `${item.title}\n확정하면 반품이나 분쟁 신고를 할 수 없습니다.`,
      [
        { text: '아니요', style: 'cancel' },
        { text: '구매확정', onPress: confirm },
      ],
    );

  async function confirm() {
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/order-items/${item.id}/confirm`, {});
    setPending(false);
    if (result.ok) onConfirmed();
    else setError(result.error.message);
  }

  return (
    <View style={styles.action}>
      <Button
        title={pending ? '확정하는 중...' : '구매확정'}
        disabled={pending}
        onPress={ask}
      />
      {item.earnedPoint > 0 && (
        <Text style={styles.sub}>
          확정하면 적립금 {won(item.earnedPoint)}을 받습니다.
        </Text>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const ratings: [string, string][] = [1, 2, 3, 4, 5].map(value => [
  String(value),
  `${value}점`,
]);

type RatingProps = {
  orderId: number;
  sellerId: number;
  nickname: string;
  onRated: () => void;
};

// 한 주문에서 판매자마다 한 번만 남길 수 있다.
function SellerRatingForm({
  orderId,
  sellerId,
  nickname,
  onRated,
}: RatingProps) {
  const [rating, setRating] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit() {
    if (!rating) return setError('평점을 선택해 주세요.');
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/orders/${orderId}/seller-ratings`, {
      sellerId,
      rating: Number(rating),
    });
    setPending(false);
    if (result.ok) onRated();
    else setError(result.error.message);
  }

  return (
    <View style={styles.rating}>
      <Chips
        label={`${nickname}님과의 거래는 어땠나요?`}
        role="radio"
        options={ratings}
        selected={rating ? [rating] : []}
        onPress={value => {
          setRating(value);
          setError(undefined);
        }}
      />
      <Text style={styles.sub}>
        평점은 한 번만 남길 수 있고, 남긴 뒤에는 바꿀 수 없습니다.
      </Text>
      <ErrorText>{error}</ErrorText>
      <Button
        title={pending ? '남기는 중...' : '판매자 평점 남기기'}
        disabled={pending}
        onPress={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 32 },
  section: { gap: 12 },
  group: { gap: 10, marginBottom: 12 },
  groupTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  note: { fontSize: 14, lineHeight: 20, color: colors.green },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 4 },
  action: { gap: 6, marginTop: 4 },
  rating: {
    gap: 12,
    padding: 14,
    borderRadius: 8,
    backgroundColor: colors.soft,
  },
});
