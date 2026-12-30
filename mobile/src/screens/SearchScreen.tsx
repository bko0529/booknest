import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import {
  FlatList,
  Keyboard,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BookItem, Prices } from '../components/books';
import { SearchBox } from '../components/SearchBox';
import {
  Button,
  Chips,
  Field,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { toQuery } from '../lib/api';
import { grades, productTypes, sorts } from '../lib/labels';
import type { Category, SearchedBook } from '../lib/types';
import { useLoad, usePages } from '../lib/use-load';
import { colors } from '../theme';

type Filters = {
  categoryId: string;
  sort: string;
  minPrice: string;
  maxPrice: string;
  types: string[];
  grades: string[];
  excludeSoldOut: boolean;
};
const noFilters: Filters = {
  categoryId: '',
  sort: 'ACCURACY',
  minPrice: '',
  maxPrice: '',
  types: [],
  grades: [],
  excludeSoldOut: false,
};

const toPath = (query: string, filters: Filters) =>
  `/api/books?${toQuery([
    ['query', query],
    ['categoryId', filters.categoryId],
    ['sort', filters.sort],
    ['minPrice', filters.minPrice],
    ['maxPrice', filters.maxPrice],
    ...filters.types.map((type): [string, string] => ['types', type]),
    ...filters.grades.map((grade): [string, string] => ['grades', grade]),
    ['excludeSoldOut', filters.excludeSoldOut ? 'true' : ''],
  ])}`;

// 홈에서 검색하면 검색어를 받는다.
type Props = StaticScreenProps<{ query: string } | undefined>;

export function SearchScreen({ route }: Props) {
  const navigation = useNavigation();
  const [query, setQuery] = useState(route.params?.query ?? '');
  const [filters, setFilters] = useState(noFilters);
  const [open, setOpen] = useState(false);
  // 검색 버튼을 눌러야 새 조건으로 찾는다.
  const [path, setPath] = useState(() => toPath(query, noFilters));

  // 홈에서 다시 검색하면 필터를 비우고 새 검색어로 찾는다.
  const [received, setReceived] = useState(route.params);
  if (received !== route.params) {
    setReceived(route.params);
    if (route.params) {
      setQuery(route.params.query);
      setFilters(noFilters);
      setPath(toPath(route.params.query, noFilters));
    }
  }

  const { items, total, hasMore, loading, error, reload, loadMore } =
    usePages<SearchedBook>(path, 'books');
  const { width } = useWindowDimensions();
  const itemWidth = (width - 20 * 2 - 14) / 2;

  function search(value = query, conditions = filters) {
    Keyboard.dismiss();
    setOpen(false);
    const next = toPath(value, conditions);
    // 조건이 그대로이면 같은 조건으로 다시 받는다.
    if (next === path) reload();
    else setPath(next);
  }

  return (
    <FlatList
      data={items}
      keyExtractor={book => String(book.id)}
      numColumns={2}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      // 키보드가 입력칸을 가리지 않게 화면을 올린다.
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View style={styles.header}>
          <SearchBox
            value={query}
            onChange={setQuery}
            onSubmit={() => search()}
            onScan={isbn => {
              // 전에 고른 필터 때문에 찍은 책이 빠지지 않게 비운다.
              setQuery(isbn);
              setFilters(noFilters);
              search(isbn, noFilters);
            }}
          />
          <LinkText onPress={() => navigation.navigate('AiBooks')}>
            제목을 모르면 AI로 책 찾기
          </LinkText>
          <Button
            title={open ? '필터 접기' : '필터와 정렬'}
            kind="line"
            onPress={() => setOpen(!open)}
          />
          {open && (
            <FilterForm
              filters={filters}
              onChange={setFilters}
              onApply={() => search()}
            />
          )}
          {!loading && !error && (
            <Text accessibilityLiveRegion="polite" style={styles.sub}>
              검색 결과 {total.toLocaleString('ko-KR')}권
            </Text>
          )}
        </View>
      }
      renderItem={({ item: book }) => (
        <BookItem
          bookId={book.id}
          title={book.title}
          author={`${book.author} · ${book.publisher}`}
          coverUrl={book.coverUrl}
          style={{ width: itemWidth }}
        >
          <Prices book={book} />
          <Text style={styles.sub}>
            직매입 {book.buybackCount} · 회원 {book.memberCount}
          </Text>
          <Text style={styles.sub}>
            {book.reviewCount > 0
              ? `평점 ${book.ratingAvg.toFixed(1)} (${book.reviewCount})`
              : '평점 없음'}
          </Text>
        </BookItem>
      )}
      ListEmptyComponent={
        loading || error ? undefined : (
          <Text style={styles.empty}>검색 결과가 없습니다.</Text>
        )
      }
      ListFooterComponent={
        loading ? (
          <Loading />
        ) : error ? (
          <LoadError
            message={error}
            onRetry={items.length > 0 ? loadMore : reload}
          />
        ) : hasMore ? (
          <Button title="더 보기" kind="line" onPress={loadMore} />
        ) : undefined
      }
    />
  );
}

type FilterFormProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  onApply: () => void;
};

function FilterForm({ filters, onChange, onApply }: FilterFormProps) {
  const { data } = useLoad<{ categories: Category[] }>('/api/categories');
  const change = (changes: Partial<Filters>) =>
    onChange({ ...filters, ...changes });
  const toggle = (name: 'types' | 'grades') => (value: string) =>
    change({
      [name]: filters[name].includes(value)
        ? filters[name].filter(other => other !== value)
        : [...filters[name], value],
    });
  const categories = data?.categories ?? [];

  return (
    <View style={styles.filters}>
      <Chips
        label="정렬"
        role="radio"
        options={Object.entries(sorts)}
        selected={[filters.sort]}
        onPress={sort => change({ sort })}
      />
      <Chips
        label="카테고리"
        role="radio"
        options={[
          ['', '전체'],
          ...categories.map(({ id, name }): [string, string] => [
            String(id),
            name,
          ]),
        ]}
        selected={[filters.categoryId]}
        onPress={categoryId => change({ categoryId })}
      />
      <View style={styles.prices}>
        <View style={styles.price}>
          <Field
            label="최소 가격 (원)"
            value={filters.minPrice}
            onChangeText={minPrice => change({ minPrice })}
            keyboardType="number-pad"
            maxLength={9}
          />
        </View>
        <View style={styles.price}>
          <Field
            label="최대 가격 (원)"
            value={filters.maxPrice}
            onChangeText={maxPrice => change({ maxPrice })}
            keyboardType="number-pad"
            maxLength={9}
          />
        </View>
      </View>
      <Chips
        label="판매 유형"
        role="checkbox"
        options={Object.entries(productTypes)}
        selected={filters.types}
        onPress={toggle('types')}
      />
      <Chips
        label="중고 등급"
        role="checkbox"
        options={Object.entries(grades)}
        selected={filters.grades}
        onPress={toggle('grades')}
      />
      <Chips
        label="품절"
        role="checkbox"
        options={[['true', '품절 제외']]}
        selected={filters.excludeSoldOut ? ['true'] : []}
        onPress={() => change({ excludeSoldOut: !filters.excludeSoldOut })}
      />
      <Button title="조건 적용" onPress={onApply} />
      <Button
        title="조건 지우기"
        kind="line"
        onPress={() => onChange(noFilters)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 24 },
  row: { gap: 14 },
  header: { gap: 12 },
  filters: { gap: 16, paddingVertical: 8 },
  prices: { flexDirection: 'row', gap: 12 },
  price: { flex: 1 },
  sub: { fontSize: 13, color: colors.subText },
  empty: { paddingVertical: 32, fontSize: 16, color: colors.text },
});
