import { useNavigation } from '@react-navigation/native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookCover, Prices } from '../components/books';
import { LoginRequired } from '../components/LoginRequired';
import { Button, FormScreen, LoadError, Loading } from '../components/ui';
import { WishControls } from '../components/WishControls';
import type { BookCard } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

const MAX_WISHES = 100;
type WishedBook = BookCard & { listPrice: number; targetPrice: number | null };

export const WishlistScreen = () => (
  <LoginRequired>
    <Wishlist />
  </LoginRequired>
);

function Wishlist() {
  const navigation = useNavigation();
  const { data, error, reload } = useLoad<{ books: WishedBook[] }>(
    '/api/wishlists',
  );
  // 도서 상세에서 해제하거나 희망 가격을 바꾼 결과를 보여준다.
  useReturn(reload);
  if (!data) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  if (data.books.length === 0) {
    return (
      <FormScreen>
        <Text style={styles.text}>등록한 관심 도서가 없습니다.</Text>
        <Button
          title="도서 검색하기"
          kind="line"
          onPress={() =>
            navigation.navigate('Tabs', { screen: 'Search' }, { pop: true })
          }
        />
      </FormScreen>
    );
  }
  return (
    <FlatList
      data={data.books}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <>
          <Text style={styles.sub}>
            {data.books.length}권 / 최대 {MAX_WISHES}권
          </Text>
          {error && <LoadError message={error} onRetry={reload} />}
        </>
      }
      renderItem={({ item: book }) => (
        <View style={styles.row}>
          <View style={styles.cover}>
            <BookCover url={book.coverUrl} />
          </View>
          <View style={styles.info}>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Book', { id: book.id })}
            >
              <Text style={styles.title}>{book.title}</Text>
              <Text style={styles.sub}>{book.author}</Text>
              <Prices book={book} />
              {book.newPrice === null && book.usedLowestPrice === null && (
                <Text style={styles.sub}>지금 판매하는 상품이 없습니다.</Text>
              )}
            </Pressable>
            <WishControls
              book={book}
              wish={{ wished: true, targetPrice: book.targetPrice }}
              onChanged={reload}
            />
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  row: {
    flexDirection: 'row',
    gap: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 80 },
  info: { flex: 1, gap: 12 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
});
