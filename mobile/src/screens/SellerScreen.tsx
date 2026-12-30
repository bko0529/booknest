import type { StaticScreenProps } from '@react-navigation/native';
import {
  FlatList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BookItem } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import { Heading } from '../components/ui';
import { bundleNote, won } from '../lib/format';
import { grades } from '../lib/labels';
import type { Seller, SellerProduct } from '../lib/types';
import { usePages } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;

// 한 판매자의 책을 모아 본다. 로그인하지 않아도 볼 수 있다 (FR-SC-09).
export function SellerScreen({ route }: Props) {
  const pages = usePages<SellerProduct, Seller>(
    `/api/sellers/${route.params.id}`,
    'products',
  );
  const { data: seller, items, total } = pages;
  const { width } = useWindowDimensions();
  const itemWidth = (width - 20 * 2 - 14) / 2;
  return (
    <FlatList
      data={items}
      keyExtractor={({ id }) => String(id)}
      numColumns={2}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        seller && (
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              {seller.nickname}님의 책
            </Text>
            <Text style={styles.text}>
              {seller.rating === null
                ? '아직 판매자 평점이 없습니다.'
                : `판매자 평점 ${seller.rating.toFixed(1)} / 5`}
            </Text>
            <View style={styles.notes}>
              <Text style={styles.text}>
                이 판매자의 책을 함께 구매하면 배송비를 한 번만 받습니다.
              </Text>
              {seller.bundleDiscount !== null && (
                <Text style={styles.text}>
                  {bundleNote(seller.bundleDiscount)}
                </Text>
              )}
            </View>
            <Heading>판매 중인 책 {total.toLocaleString('ko-KR')}권</Heading>
          </View>
        )
      }
      renderItem={({ item }) => (
        <BookItem
          bookId={item.bookId}
          title={item.title}
          coverUrl={item.coverUrl}
          style={{ width: itemWidth }}
        >
          <Text style={styles.sub}>등급 {grades[item.grade]}</Text>
          <Text style={styles.price}>{won(item.price)}</Text>
          <Text style={styles.sub}>
            {item.shippingFee > 0
              ? `배송비 ${won(item.shippingFee)}`
              : '무료 배송'}
          </Text>
        </BookItem>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="지금 판매 중인 책이 없습니다."
          more="책 더 보기"
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 24 },
  row: { gap: 14 },
  header: { gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  notes: {
    gap: 6,
    padding: 14,
    borderRadius: 8,
    backgroundColor: colors.greenSoft,
  },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: { fontSize: 13, color: colors.subText },
});
