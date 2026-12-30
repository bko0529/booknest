import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { getJson, postJson, toQuery } from '../lib/api';
import { colors } from '../theme';
import { Button, Checkbox, ErrorText, Field } from './ui';

const emptyValues = {
  recipient: '',
  phone: '',
  zipcode: '',
  address: '',
  addressDetail: '',
};
type Values = typeof emptyValues;
type FieldName = keyof Values;
type Errors = Partial<Record<FieldName | 'form', string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function check(values: Values): Errors {
  const errors: Errors = {};
  if (!values.recipient.trim()) {
    errors.recipient = '수령인 이름을 입력해 주세요.';
  }
  if (!/^0\d{8,10}$/.test(values.phone.replace(/[\s-]/g, ''))) {
    errors.phone = '연락처를 확인해 주세요. 예: 010-1234-5678';
  }
  if (!values.zipcode) {
    errors.zipcode = '주소 찾기에서 주소를 골라 주세요.';
  }
  if (!values.addressDetail.trim()) {
    errors.addressDetail = '상세 주소를 입력해 주세요.';
  }
  return errors;
}

type Props = {
  // 첫 배송지는 서버가 기본 배송지로 지정한다.
  first: boolean;
  onSaved: (id: number) => void;
  onCancel: () => void;
};

// 새 배송지를 등록한다 (FR-OR-05).
export function AddressForm({ first, onSaved, onCancel }: Props) {
  const [values, setValues] = useState(emptyValues);
  const [isDefault, setIsDefault] = useState(first);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  function change(changes: Partial<Values>) {
    setValues(before => ({ ...before, ...changes }));
    const fixed = Object.fromEntries(
      Object.keys(changes).map(name => [name, undefined]),
    );
    setErrors(before => ({ ...before, ...fixed }));
  }

  async function save() {
    const invalid = check(values);
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;
    setPending(true);
    const result = await postJson<{ id: number }>('/api/addresses', {
      ...values,
      isDefault,
    });
    setPending(false);
    if (result.ok) onSaved(result.data.id);
    else setErrors({ form: result.error.message });
  }

  const field = (name: FieldName) => ({
    value: values[name],
    error: errors[name],
    onChangeText: (value: string) => change({ [name]: value }),
  });

  return (
    <View style={styles.form}>
      <Field {...field('recipient')} label="받는 사람 이름" maxLength={50} />
      <Field
        {...field('phone')}
        label="받는 사람 연락처"
        keyboardType="phone-pad"
        maxLength={20}
      />
      <AddressLookup onSelect={change} />
      <Text style={styles.chosen}>
        {values.zipcode
          ? `(${values.zipcode}) ${values.address}`
          : '아직 주소를 고르지 않았습니다.'}
      </Text>
      <ErrorText>{errors.zipcode}</ErrorText>
      <Field {...field('addressDetail')} label="상세 주소" maxLength={200} />
      {first ? (
        <Text style={styles.sub}>
          처음 등록하는 배송지는 기본 배송지가 됩니다.
        </Text>
      ) : (
        <Checkbox
          label="기본 배송지로 지정"
          checked={isDefault}
          onChange={setIsDefault}
        />
      )}
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '저장하는 중...' : '등록'}
        disabled={pending}
        onPress={save}
      />
      <Button title="등록 취소" kind="line" onPress={onCancel} />
    </View>
  );
}

type Found = { zipcode: string; address: string };

// 도로명 주소로 우편번호를 찾는다.
function AddressLookup({ onSelect }: { onSelect: (found: Found) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Found[]>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function search() {
    if (pending) return;
    Keyboard.dismiss();
    setPending(true);
    setError(undefined);
    setResults(undefined);
    const result = await getJson<{ results: Found[] }>(
      `/api/address-lookups?${toQuery([['query', query]])}`,
    );
    setPending(false);
    if (result.ok) setResults(result.data.results);
    else setError(result.error.message);
  }

  return (
    <View style={styles.lookup}>
      <Field
        label="주소 찾기"
        value={query}
        error={error}
        onChangeText={setQuery}
        onSubmitEditing={search}
        returnKeyType="search"
        maxLength={100}
      />
      <Text style={styles.sub}>
        연습용 주소만 나옵니다. 예: 달빛로, 책갈피로, 예시도
      </Text>
      <Button
        title={pending ? '찾는 중...' : '주소 찾기'}
        kind="line"
        disabled={pending}
        onPress={search}
      />
      {results?.length === 0 && (
        <Text accessibilityLiveRegion="polite" style={styles.sub}>
          찾는 주소가 없습니다. 도로 이름을 확인해 주세요.
        </Text>
      )}
      {results?.map(found => (
        <Pressable
          key={`${found.zipcode} ${found.address}`}
          accessibilityRole="button"
          onPress={() => {
            onSelect(found);
            setResults(undefined);
          }}
          style={styles.result}
        >
          <Text style={styles.text}>
            ({found.zipcode}) {found.address}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 14,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  lookup: { gap: 8 },
  chosen: {
    padding: 12,
    borderRadius: 6,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.soft,
  },
  result: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  text: { fontSize: 15, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
