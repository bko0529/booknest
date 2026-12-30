import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { Button, Chips } from '../components/ui';
import { readingStatuses } from '../lib/labels';
import type { ReadingStatus, ShelfItem } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

export const BookshelfScreen = () => (
  <LoginRequired>
    <Bookshelf />
  </LoginRequired>
);

type Extra = { status: ReadingStatus; counts: Record<ReadingStatus, number> };
const statuses = Object.keys(readingStatuses) as ReadingStatus[];

// 내 책장 (FR-RD-01)
function Bookshelf() {
  const navigation = useNavigation();
  const [status, setStatus] = useState<ReadingStatus>('READING');
  const pages = usePages<ShelfItem, Extra>(
    `/api/bookshelf-items?status=${status}`,
    'items',
  );
  useReturn(pages.reload);
  const counts = pages.data?.counts;
  return (
    <FlatList
      // 상태를 바꾸면 새 목록이 올 때까지 이전 목록을 숨긴다.
      data={pages.data?.status === status ? pages.items : []}
      keyExtractor={({ bookId }) => String(bookId)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.sub}>
            책장과 독서 기록은 나만 볼 수 있습니다.
          </Text>
          <Button
            title="책 담기"
            onPress={() => navigation.navigate('AddShelfBook')}
          />
          <Chips
            label="읽은 상태"
            role="radio"
            options={statuses.map(value => [
              value,
              counts
                ? `${readingStatuses[value]} ${counts[value].toLocaleString(
                    'ko-KR',
                  )}`
                : readingStatuses[value],
            ])}
            selected={[status]}
            onPress={value => setStatus(value as ReadingStatus)}
          />
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            navigation.navigate('ShelfBook', { bookId: item.bookId })
          }
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.cover}>
            <BookCover url={item.coverUrl} />
          </View>
          <View style={styles.info}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.sub}>{item.author}</Text>
            <ReadingDates item={item} />
            <Text style={styles.sub}>
              독서 기록 {item.noteCount.toLocaleString('ko-KR')}개
            </Text>
          </View>
        </Pressable>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty={`${readingStatuses[status]}으로 표시한 책이 없습니다.`}
          more="책 더 보기"
        />
      }
    />
  );
}

const dots = (date: string) => date.replaceAll('-', '. ');

// 읽기 시작한 날과 다 읽은 날. 둘 다 비어 있으면 아무것도 보여주지 않는다.
function ReadingDates({ item }: { item: ShelfItem }) {
  const parts = [
    item.startedOn && `${dots(item.startedOn)} 시작`,
    item.finishedOn && `${dots(item.finishedOn)} 다 읽음`,
  ].filter(Boolean);
  return parts.length > 0 ? (
    <Text style={styles.sub}>{parts.join(' · ')}</Text>
  ) : null;
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 16, marginBottom: 12 },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
