import { useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './ui';

type Props = {
  title: string;
  initial: number;
  buttonText: string;
  pending: boolean;
  onSubmit: (quantity: number) => void;
  // 있으면 바로 구매 버튼도 보여준다.
  onBuy?: (quantity: number) => void;
};

// 새 책의 수량을 입력하는 칸. 수량이 맞는지는 서버가 확인한다.
export function QuantityForm({
  title,
  initial,
  buttonText,
  pending,
  onSubmit,
  onBuy,
}: Props) {
  const [value, setValue] = useState(String(initial));
  // 숫자 키보드에는 완료 버튼이 없어서 직접 내린다.
  function send(action: (quantity: number) => void) {
    Keyboard.dismiss();
    action(Number(value));
  }
  return (
    <View style={styles.row}>
      <TextInput
        accessibilityLabel={`${title} 수량`}
        value={value}
        onChangeText={setValue}
        keyboardType="number-pad"
        maxLength={5}
        style={styles.input}
      />
      <Button
        title={buttonText}
        kind="line"
        disabled={pending}
        onPress={() => send(onSubmit)}
      />
      {onBuy && (
        <Button
          title="바로 구매"
          disabled={pending}
          onPress={() => send(onBuy)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    width: 56,
    minHeight: 48,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
    fontSize: 16,
    textAlign: 'center',
    color: colors.text,
  },
});
