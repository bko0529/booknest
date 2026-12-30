import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { QuantityForm } from '../components/QuantityForm';
import {
  Button,
  Checkbox,
  ErrorText,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { type ApiResult, deleteJson, patchJson } from '../lib/api';
import { bundleNote, won } from '../lib/format';
import { cartProblems, grades, productTypes } from '../lib/labels';
import type { Cart, CartItem } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const CartScreen = () => (
  <LoginRequired>
    <CartContent />
  </LoginRequired>
);

function CartContent() {
  const navigation = useNavigation();
  // 정하지 않으면 서버가 살 수 있는 상품을 모두 선택한다.
  const [selected, setSelected] = useState<number[]>();
  const path = selected
    ? `/api/cart-items?selected=${selected.join(',')}`
    : '/api/cart-items';
  const { data: cart, error, loading, reload } = useLoad<Cart>(path);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<{
    productId: number;
    message: string;
  }>();

  // 다른 화면에서 담거나 사고 돌아오면 처음처럼 다시 받는다.
  useReturn(() => {
    setSelected(undefined);
    setProblem(undefined);
    reload();
  });

  if (!cart) {
    return error ? (
      <View style={styles.content}>
        <LoadError message={error} onRetry={reload} />
      </View>
    ) : (
      <Loading />
    );
  }

  const items = cart.groups.flatMap(group => group.items);
  if (items.length === 0) {
    return (
      <View style={styles.content}>
        <Text style={styles.text}>장바구니가 비어 있습니다.</Text>
        <Button
          title="도서 검색하기"
          kind="line"
          onPress={() => navigation.navigate('Tabs', { screen: 'Search' })}
        />
      </View>
    );
  }

  const busy = loading || sending;
  const available = items.filter(item => item.status === 'AVAILABLE');
  const chosen = available.filter(item =>
    selected ? selected.includes(item.productId) : item.selected,
  );
  const chosenIds = chosen.map(item => item.productId);
  const without = (id: number) => chosenIds.filter(other => other !== id);

  // 금액은 화면에서 계산하지 않고 서버에서 다시 받는다.
  function select(next: number[]) {
    setProblem(undefined);
    if (selected?.join() === next.join()) reload();
    else setSelected(next);
  }

  async function change(
    productId: number,
    send: () => Promise<ApiResult<unknown>>,
    next: number[],
  ) {
    setProblem(undefined);
    setSending(true);
    const result = await send();
    setSending(false);
    if (result.ok) select(next);
    else setProblem({ productId, message: result.error.message });
  }

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
    >
      <Checkbox
        label={`전체 선택 (${chosen.length}/${available.length})`}
        checked={available.length > 0 && chosen.length === available.length}
        disabled={available.length === 0}
        onChange={checked =>
          select(checked ? available.map(item => item.productId) : [])
        }
      />
      {cart.groups.map(group => (
        <View key={group.sellerId ?? 'booknest'} style={styles.group}>
          <Heading>
            {group.sellerId === null
              ? '북네스트 배송'
              : `${group.sellerNickname}님 배송`}
          </Heading>
          {group.sellerId !== null && (
            <LinkText
              label={`${group.sellerNickname}님의 다른 책 보기`}
              onPress={() =>
                navigation.navigate('Seller', { id: group.sellerId! })
              }
            >
              이 판매자의 다른 책 보기
            </LinkText>
          )}
          <Text style={styles.sub}>
            {group.sellerId === null
              ? '상품 금액이 20,000원 이상이면 무료 배송입니다.'
              : '같은 판매자의 상품은 배송비를 한 번만 받습니다.'}
          </Text>
          {group.bundleDiscount !== null && (
            <Text style={styles.sub}>{bundleNote(group.bundleDiscount)}</Text>
          )}
          {group.items.map(item => (
            <Item
              key={item.productId}
              item={item}
              checked={chosen.includes(item)}
              pending={busy}
              error={
                problem?.productId === item.productId
                  ? problem.message
                  : undefined
              }
              onCheck={checked =>
                select(
                  checked
                    ? [...chosenIds, item.productId]
                    : without(item.productId),
                )
              }
              onQuantity={quantity =>
                change(
                  item.productId,
                  () =>
                    patchJson(`/api/cart-items/${item.productId}`, {
                      quantity,
                    }),
                  // 수량을 고쳐 살 수 있게 되면 함께 선택한다.
                  item.status === 'AVAILABLE'
                    ? chosenIds
                    : [...chosenIds, item.productId],
                )
              }
              onRemove={() =>
                change(
                  item.productId,
                  () => deleteJson(`/api/cart-items/${item.productId}`),
                  without(item.productId),
                )
              }
            />
          ))}
          <Text style={styles.groupTotal}>
            상품 {won(group.itemsAmount)}
            {group.discountAmount > 0 &&
              ` - 묶음 할인 ${won(group.discountAmount)}`}{' '}
            + 배송비 {won(group.shippingFee)}
          </Text>
        </View>
      ))}
      <View style={[styles.summary, busy && styles.busy]}>
        <Heading>선택한 상품 {chosen.length}종</Heading>
        <Lines
          rows={[
            ['상품 금액', won(cart.itemsAmount)],
            ...(cart.discountAmount > 0
              ? ([['묶음 할인', `-${won(cart.discountAmount)}`]] satisfies [
                  string,
                  string,
                ][])
              : []),
            ['배송비', won(cart.shippingFee)],
          ]}
          total={['합계 금액', won(cart.totalAmount)]}
        />
        <Button
          title="선택 상품 구매"
          disabled={busy || chosen.length === 0}
          onPress={() =>
            navigation.navigate('Checkout', {
              items: chosen
                .map(item => `${item.productId}:${item.quantity}`)
                .join(','),
            })
          }
        />
        {chosen.length >= 2 && (
          <Button
            title="제일 싼 조합 찾기"
            kind="line"
            disabled={busy}
            onPress={() =>
              navigation.navigate('Combination', {
                productIds: chosenIds,
                titles: [...new Set(chosen.map(item => item.title))],
              })
            }
          />
        )}
      </View>
      {error && <LoadError message={error} onRetry={reload} />}
    </ScrollView>
  );
}

