import { StyleSheet, Text } from 'react-native';
import type { Person } from '../lib/identity';
import { colors } from '../theme';
import { Field } from './ui';

type Props = {
  values: Person;
  errors: Partial<Person>;
  phoneLabel?: string;
  onChange: (name: keyof Person, value: string) => void;
};

// 본인인증에 쓰는 이름, 생년월일, 전화번호 칸
export function PersonFields({
  values,
  errors,
  phoneLabel = '전화번호',
  onChange,
}: Props) {
  const field = (name: keyof Person) => ({
    value: values[name],
    error: errors[name],
    onChangeText: (value: string) => onChange(name, value),
  });
  return (
    <>
      <Field
        {...field('name')}
        label="이름"
        autoComplete="name"
        maxLength={50}
      />
      <Field
        {...field('birthDate')}
        label="생년월일"
        placeholder="예: 20000102"
        keyboardType="number-pad"
        maxLength={10}
      />
      <Field
        {...field('phone')}
        label={phoneLabel}
        keyboardType="phone-pad"
        maxLength={20}
      />
      <Text style={styles.sub}>
        테스트용 인증입니다. 실제로 본인을 확인하지 않습니다.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
