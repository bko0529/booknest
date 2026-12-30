import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BookPicker, ChosenBook } from '../components/BookPicker';
import { GradeList } from '../components/GradeList';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  FormScreen,
  Heading,
  LoadError,
  Loading,
} from '../components/ui';
import { toQuery } from '../lib/api';
import { won } from '../lib/format';
import type { FoundBook, Grade, SellComparison } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

// 내 책장에서 왔으면 도서가 정해져 있다.
type Props = StaticScreenProps<{ isbn: string } | undefined>;

export const SellCompareScreen = ({ route }: Props) => (
  <LoginRequired>
    {route.params ? <CompareIsbn isbn={route.params.isbn} /> : <Compare />}
  </LoginRequired>
);

function CompareIsbn({ isbn }: { isbn: string }) {
  const { data, error, reload } = useLoad<{ books: FoundBook[] }>(
    `/api/book-lookups?${toQuery([['query', isbn]])}`,
  );
  if (data) return <Compare initial={data.books.find(b => b.isbn === isbn)} />;
  return (
    <FormScreen>
      {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
    </FormScreen>
  );
}

// 북네스트에 팔 때와 회원에게 팔 때 받을 금액을 비교한다 (FR-MK-16).
function Compare({ initial }: { initial?: FoundBook }) {
  const [book, setBook] = useState(initial);
  const [grade, setGrade] = useState<Grade>();
  return (
    <FormScreen>
      <Text style={styles.text}>
        북네스트에 팔 때와 다른 회원에게 직접 팔 때 받을 금액을 나란히
        보여드립니다.
      </Text>
      {book ? (
        <>
          <ChosenBook
            book={book}
            onReset={() => {
              setBook(undefined);
              setGrade(undefined);
            }}
          />
          <GradeList selected={grade} onSelect={setGrade} />
          {grade && (
            <Result key={`${book.isbn}-${grade}`} book={book} grade={grade} />
          )}
        </>
      ) : (
        <BookPicker onSelect={setBook} />
      )}
    </FormScreen>
  );
}

function Result({ book, grade }: { book: FoundBook; grade: Grade }) {
  const navigation = useNavigation();
  const query = toQuery([
    ['isbn', book.isbn],
    ['grade', grade],
  ]);
  const { data, error, reload } = useLoad<SellComparison>(
    `/api/sell-comparisons?${query}`,
  );
  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { booknest, member } = data;
  const chosen = { book, grade };
  return (
    <>
      <Heading>받을 금액</Heading>
      <Way title="북네스트에 팔 때">
        {booknest.unavailable !== null ? (
          <Text style={styles.text}>
            <Text style={styles.no}>매입 불가</Text>{' '}
            {booknest.unavailable === 'NO_PRICE'
              ? '지금은 이 등급의 책을 사들이지 않습니다.'
              : '판매 중인 직매입 중고가 충분해서 지금은 사들이지 않습니다.'}
          </Text>
        ) : (
          <>
            <Amount label="계좌로 받으면" value={booknest.cash} />
            <Amount label="적립금으로 받으면 (110%)" value={booknest.point} />
            <Text style={styles.sub}>
              예상 금액입니다. 책을 받아 검수한 등급에 따라 달라집니다.
            </Text>
            <Button
              title="매입 신청하기"
              onPress={() => navigation.navigate('BuybackRequest', { chosen })}
            />
          </>
        )}
      </Way>
      <Way title="회원에게 팔 때">
        {member === null ? (
          <Text style={styles.text}>
            최근 6개월 동안 이 등급으로 거래된 회원 중고가 없습니다.
          </Text>
        ) : (
          <>
            <Amount label="수수료 10%를 빼면" value={member.amount} />
            <Text style={styles.sub}>
              최근 6개월 거래 {member.count.toLocaleString('ko-KR')}건의 평균{' '}
              {won(member.averagePrice)}에서 수수료 {won(member.fee)}을 뺀
              금액입니다. 판매가는 직접 정합니다.
            </Text>
          </>
        )}
        <Button
          title="판매 등록하기"
          onPress={() => navigation.navigate('NewProduct', { chosen })}
        />
      </Way>
    </>
  );
}

const Way = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={styles.way}>
    <Text accessibilityRole="header" style={styles.title}>
      {title}
    </Text>
    {children}
  </View>
);

const Amount = ({ label, value }: { label: string; value: number }) => (
  <View accessible>
    <Text style={styles.sub}>{label}</Text>
    <Text style={styles.amount}>{won(value)}</Text>
  </View>
);

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  no: { fontWeight: '700', color: colors.red },
  way: {
    gap: 12,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  amount: { fontSize: 20, fontWeight: '700', color: colors.text },
});
