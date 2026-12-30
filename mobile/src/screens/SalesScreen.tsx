import { useNavigation } from '@react-navigation/native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { LinkText } from '../components/ui';
import { formatDate, won } from '../lib/format';
import { grades, tradeStatuses } from '../lib/labels';
import type { Sale } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const SalesScreen = () => (
  <LoginRequired>
    <Sales />
  </LoginRequired>
);

// 판매한 상품과 배송 상태
function Sales() {
  const navigation = useNavigation();
  const pages = usePages<Sale>('/api/sales', 'sales');
  useReturn(pages.reload);
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      renderItem={({ item: sale }) => (
        <View style={styles.row}>
          <View style={styles.cover}>
            <BookCover url={sale.coverUrl} />
          </View>
          <View style={styles.info}>
            <Text style={styles.status}>{tradeStatuses[sale.status]}</Text>
            <Text style={styles.title}>{sale.title}</Text>
            <Text style={styles.price}>{won(sale.saleAmount)}</Text>
            <Text style={styles.sub}>
              등급 {grades[sale.grade]} · {formatDate(sale.orderedAt)} 주문
            </Text>
            <Text style={styles.sub}>주문번호 {sale.orderNo}</Text>
            {sale.carrier && (
              <Text style={styles.sub}>
                {sale.carrier} {sale.trackingNo}
              </Text>
            )}
            {sale.disputeId !== null && (
              <LinkText
                label={`${sale.title} 분쟁 내용 보기`}
                onPress={() => {
                  if (sale.disputeId !== null) {
                    navigation.navigate('Dispute', { id: sale.disputeId });
                  }
                }}
              >
                분쟁 내용 보기
              </LinkText>
            )}
          </View>
        </View>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="판매한 상품이 없습니다."
          more="내역 더 보기"
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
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
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
