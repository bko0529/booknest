import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BookPicker, ChosenBook } from '../components/BookPicker';
import { LoginRequired } from '../components/LoginRequired';
import { ProductForm } from '../components/ProductForm';
import { Button, FormScreen, LoadError, Loading } from '../components/ui';
import { toQuery } from '../lib/api';
import { formatDate, won } from '../lib/format';
import { grades } from '../lib/labels';
import type { Chosen, RecentTrades, SellerStatus } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

// 가격 비교 화면에서 왔으면 도서와 등급이 이미 골라져 있다.
type Props = StaticScreenProps<{ chosen: Chosen } | undefined>;

export const NewProductScreen = ({ route }: Props) => (
  <LoginRequired>
    <NewProduct initial={route.params?.chosen} />
  </LoginRequired>
);

function NewProduct({ initial }: { initial?: Chosen }) {
  const navigation = useNavigation();
  const {
    data: seller,
    error,
    reload,
  } = useLoad<SellerStatus>('/api/member-products/seller-status');
  // 정산 계좌를 등록하고 돌아오면 다시 확인한다.
  useReturn(reload);
  const [chosen, setChosen] = useState(initial);
  if (!seller) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  if (seller.restrictedUntil) {
    return (
      <FormScreen>
        <Text style={styles.text}>
          판매 제한 중입니다. {formatDate(seller.restrictedUntil)}까지 새로 판매
          등록할 수 없습니다.
        </Text>
      </FormScreen>
    );
  }
  if (!seller.hasAccount) {
    return (
      <FormScreen>
        <Text style={styles.text}>
          판매 대금을 받을 정산 계좌를 먼저 등록해 주세요.
        </Text>
        <Button
          title="정산 계좌 등록하기"
          onPress={() => navigation.navigate('SettlementAccount')}
        />
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      {chosen ? (
        <>
          <ChosenBook book={chosen.book} onReset={() => setChosen(undefined)} />
          <RecentPrices isbn={chosen.book.isbn} />
          <ProductForm
            listPrice={chosen.book.listPrice}
            target={{ isbn: chosen.book.isbn, grade: chosen.grade }}
            onSaved={() => navigation.dispatch(StackActions.popTo('MyShop'))}
          />
        </>
      ) : (
        <BookPicker onSelect={book => setChosen({ book })} />
      )}
    </FormScreen>
  );
}

// 판매가를 정할 때 참고할 최근 거래가 (FR-MK-14). 불러오지 못해도 판매 등록은 할 수 있다.
function RecentPrices({ isbn }: { isbn: string }) {
  const { data, error } = useLoad<RecentTrades>(
    `/api/recent-trades?${toQuery([['isbn', isbn]])}`,
  );
  return (
    <View style={styles.recent}>
      <Text accessibilityRole="header" style={styles.title}>
        최근 6개월 거래가
      </Text>
      {!data && <Text style={styles.sub}>{error ?? '불러오는 중...'}</Text>}
      {data?.grades.length === 0 && (
        <Text style={styles.sub}>
          최근 6개월 동안 거래된 회원 중고가 없습니다.{' '}
          {data.newPrice === null
            ? '지금 판매하는 새 책도 없습니다.'
            : `새 책은 ${won(data.newPrice)}에 팔고 있습니다.`}
        </Text>
      )}
      {data?.grades.map(({ grade, averagePrice, trades }) => (
        <View key={grade}>
          <Text style={styles.text}>
            {grades[grade]} 평균 {won(averagePrice)}
          </Text>
          {trades.map((trade, index) => (
            <View key={index} accessible style={styles.trade}>
              <Text style={styles.sub}>{formatDate(trade.completedAt)}</Text>
              <Text style={styles.sub}>{won(trade.price)}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  recent: {
    gap: 8,
    padding: 14,
    borderRadius: 8,
    backgroundColor: colors.soft,
  },
  trade: { flexDirection: 'row', justifyContent: 'space-between' },
});
