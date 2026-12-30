import { useNavigation } from '@react-navigation/native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { Button } from '../components/ui';
import { formatDate } from '../lib/format';
import { inquiryStatuses, supportCategories } from '../lib/labels';
import type { InquirySummary } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const InquiriesScreen = () => (
  <LoginRequired>
    <Inquiries />
  </LoginRequired>
);

// 내가 남긴 문의 (FR-CS-03)
function Inquiries() {
  const navigation = useNavigation();
  const pages = usePages<InquirySummary>('/api/inquiries', 'inquiries');
  useReturn(pages.reload);
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          <Button
            title="문의하기"
            onPress={() => navigation.navigate('NewInquiry')}
          />
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('Inquiry', { id: item.id })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Text
            style={[styles.sub, item.status === 'ANSWERED' && styles.answered]}
          >
            {inquiryStatuses[item.status]}
          </Text>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.sub}>
            {supportCategories[item.category]} · {formatDate(item.createdAt)}
          </Text>
        </Pressable>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="등록한 문의가 없습니다."
          more="문의 더 보기"
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { marginBottom: 12 },
  row: {
    gap: 4,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
  answered: { fontWeight: '600', color: colors.green },
});
