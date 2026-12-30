import { useNavigation } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { won } from '../lib/format';
import { grades, orderStatuses, productTypes } from '../lib/labels';
import type { OrderedItem } from '../lib/types';
import { colors } from '../theme';
import { BookCover } from './books';

type Props = { item: OrderedItem; children?: ReactNode };

// 주문한 상품 한 줄. 가격은 주문할 때의 가격이다. children에는 상품 아래에 보여줄 내용을 넣는다.
export function OrderedItemRow({ item, children }: Props) {
  const navigation = useNavigation();
  return (
    <View style={styles.item}>
      <View style={styles.cover}>
        <BookCover url={item.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text style={styles.status}>{orderStatuses[item.status]}</Text>
        <Text
          accessibilityRole="link"
          onPress={() => navigation.navigate('Book', { id: item.bookId })}
          style={styles.title}
        >
          {item.title}
        </Text>
        <Text style={styles.sub}>
          {productTypes[item.type]}
          {item.grade && ` · 등급 ${grades[item.grade]}`} · {item.quantity}개
        </Text>
        <Text style={styles.title}>{won(item.price * item.quantity)}</Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  cover: { width: 60 },
  info: { flex: 1, gap: 4 },
  status: { fontSize: 14, fontWeight: '700', color: colors.green },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
});
