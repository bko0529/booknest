import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  Checkbox,
  ErrorText,
  FormScreen,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { deleteJson } from '../lib/api';
import { won } from '../lib/format';
import { useSession } from '../lib/session';
import type { Profile, WithdrawalBlocker } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

// 남은 일을 처리하는 화면
const screens = {
  ORDER: 'Orders',
  RETURN: 'Orders',
  SALE: 'ShopOrders',
  BUYBACK: 'Buybacks',
  PRODUCT: 'MyShop',
  SETTLEMENT: 'Settlements',
} as const;

export const WithdrawalScreen = () => (
  <LoginRequired>
    <Withdrawal />
  </LoginRequired>
);

// 남은 일이 없으면 탈퇴할 수 있다 (FR-UM-07).
function Withdrawal() {
  const navigation = useNavigation();
  const me = useLoad<Profile>('/api/users/me');
  const left = useLoad<{ blockers: WithdrawalBlocker[] }>(
    '/api/users/me/withdrawal-blockers',
  );
  useReturn(left.reload);
  if (!me.data || !left.data) {
    const error = me.error ?? left.error;
    return (
      <FormScreen>
        {error ? (
          <LoadError
            message={error}
            onRetry={() => {
              me.reload();
              left.reload();
            }}
          />
        ) : (
          <Loading />
        )}
      </FormScreen>
    );
  }
  const { blockers } = left.data;
  if (blockers.length > 0) {
    return (
      <FormScreen>
        <Text style={styles.text}>아래 일이 끝난 뒤에 탈퇴할 수 있습니다.</Text>
        {blockers.map(({ code, label, count }) => (
          <View key={code} style={styles.row}>
            <Text style={styles.text}>
              {label} {count.toLocaleString('ko-KR')}건
            </Text>
            {code !== 'DISPUTE' && (
              <LinkText
                label={`${label} 보기`}
                onPress={() => navigation.navigate(screens[code])}
              >
                보기
              </LinkText>
            )}
          </View>
        ))}
      </FormScreen>
    );
  }
  return (
    <WithdrawalForm
      pointBalance={me.data.pointBalance}
      onBlocked={left.reload}
    />
  );
}

type Props = { pointBalance: number; onBlocked: () => void };

function WithdrawalForm({ pointBalance, onBlocked }: Props) {
  const navigation = useNavigation();
  const { forget } = useSession();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function withdraw() {
    setError(undefined);
    setPending(true);
    const result = await deleteJson('/api/users/me');
    if (result.ok) {
      navigation.navigate('Tabs', { screen: 'Home' }, { pop: true });
      await forget();
      return Alert.alert(
        '탈퇴를 마쳤습니다',
        '그동안 북네스트를 이용해 주셔서 감사합니다.',
        [{ text: '확인' }],
      );
    }
    setPending(false);
    setError(result.error.message);
    // 그사이 주문이나 거래가 생겼으면 남은 일을 보여준다.
    onBlocked();
  }

  function submit() {
    if (!agreed) return setError('안내를 확인하고 체크해 주세요.');
    Alert.alert('정말 탈퇴할까요?', '되돌릴 수 없습니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '탈퇴', style: 'destructive', onPress: withdraw },
    ]);
  }

  return (
    <FormScreen>
      <Heading>탈퇴하기 전에 확인해 주세요</Heading>
      {[
        `남은 적립금 ${won(pointBalance)}은 사라지고 되돌릴 수 없습니다.`,
        '이름, 이메일, 닉네임, 전화번호, 생년월일, 정산 계좌, 배송지를 삭제합니다.',
        '알림, 장바구니, 관심 도서도 함께 삭제합니다.',
        '주문, 결제, 정산 기록과 리뷰는 남고, 이름 대신 ‘탈퇴한 회원’으로 보입니다.',
      ].map(line => (
        <Text key={line} style={styles.text}>
          • {line}
        </Text>
      ))}
      <Checkbox
        label="위 내용을 모두 확인했습니다."
        checked={agreed}
        onChange={checked => {
          setAgreed(checked);
          setError(undefined);
        }}
      />
      <ErrorText>{error}</ErrorText>
      <Button
        title={pending ? '탈퇴하는 중...' : '탈퇴하기'}
        kind="danger"
        disabled={pending}
        onPress={submit}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  text: { flexShrink: 1, fontSize: 15, lineHeight: 22, color: colors.text },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
});
