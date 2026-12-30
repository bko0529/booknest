import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AddressPicker } from '../components/AddressPicker';
import { BookPicker, ChosenBook } from '../components/BookPicker';
import { GradeList } from '../components/GradeList';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  ErrorText,
  FormScreen,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { getJson, postJson, toQuery } from '../lib/api';
import { won } from '../lib/format';
import { grades } from '../lib/labels';
import type {
  Address,
  BuybackQuote,
  Chosen,
  FoundBook,
  Grade,
  PayoutMethod,
  SettlementAccount,
} from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

const MAX_BOOKS = 30;
const MIN_AMOUNT = 10_000;
const reasons = {
  NO_PRICE: '지금은 북네스트가 사들이지 않는 도서입니다.',
  ENOUGH_STOCK:
    '이 도서는 판매 중인 직매입 중고가 충분해서 지금은 사들이지 않습니다.',
};

const quotePath = (isbn: string) =>
  `/api/buyback-quotes?${toQuery([['isbn', isbn]])}`;

// 가격 비교 화면에서 왔으면 도서와 등급이 이미 골라져 있다.
type Props = StaticScreenProps<{ chosen: Chosen } | undefined>;

export const BuybackRequestScreen = ({ route }: Props) => (
  <LoginRequired>
    <Loaded initial={route.params?.chosen} />
  </LoginRequired>
);