type ItemProps = {
  item: CartItem;
  checked: boolean;
  pending: boolean;
  error?: string;
  onCheck: (checked: boolean) => void;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
};

function Item({
  item,
  checked,
  pending,
  error,
  onCheck,
  onQuantity,
  onRemove,
}: ItemProps) {
  const navigation = useNavigation();
  const canChangeQuantity =
    item.type === 'NEW' &&
    (item.status === 'AVAILABLE' || item.status === 'NOT_ENOUGH_STOCK');
  return (
    <View style={styles.item}>
      <Checkbox
        accessibilityLabel={`${item.title} 선택`}
        checked={checked}
        disabled={item.status !== 'AVAILABLE'}
        onChange={onCheck}
      />
      <View style={styles.cover}>
        <BookCover url={item.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text
          accessibilityRole="link"
          onPress={() => navigation.navigate('Book', { id: item.bookId })}
          style={styles.title}
        >
          {item.title}
        </Text>
        <Text style={styles.sub}>
          {productTypes[item.type]}
          {item.grade && ` · 등급 ${grades[item.grade]}`}
        </Text>
        <Text style={styles.text}>
          <Text style={styles.title}>{won(item.price * item.quantity)}</Text>
          {item.quantity > 1 && ` (${won(item.price)} × ${item.quantity}개)`}
        </Text>
        {item.offered && (
          <Text style={styles.good}>수락된 가격 제안으로 삽니다.</Text>
        )}
        {!item.offered && item.price !== item.priceWhenAdded && (
          <Text style={styles.bad}>
            가격이 바뀌었습니다. {won(item.priceWhenAdded)} → {won(item.price)}
          </Text>
        )}
        {item.status !== 'AVAILABLE' && (
          <Text style={styles.bad}>{cartProblems[item.status]}</Text>
        )}
        {canChangeQuantity && (
          <QuantityForm
            // 수량이 바뀌면 입력칸도 새 수량으로 시작한다.
            key={item.quantity}
            title={item.title}
            initial={item.quantity}
            buttonText="수량 변경"
            pending={pending}
            onSubmit={onQuantity}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.title} 삭제`}
          disabled={pending}
          onPress={onRemove}
          hitSlop={8}
          style={styles.remove}
        >
          <Text style={styles.removeText}>삭제</Text>
        </Pressable>
        <ErrorText>{error}</ErrorText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 24 },
  group: { gap: 6 },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 60 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  good: { fontSize: 14, color: colors.green },
  bad: { fontSize: 14, color: colors.red },
  remove: { alignSelf: 'flex-start', paddingVertical: 8 },
  removeText: {
    fontSize: 15,
    textDecorationLine: 'underline',
    color: colors.text,
  },
  groupTotal: {
    marginTop: 6,
    fontSize: 14,
    textAlign: 'right',
    color: colors.text,
  },
  summary: {
    gap: 14,
    padding: 16,
    borderRadius: 8,
    backgroundColor: colors.soft,
  },
  busy: { opacity: 0.6 },
});
