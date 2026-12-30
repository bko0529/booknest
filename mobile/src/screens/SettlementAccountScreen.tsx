import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Done } from '../components/Done';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  Chips,
  ErrorText,
  Field,
  FormScreen,
  LoadError,
  Loading,
} from '../components/ui';
import { putJson } from '../lib/api';
import type { SettlementAccount } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

export const SettlementAccountScreen = () => (
  <LoginRequired>
    <Loaded />
  </LoginRequired>
);

function Loaded() {
  const saved = useLoad<{ account: SettlementAccount | null }>(
    '/api/users/me/settlement-account',
  );
  const banks = useLoad<{ banks: string[] }>('/api/banks');
  if (saved.data && banks.data) {
    return (
      <AccountForm account={saved.data.account} banks={banks.data.banks} />
    );
  }
  const error = saved.error ?? banks.error;
  return (
    <FormScreen>
      {error ? (
        <LoadError
          message={error}
          onRetry={() => {
            if (!saved.data) saved.reload();
            if (!banks.data) banks.reload();
          }}
        />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

type Errors = Partial<Record<keyof SettlementAccount | 'form', string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function validate(values: SettlementAccount): Errors {
  const errors: Errors = {};
  if (!values.bankName) errors.bankName = '은행을 선택해 주세요.';
  if (!/^\d{10,16}$/.test(values.accountNumber.replace(/[\s-]/g, ''))) {
    errors.accountNumber = '계좌번호는 숫자 10~16자리로 입력해 주세요.';
  }
  if (!values.accountHolder.trim()) {
    errors.accountHolder = '예금주를 입력해 주세요.';
  }
  return errors;
}

type Props = { account: SettlementAccount | null; banks: string[] };

// 책을 판 대금을 받을 계좌를 등록하거나 바꾼다 (FR-UM-06).
function AccountForm({ account, banks }: Props) {
  const [values, setValues] = useState(
    account ?? { bankName: '', accountNumber: '', accountHolder: '' },
  );
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  function change(name: keyof SettlementAccount, value: string) {
    setValues(before => ({ ...before, [name]: value }));
    setErrors(before => ({ ...before, [name]: undefined }));
  }

  async function submit() {
    const invalid = validate(values);
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;
    setPending(true);
    const result = await putJson('/api/users/me/settlement-account', values);
    setPending(false);
    if (result.ok) return setDone(true);
    const { code, message } = result.error;
    setErrors(
      code === 'ACCOUNT_HOLDER_MISMATCH'
        ? { accountHolder: message }
        : { form: message },
    );
  }

  if (done) {
    return (
      <Done>
        {account ? '정산 계좌를 바꿨습니다.' : '정산 계좌를 등록했습니다.'}
      </Done>
    );
  }
  return (
    <FormScreen>
      <Text style={styles.sub}>
        책을 판 대금을 받을 계좌입니다. 본인 이름으로 된 계좌만 등록할 수
        있습니다.
      </Text>
      <Chips
        label="은행"
        role="radio"
        options={banks.map(bank => [bank, bank])}
        selected={[values.bankName]}
        onPress={bank => change('bankName', bank)}
      />
      <ErrorText>{errors.bankName}</ErrorText>
      <Field
        label="계좌번호"
        hint="-는 넣어도 되고 빼도 됩니다."
        value={values.accountNumber}
        error={errors.accountNumber}
        onChangeText={value => change('accountNumber', value)}
        keyboardType="numbers-and-punctuation"
        autoComplete="off"
        maxLength={30}
      />
      <Field
        label="예금주"
        hint="회원 이름과 같아야 합니다."
        value={values.accountHolder}
        error={errors.accountHolder}
        onChangeText={value => change('accountHolder', value)}
        maxLength={50}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={
          pending ? '저장하는 중...' : account ? '계좌 바꾸기' : '계좌 등록'
        }
        disabled={pending}
        onPress={submit}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
