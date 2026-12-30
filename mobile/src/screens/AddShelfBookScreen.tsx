import { StackActions, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { BookPicker, ChosenBook } from '../components/BookPicker';
import { BookCover } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { Button, ErrorText, Heading } from '../components/ui';
import { postJson } from '../lib/api';
import { readingStatuses } from '../lib/labels';
import type { FoundBook, ReadingStatus, ShelfBook } from '../lib/types';
import { usePages } from '../lib/use-load';
import { colors } from '../theme';

export const AddShelfBookScreen = () => (
  <LoginRequired>
    <AddShelfBook />
  </LoginRequired>
);

// 도서를 찾거나 구매확정한 책에서 골라 책장에 담는다 (FR-RD-01).
function AddShelfBook() {
  const pages = usePages<ShelfBook>('/api/confirmed-books', 'books');
  const [book, setBook] = useState<FoundBook>();
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ bookId }) => String(bookId)}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          {book ? (
            <>
              <ChosenBook book={book} onReset={() => setBook(undefined)} />
              <AddButtons book={book} />
            </>
          ) : (
            <BookPicker
              label="담을 책 찾기 (ISBN 또는 제목)"
              onSelect={setBook}
            />
          )}
          <Heading>구매확정한 책에서 고르기</Heading>
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <View style={styles.cover}>
            <BookCover url={item.coverUrl} />
          </View>
          <View style={styles.info}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.sub}>{item.author}</Text>
            <AddButtons book={item} />
          </View>
        </View>
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="아직 담지 않은 구매확정 도서가 없습니다."
          more="책 더 보기"
        />
      }
    />
  );
}

// 읽는 중이나 다 읽음으로 담고, 담은 책의 화면을 연다.
function AddButtons({ book }: { book: { isbn: string; title: string } }) {
  const navigation = useNavigation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function add(status: ReadingStatus) {
    setError(undefined);
    setPending(true);
    const result = await postJson<{ bookId: number }>('/api/bookshelf-items', {
      isbn: book.isbn,
      status,
    });
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    const { bookId } = result.data;
    navigation.dispatch(StackActions.replace('ShelfBook', { bookId }));
  }

  return (
    <View style={styles.actions}>
      {(['READING', 'DONE'] as const).map(status => (
        <Button
          key={status}
          title={`${readingStatuses[status]}으로 담기`}
          label={`${book.title} ${readingStatuses[status]}으로 담기`}
          kind="line"
          disabled={pending}
          onPress={() => add(status)}
        />
      ))}
      <ErrorText>{error}</ErrorText>
    </View>
  );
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
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  actions: { gap: 8, marginTop: 4 },
});
