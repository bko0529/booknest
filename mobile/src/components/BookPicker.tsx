import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { getJson, toQuery } from '../lib/api';
import { won } from '../lib/format';
import type { FoundBook } from '../lib/types';
import { colors } from '../theme';
import { BarcodeButton } from './BarcodeButton';
import { BookCover } from './books';
import { Button, Field, LinkText } from './ui';

const BookInfo = ({ book }: { book: FoundBook }) => (
  <>
    <Text style={styles.title}>{book.title}</Text>
    <Text style={styles.sub}>
      {book.author} · {book.publisher}
    </Text>
    <Text style={styles.sub}>정가 {won(book.listPrice)}</Text>
  </>
);

type ChosenProps = { book: FoundBook; onReset: () => void };

// 고른 도서. 다른 도서를 다시 고를 수 있다.
export const ChosenBook = ({ book, onReset }: ChosenProps) => (
  <View style={styles.book}>
    <View style={styles.cover}>
      <BookCover url={book.coverUrl} />
    </View>
    <View style={styles.info}>
      <BookInfo book={book} />
      <LinkText onPress={onReset}>다른 도서 고르기</LinkText>
    </View>
  </View>
);

type PickerProps = { label?: string; onSelect: (book: FoundBook) => void };

// 도서를 ISBN, 제목, 바코드로 찾아 하나를 고른다. 지금 팔지 않는 도서도 나온다.
export function BookPicker({
  label = '팔 도서 찾기 (ISBN 또는 제목)',
  onSelect,
}: PickerProps) {
  const [query, setQuery] = useState('');
  const [books, setBooks] = useState<FoundBook[]>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  // 바코드로 찾은 책은 다시 고르지 않아도 된다.
  async function search(value: string, scanned = false) {
    if (pending) return;
    Keyboard.dismiss();
    setBooks(undefined);
    if (!value.trim()) return setError('ISBN이나 제목을 입력해 주세요.');
    setError(undefined);
    setPending(true);
    const result = await getJson<{ books: FoundBook[] }>(
      `/api/book-lookups?${toQuery([['query', value]])}`,
    );
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    const found = result.data.books;
    const same = scanned && found.find(({ isbn }) => isbn === value);
    if (same) onSelect(same);
    else setBooks(found);
  }

  return (
    <View style={styles.picker}>
      <Field
        label={label}
        hint="ISBN은 책 뒤표지 바코드 아래의 숫자 13자리입니다. 제목으로 나오지 않으면 ISBN으로 찾아 주세요."
        value={query}
        error={error}
        onChangeText={setQuery}
        onSubmitEditing={() => search(query)}
        returnKeyType="search"
        autoCorrect={false}
        maxLength={100}
      />
      <Button
        title={pending ? '찾는 중...' : '찾기'}
        disabled={pending}
        onPress={() => search(query)}
      />
      <BarcodeButton
        onScan={isbn => {
          setQuery(isbn);
          search(isbn, true);
        }}
      />
      {books?.length === 0 && (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          찾는 도서가 없습니다. ISBN 13자리로 다시 찾아 주세요.
        </Text>
      )}
      {books?.map(book => (
        <Pressable
          key={book.isbn}
          accessibilityRole="button"
          onPress={() => onSelect(book)}
          style={({ pressed }) => [styles.book, pressed && styles.pressed]}
        >
          <View style={styles.cover}>
            <BookCover url={book.coverUrl} />
          </View>
          <View style={styles.info}>
            <BookInfo book={book} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 12 },
  book: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  cover: { width: 64 },
  info: { flex: 1, gap: 4, alignItems: 'flex-start' },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
