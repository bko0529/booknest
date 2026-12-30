import { useNavigation } from '@react-navigation/native';
import { FlatList, Pressable, StyleSheet, Text } from 'react-native';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { formatDate, won } from '../lib/format';
import { buybackStatuses, payoutMethods } from '../lib/labels';
import type { BuybackSummary } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const BuybacksScreen = () => (
  <LoginRequired>
    <Buybacks />
  </LoginRequired>
);

// 매입 신청 내역 (FR-BB-04)
function Buybacks() {
  const navigation = useNavigation();
  const pages = usePages<BuybackSummary>('/api/buyback-requests', 'requests');
  useReturn(pages.reload);
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('Buyback', { id: item.id })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Text style={styles.status}>{buybackStatuses[item.status]}</Text>
          <Text style={styles.title}>
            {item.firstTitle}
            {item.itemCount > 1 && ` 외 ${item.itemCount - 1}권`}
          </Text>
          <Text style={styles.sub}>
            {formatDate(item.createdAt)} · 신청번호 {item.requestNo}
          </Text>
          <Text style={styles.text}>
            {item.finalAmount === null
              ? `예상 매입가 ${won(item.expectedAmount)}`
              : `매입 금액 ${won(item.finalAmount)}`}{' '}
            · {payoutMethods[item.payoutMethod]}
          </Text>
        </Pressable>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="매입 신청 내역이 없습니다."
          more="신청 더 보기"
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  row: {
    gap: 4,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  status: { fontSize: 14, fontWeight: '600', color: colors.green },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
