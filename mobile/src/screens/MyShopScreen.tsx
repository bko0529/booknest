import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { Menu, MenuItem } from '../components/Menu';
import { Button, ErrorText, Heading, LinkText } from '../components/ui';
import { deleteJson } from '../lib/api';
import { formatDate, won } from '../lib/format';
import { grades, tradeStatuses } from '../lib/labels';
import type { ListedProduct } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const MyShopScreen = () => (
  <LoginRequired>
    <MyShop />
  </LoginRequired>
);

// 내가 파는 상품을 보고 등록, 수정, 삭제한다 (FR-MK-01, FR-MK-02).
function MyShop() {
  const navigation = useNavigation();
  const pages = usePages<ListedProduct>('/api/member-products', 'products');
  useReturn(pages.reload);
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          <Button
            title="판매 등록"
            onPress={() => navigation.navigate('NewProduct')}
          />
          <Menu>
            <MenuItem
              title="여러 권 판매 준비"
              onPress={() => navigation.navigate('Drafts')}
            />
            <MenuItem
              title="발송할 주문"
              onPress={() => navigation.navigate('ShopOrders')}
            />
            <MenuItem
              title="받은 가격 제안"
              onPress={() => navigation.navigate('Offers')}
            />
            <MenuItem
              title="묶음 할인"
              onPress={() => navigation.navigate('BundleDiscount')}
            />
            <MenuItem
              title="판매 내역"
              onPress={() => navigation.navigate('Sales')}
            />
            <MenuItem
              title="정산 내역"
              onPress={() => navigation.navigate('Settlements')}
            />
          </Menu>
          <Heading>판매 상품</Heading>
          <Text style={styles.sub}>
            판매 중인 상품만 수정하거나 삭제할 수 있습니다. 구매자가 결제를
            시작하면 바꿀 수 없습니다.
          </Text>
        </View>
      }
      renderItem={({ item }) => (
        <ProductRow product={item} onRemoved={pages.reload} />
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="등록한 상품이 없습니다. 다 읽은 책을 판매해 보세요."
          more="상품 더 보기"
        />
      }
    />
  );
}

type RowProps = { product: ListedProduct; onRemoved: () => void };

function ProductRow({ product, onRemoved }: RowProps) {
  const navigation = useNavigation();
  const { id, title, status } = product;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const ask = () =>
    Alert.alert(
      '상품을 삭제할까요?',
      `「${title}」\n사진도 함께 지워지고 되돌릴 수 없습니다.`,
      [
        { text: '아니요', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: remove },
      ],
    );

  async function remove() {
    setError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/member-products/${id}`);
    setPending(false);
    if (!result.ok) setError(result.error.message);
    // 그사이 상태가 바뀌었을 수 있으므로 실패해도 목록을 새로 받는다.
    onRemoved();
  }

  return (
    <View style={styles.row}>
      <View style={styles.cover}>
        <BookCover url={product.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text style={styles.status}>{tradeStatuses[status]}</Text>
        <Text
          accessibilityRole="link"
          onPress={() => navigation.navigate('Book', { id: product.bookId })}
          style={styles.title}
        >
          {title}
        </Text>
        <Text style={styles.sub}>
          등급 {grades[product.grade]} · {formatDate(product.createdAt)} 등록
        </Text>
        <Text style={styles.price}>
          {won(product.price)}{' '}
          <Text style={styles.sub}>
            {product.shippingFee > 0
              ? `배송비 ${won(product.shippingFee)}`
              : '무료 배송'}
          </Text>
        </Text>
        {product.questionCount > 0 && status !== 'HIDDEN' && (
          <View style={styles.offers}>
            <LinkText
              label={`${title} 질문 보기`}
              onPress={() =>
                navigation.navigate('Questions', { productId: id })
              }
            >
              {`질문 ${product.questionCount}개${
                product.waitingQuestionCount > 0
                  ? ` (답변 대기 ${product.waitingQuestionCount}개)`
                  : ''
              }`}
            </LinkText>
          </View>
        )}
        {status === 'ON_SALE' && product.waitingOfferCount > 0 && (
          <View style={styles.offers}>
            <LinkText
              label={`${title} 가격 제안 보기`}
              onPress={() => navigation.navigate('Offers')}
            >
              {`답을 기다리는 가격 제안 ${product.waitingOfferCount}개`}
            </LinkText>
          </View>
        )}
        {status === 'HIDDEN' && (
          <Text style={styles.warning}>
            관리자가 숨긴 상품입니다. 삭제만 할 수 있습니다.
            {product.hiddenReason && ` 사유: ${product.hiddenReason}`}
          </Text>
        )}
        {(status === 'ON_SALE' || status === 'HIDDEN') && (
          <View style={styles.actions}>
            {status === 'ON_SALE' && (
              <LinkText
                label={`${title} 수정`}
                onPress={() => navigation.navigate('EditProduct', { id })}
              >
                수정
              </LinkText>
            )}
            <LinkText label={`${title} 삭제`} disabled={pending} onPress={ask}>
              삭제
            </LinkText>
          </View>
        )}
        <ErrorText>{error}</ErrorText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 16, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  status: { fontSize: 14, fontWeight: '600', color: colors.green },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: colors.subText,
  },
  warning: { fontSize: 14, lineHeight: 20, color: colors.red },
  offers: { marginVertical: 8 },
  actions: { flexDirection: 'row', gap: 24, marginTop: 6 },
});
