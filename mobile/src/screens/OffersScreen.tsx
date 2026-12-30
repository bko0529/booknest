import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { Button, ErrorText } from '../components/ui';
import { postJson } from '../lib/api';
import { formatDate, formatDateTime, won } from '../lib/format';
import { grades, offerStatuses } from '../lib/labels';
import type { ReceivedOffer } from '../lib/types';
import { usePages } from '../lib/use-load';
import { colors } from '../theme';

export const OffersScreen = () => (
  <LoginRequired>
    <Offers />
  </LoginRequired>
);

// 받은 가격 제안에 답한다 (FR-MK-17).
function Offers() {
  const pages = usePages<ReceivedOffer>('/api/price-offers/received', 'offers');
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <Text style={styles.sub}>
          48시간 안에 답해 주세요. 수락하면 제안한 회원이 24시간 동안 그 가격에
          살 수 있고, 그동안 다른 회원도 판매가로 살 수 있습니다.
        </Text>
      }
      renderItem={({ item }) => (
        <OfferRow offer={item} onAnswered={pages.reload} />
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="받은 가격 제안이 없습니다. 판매 등록이나 수정에서 가격 제안 받기를 켤 수 있습니다."
          more="제안 더 보기"
        />
      }
      ListFooterComponentStyle={styles.footer}
    />
  );
}

type RowProps = { offer: ReceivedOffer; onAnswered: () => void };

function OfferRow({ offer, onAnswered }: RowProps) {
  const navigation = useNavigation();
  const { id, title, status, buyerNickname } = offer;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const name = `${buyerNickname}님의 「${title}」 ${won(offer.price)} 제안`;

  const ask = (action: 'accept' | 'reject', label: string) =>
    Alert.alert(
      `제안을 ${label}할까요?`,
      `${name}\n답한 뒤에는 바꿀 수 없습니다.`,
      [
        { text: '아니요', style: 'cancel' },
        { text: label, onPress: () => answer(action) },
      ],
    );

  async function answer(action: 'accept' | 'reject') {
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/price-offers/${id}/${action}`, {});
    setPending(false);
    if (!result.ok) setError(result.error.message);
    // 그사이 만료됐을 수 있으므로 실패해도 목록을 새로 받는다.
    onAnswered();
  }

  return (
    <View style={styles.row}>
      <View style={styles.cover}>
        <BookCover url={offer.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text style={styles.status}>{offerStatuses[status]}</Text>
        <Text
          accessibilityRole="link"
          onPress={() => navigation.navigate('Book', { id: offer.bookId })}
          style={styles.title}
        >
          {title}
        </Text>
        <Text style={styles.sub}>
          등급 {grades[offer.grade]} · {buyerNickname}님 ·{' '}
          {formatDate(offer.createdAt)} 제안
        </Text>
        <Text style={styles.price}>
          {won(offer.price)}{' '}
          <Text style={styles.sub}>판매가 {won(offer.listedPrice)}</Text>
        </Text>
        {status === 'WAITING' && (
          <>
            <Text style={styles.text}>
              {formatDateTime(offer.expiresAt)}까지 답해 주세요.
            </Text>
            <View style={styles.actions}>
              <Button
                title="수락"
                label={`${name} 수락`}
                disabled={pending}
                onPress={() => ask('accept', '수락')}
              />
              <Button
                title="거절"
                label={`${name} 거절`}
                kind="line"
                disabled={pending}
                onPress={() => ask('reject', '거절')}
              />
            </View>
          </>
        )}
        {status === 'ACCEPTED' && (
          <Text style={styles.text}>
            {formatDateTime(offer.expiresAt)}까지 이 가격에 살 수 있습니다.
          </Text>
        )}
        <ErrorText>{error}</ErrorText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  footer: { marginTop: 16 },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  status: { fontSize: 14, fontWeight: '600', color: colors.green },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: colors.subText,
  },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
});
