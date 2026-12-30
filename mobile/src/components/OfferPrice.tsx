import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { postJson } from '../lib/api';
import { formatDateTime, won } from '../lib/format';
import { useSession } from '../lib/session';
import type { MemberProduct, MyOffer } from '../lib/types';
import { colors } from '../theme';
import { Button, ErrorText, Field, LinkText } from './ui';

const MAX_OFFERS = 3;

type Props = {
  product: MemberProduct;
  // 이 상품에 내가 보낸 마지막 제안
  offer?: MyOffer;
  onSent: () => void;
};

// 내가 보낸 제안의 상태를 보여주고, 제안할 수 있으면 가격을 받는다 (FR-MK-17).
export function OfferPrice({ product, offer, onSent }: Props) {
  const navigation = useNavigation();
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const name = `${product.sellerNickname}님의 중고 ${won(product.price)}`;
  // 판매가의 50% 이상, 판매가 미만에서 100원 단위로 고를 수 있는 가격
  const min = Math.ceil(product.price / 200) * 100;
  const max = product.price - 100;

  if (offer?.status === 'WAITING') {
    return (
      <Text style={[styles.text, styles.waiting]}>
        {won(offer.price)}을 제안했습니다. {formatDateTime(offer.expiresAt)}까지
        답을 기다립니다.
      </Text>
    );
  }
  if (offer?.status === 'ACCEPTED') {
    return (
      <View style={styles.accepted}>
        <Text style={styles.strong}>
          {won(offer.price)} 제안이 수락되었습니다.{' '}
          {formatDateTime(offer.expiresAt)}까지 이 가격에 살 수 있습니다.
        </Text>
        <Text style={styles.text}>
          상품을 맡아 두지 않으므로 다른 회원이 판매가로 먼저 살 수 있습니다.
        </Text>
        <Button
          title="제안한 가격으로 구매"
          label={`${name} 제안한 가격으로 구매`}
          onPress={() =>
            navigation.navigate('Checkout', { items: `${product.id}:1` })
          }
        />
      </View>
    );
  }
  if (!product.acceptsOffers || min > max || user?.id === product.sellerId) {
    return null;
  }
  if (!user) {
    return (
      <View style={styles.box}>
        <LinkText
          label={`로그인하고 ${name}에 가격 제안`}
          onPress={() => navigation.navigate('Login')}
        >
          가격 제안하기
        </LinkText>
      </View>
    );
  }
  const left = MAX_OFFERS - (offer?.count ?? 0);
  return (
    <View style={styles.box}>
      {(offer?.status === 'REJECTED' || offer?.status === 'EXPIRED') && (
        <Text style={styles.text}>
          {won(offer.price)} 제안이{' '}
          {offer.status === 'REJECTED' ? '거절' : '만료'}되었습니다.
        </Text>
      )}
      {left <= 0 ? (
        <Text style={styles.sub}>
          이 상품에는 더 제안할 수 없습니다. 한 상품에 3번까지 제안할 수
          있습니다.
        </Text>
      ) : open ? (
        <OfferForm
          productId={product.id}
          min={min}
          max={max}
          onSent={() => {
            setOpen(false);
            onSent();
          }}
          onClose={() => setOpen(false)}
        />
      ) : (
        <LinkText
          label={`${name}에 가격 제안하기`}
          onPress={() => setOpen(true)}
        >
          {`가격 제안하기 (${left}번 남음)`}
        </LinkText>
      )}
    </View>
  );
}

type FormProps = {
  productId: number;
  min: number;
  max: number;
  onSent: () => void;
  onClose: () => void;
};

function OfferForm({ productId, min, max, onSent, onClose }: FormProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  // 서버도 같은 규칙으로 다시 검사한다.
  async function submit() {
    const price = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || price % 100 !== 0) {
      return setError('제안 가격을 100원 단위로 입력해 주세요.');
    }
    if (price < min || price > max) {
      return setError(`${won(min)}부터 ${won(max)}까지 제안할 수 있습니다.`);
    }
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/products/${productId}/offers`, {
      price,
    });
    setPending(false);
    if (result.ok) onSent();
    else setError(result.error.message);
  }

  return (
    <View style={styles.form}>
      <Text style={styles.sub}>
        판매 회원이 48시간 안에 답합니다. 답이 없거나 판매가가 바뀌면
        만료됩니다. 수락되면 24시간 동안 제안한 가격에 살 수 있고, 배송비는 따로
        냅니다.
      </Text>
      <Text style={styles.strong}>
        상품을 맡아 두지 않습니다. 수락된 뒤에도 다른 회원이 판매가로 먼저 살 수
        있습니다.
      </Text>
      <Field
        label="제안 가격 (원)"
        hint={`${won(min)}부터 ${won(max)}까지, 100원 단위`}
        value={value}
        error={error}
        onChangeText={next => {
          setValue(next);
          setError(undefined);
        }}
        keyboardType="number-pad"
        maxLength={8}
      />
      <Button
        title={pending ? '제안하는 중...' : '제안하기'}
        disabled={pending}
        onPress={submit}
      />
      <Button
        title="제안 그만두기"
        kind="line"
        disabled={pending}
        onPress={onClose}
      />
    </View>
  );
}

// 받지 못했을 때의 안내. 가격 제안 말고는 그대로 쓸 수 있다.
export const OffersError = ({ message }: { message?: string }) => (
  <ErrorText>
    {message && `내가 보낸 가격 제안을 불러오지 못했습니다. ${message}`}
  </ErrorText>
);

const styles = StyleSheet.create({
  box: { gap: 8, alignItems: 'flex-start', marginTop: 10 },
  accepted: {
    marginTop: 10,
    gap: 8,
    padding: 12,
    borderRadius: 6,
    backgroundColor: colors.greenSoft,
  },
  form: {
    alignSelf: 'stretch',
    gap: 12,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  waiting: { marginTop: 10 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  strong: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
  },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
