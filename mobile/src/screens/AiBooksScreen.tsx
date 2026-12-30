import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  ErrorText,
  Field,
  FormScreen,
  Heading,
  TextArea,
} from '../components/ui';
import { useAi } from '../components/use-ai';
import { AI_TIMEOUT_MS, postJson } from '../lib/api';
import { won } from '../lib/format';
import type { RecommendedBook } from '../lib/types';
import { colors } from '../theme';

const MAX_WISH = 200;
const MAX_BUDGET = 10_000_000;

export const AiBooksScreen = () => (
  <LoginRequired>
    <AiBooks />
  </LoginRequired>
);

// 읽고 싶은 상황이나 취향을 적으면 판매 중인 책에서 추천한다 (FR-SC-12).
function AiBooks() {
  const navigation = useNavigation();
  const [wish, setWish] = useState('');
  const [budget, setBudget] = useState('');
  const [errors, setErrors] = useState<{ wish?: string; budget?: string }>({});
  const [books, setBooks] = useState<RecommendedBook[]>();
  const { ask, pending, error, consent } = useAi();

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit() {
    const amount = budget.trim();
    const found: typeof errors = {};
    if (!wish.trim()) found.wish = '읽고 싶은 상황이나 취향을 적어 주세요.';
    if (!/^[1-9]\d*$/.test(amount) || Number(amount) > MAX_BUDGET) {
      found.budget = '한 권의 예산을 숫자로 입력해 주세요.';
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    Keyboard.dismiss();
    setBooks(undefined);
    ask(
      () =>
        postJson<{ books: RecommendedBook[] }>(
          '/api/book-recommendations',
          { wish: wish.trim(), budget: Number(amount) },
          AI_TIMEOUT_MS,
        ),
      data => setBooks(data.books),
    );
  }

  return (
    <FormScreen>
      <Text style={styles.sub}>
        제목을 몰라도 괜찮습니다. 읽고 싶은 상황이나 취향을 적으면 북네스트에서
        지금 파는 책 중에서 골라 드립니다.
      </Text>
      <TextArea
        label="어떤 책을 읽고 싶나요?"
        hint={`예: 잠들기 전에 읽을 따뜻한 소설. ${wish.length} / ${MAX_WISH}자`}
        value={wish}
        error={errors.wish}
        onChangeText={value => {
          setWish(value);
          setErrors(before => ({ ...before, wish: undefined }));
        }}
        maxLength={MAX_WISH}
      />
      <Field
        label="한 권의 예산 (원)"
        hint="배송비를 뺀 책값입니다."
        value={budget}
        error={errors.budget}
        onChangeText={value => {
          setBudget(value);
          setErrors(before => ({ ...before, budget: undefined }));
        }}
        keyboardType="number-pad"
        maxLength={8}
      />
      <Button
        title={pending ? '책을 고르는 중...' : '책 추천받기'}
        disabled={pending}
        onPress={submit}
      />
      {consent}
      <ErrorText>{error}</ErrorText>
      {books?.length === 0 && (
        <Text style={styles.text}>
          알맞은 책이 없습니다. 예산이나 취향을 바꾸거나 직접 검색해 보세요.
        </Text>
      )}
      {(error || books?.length === 0) && (
        <Button
          title="도서 검색으로 찾기"
          kind="line"
          onPress={() =>
            navigation.navigate('Tabs', { screen: 'Search' }, { pop: true })
          }
        />
      )}
      {books && books.length > 0 && (
        <>
          <Heading>{`추천 책 ${books.length}권`}</Heading>
          <Text style={styles.sub}>
            AI가 만든 추천입니다. 추천 이유가 실제 내용과 다를 수 있으니 도서
            상세를 확인해 주세요.
          </Text>
          {books.map(book => (
            <Pressable
              key={book.id}
              accessibilityRole="button"
              onPress={() => navigation.navigate('Book', { id: book.id })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.cover}>
                <BookCover url={book.coverUrl} />
              </View>
              <View style={styles.info}>
                <Text style={styles.title}>{book.title}</Text>
                <Text style={styles.sub}>
                  {book.author} · {book.publisher}
                </Text>
                <Text style={styles.price}>{won(book.lowestPrice)}부터</Text>
                <Text style={styles.text}>{book.reason}</Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