function Loaded({ initial }: { initial?: Chosen }) {
  const addresses = useLoad<{ addresses: Address[] }>('/api/addresses');
  const account = useLoad<{ account: SettlementAccount | null }>(
    '/api/users/me/settlement-account',
  );
  // 정산 계좌를 등록하고 돌아오면 다시 받는다.
  useReturn(account.reload);
  if (addresses.data && account.data) {
    return (
      <RequestForm
        initial={initial}
        addresses={addresses.data.addresses}
        account={account.data.account}
      />
    );
  }
  const error = addresses.error ?? account.error;
  return (
    <FormScreen>
      {error ? (
        <LoadError
          message={error}
          onRetry={() => {
            if (!addresses.data) addresses.reload();
            if (!account.data) account.reload();
          }}
        />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

// price가 null이면 담은 뒤에 매입하지 않게 된 책이다.
type Line = {
  key: number;
  book: FoundBook;
  grade: Grade;
  price: number | null;
};
type FormProps = {
  initial?: Chosen;
  addresses: Address[];
  account: SettlementAccount | null;
};

// 팔 책을 담아 북네스트에 매입을 신청한다 (FR-BB-01, FR-BB-02).
function RequestForm({ initial, addresses, account }: FormProps) {
  const navigation = useNavigation();
  const [lines, setLines] = useState<Line[]>([]);
  const [addressId, setAddressId] = useState(
    addresses.find(({ isDefault }) => isDefault)?.id,
  );
  const [method, setMethod] = useState<PayoutMethod>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const total = lines.reduce((sum, { price }) => sum + (price ?? 0), 0);

  function add(book: FoundBook, grade: Grade, price: number) {
    setError(undefined);
    setLines(before => [
      ...before,
      { key: (before.at(-1)?.key ?? 0) + 1, book, grade, price },
    ]);
  }

  // 담아 둔 사이에 바뀐 매입가를 다시 받아 온다.
  async function refreshPrices() {
    const isbns = [...new Set(lines.map(({ book }) => book.isbn))];
    const quotes = new Map(
      await Promise.all(
        isbns.map(
          async isbn =>
            [isbn, await getJson<BuybackQuote>(quotePath(isbn))] as const,
        ),
      ),
    );
    setLines(before =>
      before.map(line => {
        const quote = quotes.get(line.book.isbn);
        if (!quote?.ok) return line;
        const { unavailable, prices } = quote.data;
        return { ...line, price: unavailable ? null : prices[line.grade] };
      }),
    );
  }

  // 서버도 같은 규칙으로 다시 검사한다.
  function check(): string | undefined {
    if (lines.some(({ price }) => price === null)) {
      return '매입 불가로 바뀐 책을 목록에서 빼 주세요.';
    }
    if (total < MIN_AMOUNT) {
      return '예상 매입가 합계가 10,000원 이상이어야 신청할 수 있습니다.';
    }
    if (addressId === undefined) return '수거 주소를 선택해 주세요.';
    if (!method) return '정산 방법을 선택해 주세요.';
    if (method === 'CASH' && !account) {
      return '매입 대금을 받을 정산 계좌를 먼저 등록해 주세요.';
    }
  }

  async function submit() {
    const problem = check();
    setError(problem);
    if (problem) return;
    setPending(true);
    const result = await postJson<{ id: number }>('/api/buyback-requests', {
      items: lines.map(({ book, grade, price }) => ({
        isbn: book.isbn,
        grade,
        price,
      })),
      addressId,
      payoutMethod: method,
    });
    // 뒤로 가도 같은 책을 또 신청하지 않게 신청 화면을 상세 화면으로 바꾼다.
    if (result.ok) {
      const { id } = result.data;
      return navigation.dispatch(StackActions.replace('Buyback', { id }));
    }
    const { code, message } = result.error;
    if (code === 'NOT_BUYABLE' || code === 'PRICE_CHANGED') {
      await refreshPrices();
    }
    setPending(false);
    setError(message);
  }

  return (
    <FormScreen>
      <Text style={styles.text}>
        다 읽은 책을 북네스트가 사들입니다. 신청하면 택배 기사가 책을 가지러
        갑니다.
      </Text>
      <FindQuote
        initial={initial}
        full={lines.length >= MAX_BOOKS}
        onAdd={add}
      />

      <Heading>
        신청 목록 ({lines.length}/{MAX_BOOKS}권)
      </Heading>
      {lines.length === 0 && (
        <Text style={styles.sub}>팔 책을 찾아서 담아 주세요.</Text>
      )}
      {lines.map(line => (
        <View key={line.key} style={styles.line}>
          <View style={styles.info}>
            <Text style={styles.title}>{line.book.title}</Text>
            <Text style={styles.sub}>등급 {grades[line.grade]}</Text>
          </View>
          <View style={styles.right}>
            <Text style={[styles.price, line.price === null && styles.no]}>
              {line.price === null ? '매입 불가' : won(line.price)}
            </Text>
            <LinkText
              label={`${line.book.title} 목록에서 빼기`}
              disabled={pending}
              onPress={() => {
                setError(undefined);
                setLines(before =>
                  before.filter(({ key }) => key !== line.key),
                );
              }}
            >
              빼기
            </LinkText>
          </View>
        </View>
      ))}
      <Lines rows={[]} total={['예상 매입가 합계', won(total)]} />
      <Text style={styles.sub}>
        합계가 {won(MIN_AMOUNT)} 이상이면 신청할 수 있습니다.
      </Text>

      <Heading>수거 주소</Heading>
      <AddressPicker
        initialAddresses={addresses}
        selectedId={addressId}
        onSelect={({ id }) => setAddressId(id)}
      />

      <Heading>정산 방법</Heading>
      <Method
        title="계좌 입금"
        text={
          account
            ? `${account.bankName} ${account.accountNumber}. 매입이 확정된 다음 날 입금합니다.`
            : '정산 계좌를 먼저 등록해 주세요.'
        }
        checked={method === 'CASH'}
        onPress={() => setMethod('CASH')}
      />
      {!account && (
        <LinkText onPress={() => navigation.navigate('SettlementAccount')}>
          정산 계좌 등록하기
        </LinkText>
      )}
      <Method
        title="적립금"
        text={`매입 금액의 110%를 매입이 확정되면 바로 드립니다.${
          total > 0
            ? ` 지금 목록대로면 ${won(Math.floor((total * 11) / 10))}입니다.`
            : ''
        }`}
        checked={method === 'POINT'}
        onPress={() => setMethod('POINT')}
      />

      <Text style={styles.sub}>
        검수에서 매입 불가로 나온 책이나 회원님이 돌려받기로 한 책은 반송합니다.
        반송 배송비 2,500원은 매입 금액에서 뺍니다.
      </Text>
      <ErrorText>{error}</ErrorText>
      <Button
        title={pending ? '신청하는 중...' : '매입 신청하기'}
        disabled={pending || lines.length === 0}
        onPress={submit}
      />
    </FormScreen>
  );
}

type MethodProps = {
  title: string;
  text: string;
  checked: boolean;
  onPress: () => void;
};

const Method = ({ title, text, checked, onPress }: MethodProps) => (
  <Pressable
    accessibilityRole="radio"
    accessibilityState={{ checked }}
    onPress={onPress}
    style={[styles.method, checked && styles.methodOn]}
  >
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.sub}>{text}</Text>
  </Pressable>
);

type FindProps = {
  initial?: Chosen;
  full: boolean;
  onAdd: (book: FoundBook, grade: Grade, price: number) => void;
};

// 도서를 고르면 등급별 예상 매입가를 보여주고, 등급을 골라 신청 목록에 담는다.
function FindQuote({ initial, full, onAdd }: FindProps) {
  const [book, setBook] = useState(initial?.book);
  if (!book) return <BookPicker onSelect={setBook} />;
  return (
    <>
      <ChosenBook book={book} onReset={() => setBook(undefined)} />
      <Prices
        key={book.isbn}
        isbn={book.isbn}
        initialGrade={
          book.isbn === initial?.book.isbn ? initial.grade : undefined
        }
        full={full}
        onAdd={(grade, price) => {
          onAdd(book, grade, price);
          setBook(undefined);
        }}
      />
    </>
  );
}

type PricesProps = {
  isbn: string;
  initialGrade?: Grade;
  full: boolean;
  onAdd: (grade: Grade, price: number) => void;
};

function Prices({ isbn, initialGrade, full, onAdd }: PricesProps) {
  const { data: quote, error, reload } = useLoad<BuybackQuote>(quotePath(isbn));
  const [grade, setGrade] = useState(initialGrade);
  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!quote) return <Loading />;
  if (quote.unavailable) {
    return (
      <Text style={styles.text}>
        <Text style={styles.no}>매입 불가</Text> {reasons[quote.unavailable]}
      </Text>
    );
  }
  // 고른 등급을 매입하지 않으면 다시 고르게 한다.
  const price = grade && quote.prices[grade];
  return (
    <>
      <Heading>예상 매입가</Heading>
      <GradeList
        prices={quote.prices}
        selected={price ? grade : undefined}
        onSelect={setGrade}
      />
      <Text style={styles.sub}>
        물에 젖었거나, 페이지가 찢어지거나 빠졌거나, 필기가 전체의 10%를 넘는
        책은 사들이지 않습니다. 실제 매입가는 책을 받아 검수한 등급에 따라
        정해집니다.
      </Text>
      <Button
        title="신청 목록에 담기"
        kind="line"
        disabled={!price || full}
        onPress={() => grade && price && onAdd(grade, price)}
      />
      {full && (
        <Text style={styles.sub}>한 번에 30권까지 신청할 수 있습니다.</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  no: { fontWeight: '700', color: colors.red },
  line: {
    flexDirection: 'row',
    gap: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  info: { flex: 1, gap: 4 },
  right: { alignItems: 'flex-end', gap: 6 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
  method: {
    gap: 4,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  methodOn: { borderColor: colors.green, backgroundColor: colors.greenSoft },
});
