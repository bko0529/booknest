import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { colors } from '../theme';

type ButtonProps = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  kind?: 'main' | 'line';
};

export function Button({
  title,
  onPress,
  disabled = false,
  kind = 'main',
}: ButtonProps) {
  const line = kind === 'line';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        line && styles.lineButton,
        (pressed || disabled) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonText, line && styles.lineButtonText]}>
        {title}
      </Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string };

export function Field({ label, error, style, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error}
        placeholderTextColor={colors.subText}
        style={[styles.input, error ? styles.inputError : null, style]}
        {...input}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export const ErrorText = ({ children }: { children?: string }) =>
  children ? (
    <Text accessibilityRole="alert" style={styles.error}>
      {children}
    </Text>
  ) : null;

export const Loading = () => (
  <ActivityIndicator
    accessibilityLabel="불러오는 중"
    color={colors.green}
    style={styles.loading}
  />
);

// 받지 못했을 때의 안내와 다시 시도 버튼
export const LoadError = ({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) => (
  <View style={styles.loadError}>
    <ErrorText>{message}</ErrorText>
    <Button title="다시 시도" kind="line" onPress={onRetry} />
  </View>
);

export const Heading = ({ children }: { children: ReactNode }) => (
  <Text accessibilityRole="header" style={styles.heading}>
    {children}
  </Text>
);

type ChipsProps = {
  label: string;
  options: [value: string, text: string][];
  selected: string[];
  onPress: (value: string) => void;
  // 하나만 고르면 radio, 여러 개를 고르면 checkbox
  role: 'radio' | 'checkbox';
};

// 누르면 고르거나 빼는 작은 버튼 묶음
export const Chips = ({
  label,
  options,
  selected,
  onPress,
  role,
}: ChipsProps) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.chips}>
      {options.map(([value, text]) => {
        const checked = selected.includes(value);
        return (
          <Pressable
            key={value}
            accessibilityRole={role}
            accessibilityState={{ checked }}
            onPress={() => onPress(value)}
            style={[styles.chip, checked && styles.chipOn]}
          >
            <Text style={checked ? styles.chipTextOn : styles.chipText}>
              {text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

type CheckboxProps = {
  // 옆에 보여줄 글자. 없으면 accessibilityLabel로 무엇을 고르는지 알린다.
  label?: string;
  accessibilityLabel?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

export const Checkbox = ({
  label,
  accessibilityLabel = label,
  checked,
  disabled = false,
  onChange,
}: CheckboxProps) => (
  <Pressable
    accessibilityRole="checkbox"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ checked, disabled }}
    disabled={disabled}
    onPress={() => onChange(!checked)}
    hitSlop={10}
    style={[styles.checkbox, disabled && styles.dim]}
  >
    <View style={[styles.box, checked && styles.boxOn]}>
      {checked && <Text style={styles.check}>✓</Text>}
    </View>
    {label && <Text style={styles.checkboxText}>{label}</Text>}
  </Pressable>
);

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.green,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineButton: { backgroundColor: colors.background },
  dim: { opacity: 0.6 },
  buttonText: { fontSize: 16, fontWeight: '600', color: '#fff' },
  lineButtonText: { color: colors.green },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.background,
  },
  inputError: { borderColor: colors.red },
  error: { fontSize: 14, color: colors.red },
  loading: { padding: 32 },
  loadError: { gap: 12, paddingVertical: 24 },
  heading: { fontSize: 20, fontWeight: '700', color: colors.text },
  checkbox: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.subText,
  },
  boxOn: { borderColor: colors.green, backgroundColor: colors.green },
  check: { fontSize: 15, fontWeight: '700', color: '#fff' },
  checkboxText: { fontSize: 15, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  chipOn: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  chipText: { fontSize: 14, color: colors.text },
  chipTextOn: { fontSize: 14, fontWeight: '600', color: colors.green },
});
