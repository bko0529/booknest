import { useNavigation } from '@react-navigation/native';
import { type ReactNode, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BookItem, Prices } from '../components/books';
import { SearchBox } from '../components/SearchBox';
import { Heading, LinkText, LoadError, Loading } from '../components/ui';
import { won } from '../lib/format';
import { grades, productTypes } from '../lib/labels';
import type { BookCard, FeaturedBooks } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

export function HomeScreen() {
  const navigation = useNavigation();
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useLoad<FeaturedBooks>(
    '/api/books/featured',
  );
  const search = (value: string) =>
    navigation.navigate('Tabs', {
      screen: 'Search',
      params: { query: value },
    });
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={loading && data !== undefined}
          onRefresh={reload}
        />
      }
    >
      <Text style={styles.intro}>새 책과 중고 책을 한곳에서</Text>
      <SearchBox
        value={query}
        onChange={setQuery}
        onSubmit={() => search(query)}
        onScan={search}
      />
      <LinkText onPress={() => navigation.navigate('AiBooks')}>
        제목을 모르면 AI로 책 찾기
      </LinkText>
      {error && <LoadError message={error} onRetry={reload} />}
      {!data && loading && <Loading />}
      {data && (
        <>
          <Shelf
            title="베스트셀러"
            empty="최근 30일 동안 판매된 책이 없습니다."
          >
            {data.bestsellers.map((book, index) => (
              <Book key={book.id} book={book} rank={index + 1} />
            ))}
          </Shelf>
          <Shelf title="신간" empty="등록된 새 책이 없습니다.">
            {data.newReleases.map(book => (
              <Book key={book.id} book={book} />
            ))}
          </Shelf>
          <Shelf title="최근 등록된 중고" empty="판매 중인 중고 책이 없습니다.">
            {data.usedBooks.map(book => (
              <BookItem key={book.productId} {...book} style={styles.book}>
                <Text style={styles.sub}>
                  {productTypes[book.type]} · {grades[book.grade]}
                </Text>
                <Text style={styles.price}>{won(book.price)}</Text>
              </BookItem>
            ))}
          </Shelf>
        </>
      )}
    </ScrollView>
  );
}

// 옆으로 밀어 보는 책 목록
const Shelf = ({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
}) => (
  <View style={styles.shelf}>
    <Heading>{title}</Heading>
    {children.length > 0 ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.row}
        contentContainerStyle={styles.rowContent}
      >
        {children}
      </ScrollView>
    ) : (
      <Text style={styles.sub}>{empty}</Text>
    )}
  </View>
);

const Book = ({ book, rank }: { book: BookCard; rank?: number }) => (
  <BookItem
    bookId={book.id}
    title={book.title}
    author={book.author}
    coverUrl={book.coverUrl}
    rank={rank}
    style={styles.book}
  >
    <Prices book={book} />
  </BookItem>
);

const styles = StyleSheet.create({
  content: { padding: 20, gap: 20 },
  intro: { fontSize: 16, color: colors.subText },
  shelf: { gap: 12, marginTop: 12 },
  // 화면 끝까지 밀리도록 바깥 여백만큼 넓힌다.
  row: { marginHorizontal: -20 },
  rowContent: { paddingHorizontal: 20, gap: 14 },
  book: { width: 128 },
  sub: { fontSize: 14, color: colors.subText },
  price: { fontSize: 14, color: colors.text },
});
