import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { postJson } from '../lib/api';
import { useSession } from '../lib/session';
import { colors } from '../theme';
import { QuantityForm } from './QuantityForm';
import { Button, ErrorText } from './ui';

type Props = { productId: number; title: string; withQuantity?: boolean };

// 장바구니에 담거나 바로 구매한다. 새 책은 수량을 입력하고, 중고 상품은 1개씩 산다.
export function AddToCart({ productId, title, withQuantity = false }: Props) {
  const navigation = useNavigation();
  const { user } = useSession();
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string>();

  async function add(quantity: number) {
    if (!user) return navigation.navigate('Login');
    setError(undefined);
    setAdded(false);
    setPending(true);
    const result = await postJson('/api/cart-items', { productId, quantity });
    setPending(false);
    if (result.ok) setAdded(true);
    else if (result.error.code === 'LOGIN_REQUIRED')
      navigation.navigate('Login');
    else setError(result.error.message);
  }

  // 살 수 있는지와 로그인했는지는 구매 화면이 확인한다.
  const buy = (quantity: number) =>
    navigation.navigate('Checkout', { items: `${productId}:${quantity}` });

  return (
    <View style={styles.box}>
      {withQuantity ? (
        <QuantityForm
          title={title}
          initial={1}
          buttonText="장바구니 담기"
          pending={pending}
          onSubmit={add}
          onBuy={buy}
        />
      ) : (
        <View style={styles.row}>
          <Button
            title="장바구니 담기"
            kind="line"
            disabled={pending}
            onPress={() => add(1)}
          />
          <Button title="바로 구매" disabled={pending} onPress={() => buy(1)} />
        </View>
      )}
      {added && (
        <View style={styles.added}>
          <Text accessibilityLiveRegion="polite" style={styles.text}>
            장바구니에 담았습니다.
          </Text>
          <Text
            accessibilityRole="link"
            onPress={() =>
              navigation.navigate('Tabs', { screen: 'Cart' }, { pop: true })
            }
            style={styles.link}
          >
            장바구니 보기
          </Text>
        </View>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, marginTop: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  added: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  text: { fontSize: 15, color: colors.text },
  link: { fontSize: 15, fontWeight: '600', color: colors.green },
});
