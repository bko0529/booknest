import { type StaticScreenProps, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  Chips,
  ErrorText,
  FormScreen,
  Heading,
} from '../components/ui';
import { getJson, postJson, toQuery } from '../lib/api';
import { won } from '../lib/format';
import { grades, productTypes } from '../lib/labels';
import type { Combination, FoundCombination } from '../lib/types';
import { colors } from '../theme';

// 장바구니에서 고른 상품
type Props = StaticScreenProps<{ productIds: number[]; titles: string[] }>;

export const CombinationScreen = ({ route }: Props) => (
  <LoginRequired>
    <Finder {...route.params} />
  </LoginRequired>
);

// 같은 책의 다른 상품까지 비교해 가장 싼 조합을 찾는다 (FR-OR-11).
function Finder({ productIds, titles }: Props['route']['params']) {
  const navigation = useNavigation();
  const [types, setTypes] = useState(Object.keys(productTypes));
  const [minGrade, setMinGrade] = useState('FAIR');
  const [found, setFound] = useState<FoundCombination>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  // 조건을 바꾸면 전에 찾은 결과는 맞지 않으므로 지운다.
  function change(update: () => void) {
    update();
    setFound(undefined);
    setError(undefined);
  }

  async function find() {
    setFound(undefined);
    setError(undefined);
    if (types.length === 0) {
      return setError('판매 유형을 하나 이상 골라 주세요.');
    }
    setPending(true);
    const query = toQuery([
      ['selected', productIds.join(',')],
      ['types', types.join(',')],
      ['minGrade', minGrade],
    ]);
    const result = await getJson<FoundCombination>(
      `/api/cart-combinations?${query}`,
    );
    setPending(false);
    if (result.ok) setFound(result.data);
    else setError(result.error.message);
  }

  async function apply({ groups, totalAmount }: Combination) {
    setError(undefined);
    setPending(true);
    const items = groups
      .flatMap(group => group.items)
      .map(({ productId, price }) => ({ productId, price }));
    const result = await postJson('/api/cart-combinations', {
      items,
      totalAmount,
    });
    setPending(false);
    if (result.ok) return navigation.navigate('Tabs', { screen: 'Cart' });
    // 상태나 가격이 바뀌었으면 찾은 결과를 지워 다시 찾게 한다.
    if (result.error.code === 'COMBINATION_CHANGED') setFound(undefined);
    setError(result.error.message);
  }

  return (
    <FormScreen>
      <Text style={styles.text}>
        같은 책의 다른 상품까지 비교해, 묶음 할인과 배송비를 합친 금액이 가장
        적은 조합을 찾습니다.
      </Text>
      <View style={styles.box}>
        <Heading>고른 도서 {titles.length}권</Heading>
        {titles.map(title => (
          <Text key={title} style={styles.text}>
            · {title}
          </Text>
        ))}
      </View>
      <Chips
        label="판매 유형"
        role="checkbox"
        options={Object.entries(productTypes)}
        selected={types}
        onPress={type =>
          change(() =>
            setTypes(
              types.includes(type)
                ? types.filter(other => other !== type)
                : [...types, type],
            ),
          )
        }
      />
      <Chips
        label="가장 낮은 중고 등급"
        role="radio"
        options={Object.entries(grades)}
        selected={[minGrade]}
        onPress={grade => change(() => setMinGrade(grade))}
      />
      <Button
        title={pending ? '잠시만 기다려 주세요...' : '조합 찾기'}
        disabled={pending}
        onPress={find}
      />
      <ErrorText>{error}</ErrorText>
      {found && <Notes found={found} />}
      {found?.best && (
        <>
          <Heading>{summary(found.current, found.best, found.isBetter)}</Heading>
          <Compared title="지금 조합" combination={found.current} />
          <Compared
            title="찾은 조합"
            combination={found.best}
            before={found.current}
          />
          {found.isBetter && (
            <View style={styles.box}>
              <Button
                title="찾은 조합으로 장바구니 바꾸기"
                disabled={pending}
                onPress={() => apply(found.best)}
              />
              <Text style={styles.sub}>
                누르기 전에는 장바구니가 바뀌지 않습니다.
              </Text>
            </View>
          )}
        </>
      )}
    </FormScreen>
  );
}

function summary(current: Combination, best: Combination, isBetter: boolean) {
  if (!isBetter) return '지금 담은 조합이 이미 가장 쌉니다.';
  const saved = current.totalAmount - best.totalAmount;
  return saved > 0
    ? `${won(saved)}을 아낄 수 있습니다.`
    : `금액은 같지만 배송을 ${current.groups.length}번에서 ${best.groups.length}번으로 줄일 수 있습니다.`;
}

function Notes({ found }: { found: FoundCombination }) {
  const { duplicated, unmatched, best } = found;
  const names = (books: typeof duplicated) =>
    books.map(book => `「${book.title}」`).join(', ');
  return (
    <>
      {duplicated.length > 0 && (
        <Text style={styles.text}>
          같은 도서를 2권 이상 담아 조합에서 뺐습니다: {names(duplicated)}
        </Text>
      )}
      {unmatched.length > 0 && (
        <Text style={styles.text}>
          조건에 맞는 상품이 없습니다: {names(unmatched)}
          {best
            ? '. 나머지 도서로 찾았습니다.'
            : '. 조건을 바꿔 다시 찾아 주세요.'}
        </Text>
      )}
      {best && duplicated.length + unmatched.length > 0 && (
        <Text style={styles.sub}>
          뺀 도서와 함께 사면 배송비와 묶음 할인이 아래 금액과 달라질 수
          있습니다.
        </Text>
      )}
    </>
  );
}

type ComparedProps = {
  title: string;
  combination: Combination;
  // 있으면 이 조합에 없던 상품에 "바뀜"을 붙인다.
  before?: Combination;
};

function Compared({ title, combination, before }: ComparedProps) {
  const old = before?.groups
    .flatMap(group => group.items)
    .map(item => item.productId);
  return (
    <View style={styles.combination}>
      <Heading>{title}</Heading>
      {combination.groups.map(group => (
        <View key={group.sellerId ?? 'booknest'} style={styles.group}>
          <Text style={styles.name}>
            {group.sellerId === null
              ? '북네스트 배송'
              : `${group.sellerNickname}님 배송`}
          </Text>
          {group.items.map(item => (
            <View key={item.productId} accessible style={styles.item}>
              <View style={styles.info}>
                <Text style={styles.text}>
                  {item.title}
                  {old && !old.includes(item.productId) && (
                    <Text style={styles.changed}> 바뀜</Text>
                  )}
                </Text>
                <Text style={styles.sub}>
                  {productTypes[item.type]}
                  {item.grade && ` · 등급 ${grades[item.grade]}`}
                  {item.offered && ' · 제안 가격'}
                </Text>
              </View>
              <Text style={styles.text}>{won(item.price)}</Text>
            </View>
          ))}
          <Text style={styles.fee}>
            {group.discountAmount > 0 &&
              `묶음 할인 -${won(group.discountAmount)}, `}
            배송비 {won(group.shippingFee)}
          </Text>
        </View>
      ))}
      <Lines rows={[]} total={['총 금액', won(combination.totalAmount)]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  combination: {
    gap: 14,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  group: { gap: 8 },
  item: { flexDirection: 'row', gap: 12 },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  changed: { fontWeight: '700', color: colors.green },
  fee: { fontSize: 14, textAlign: 'right', color: colors.text },
});
