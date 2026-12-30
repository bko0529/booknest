import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  ErrorText,
  Field,
  FormScreen,
  LoadError,
  Loading,
} from '../components/ui';
import { putJson } from '../lib/api';
import { won } from '../lib/format';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

const path = '/api/users/me/bundle-discount';
const rules = [
  '한 주문에서 내 상품을 2권 이상 사면 정한 금액을 한 번 할인합니다.',
  '할인 금액이 상품 금액 이상이면 할인하지 않습니다.',
  '정산할 때는 할인한 금액을 뺀 판매 금액으로 계산합니다.',
  '할인을 바꾸거나 해제해도 이미 받은 주문은 그대로입니다.',
];

export const BundleDiscountScreen = () => (
  <LoginRequired>
    <BundleDiscount />
  </LoginRequired>
);

// 내 상품을 함께 사면 깎아 줄 금액을 정한다 (FR-MK-19).
function BundleDiscount() {
  const { data, error, reload } = useLoad<{ amount: number | null }>(path);
  return (
    <FormScreen>
      {rules.map(rule => (
        <Text key={rule} style={styles.sub}>
          • {rule}
        </Text>
      ))}
      {data ? (
        // 저장하면 새 금액으로 폼을 다시 만든다.
        <DiscountForm key={data.amount} amount={data.amount} onSaved={reload} />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

type Props = { amount: number | null; onSaved: () => void };

function DiscountForm({ amount, onSaved }: Props) {
  const [value, setValue] = useState(amount === null ? '' : String(amount));
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function save(next: number | null) {
    setError(undefined);
    setFormError(undefined);
    setPending(true);
    const result = await putJson(path, { amount: next });
    setPending(false);
    if (result.ok) onSaved();
    else setFormError(result.error.message);
  }

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit() {
    const next = Number(value.trim());
    if (
      !/^\d+$/.test(value.trim()) ||
      next < 500 ||
      next > 10_000 ||
      next % 100 !== 0
    ) {
      return setError(
        '할인 금액을 500원부터 10,000원까지 100원 단위로 입력해 주세요.',
      );
    }
    save(next);
  }

  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.now}>
        {amount === null
          ? '지금은 묶음 할인을 하지 않습니다.'
          : `지금 2권 이상 함께 사면 ${won(amount)}을 할인합니다.`}
      </Text>
      <Field
        label="할인 금액 (원)"
        hint="500원부터 10,000원까지, 100원 단위"
        value={value}
        error={error}
        onChangeText={next => {
          setValue(next);
          setError(undefined);
        }}
        keyboardType="number-pad"
        maxLength={6}
      />
      <ErrorText>{formError}</ErrorText>
      <Button
        title={pending ? '저장하는 중...' : '저장'}
        disabled={pending}
        onPress={submit}
      />
      {amount !== null && (
        <Button
          title="묶음 할인 해제"
          kind="line"
          disabled={pending}
          onPress={() => save(null)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  now: {
    padding: 14,
    borderRadius: 8,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
    backgroundColor: colors.greenSoft,
  },
});
