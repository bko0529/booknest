import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { colors } from '../theme';

type ButtonProps = {
  title: string;
  // 글자만으로 무엇을 누르는지 알 수 없을 때 화면 낭독기가 읽을 이름
  label?: string;
  onPress: () => void;
  disabled?: boolean;
  kind?: 'main' | 'line' | 'danger';
};

export function Button({
  title,
  label,
  onPress,
  disabled = false,
  kind = 'main',
}: ButtonProps) {
  const line = kind === 'line';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        line && styles.lineButton,
        kind === 'danger' && styles.dangerButton,
        (pressed || disabled) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonText, line && styles.lineButtonText]}>
        {title}
      </Text>
    </Pressable>
  );
}

type LinkProps = {
  children: string;
  label?: string;
  disabled?: boolean;
  onPress: () => void;
};

// 밑줄 친 글자를 누르는 작은 버튼
export const LinkText = ({
  children,
  label,
  disabled = false,
  onPress,
}: LinkProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    disabled={disabled}
    hitSlop={10}
    onPress={onPress}
    style={disabled && styles.dim}
  >
    <Text style={styles.link}>{children}</Text>
  </Pressable>
);

// 입력칸이 있는 화면. 키보드가 입력칸을 가리지 않게 화면을 올린다.
export const FormScreen = ({ children }: { children: ReactNode }) => (
  <ScrollView
    automaticallyAdjustKeyboardInsets
    keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag"
    contentContainerStyle={styles.screen}
  >
    {children}
  </ScrollView>
);

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string;
};

export function Field({ label, hint, error, style, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.subText}
        style={[styles.input, error ? styles.inputError : null, style]}
        {...input}
      />
      {hint && <Text style={styles.hint}>{hint}</Text>}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

// 여러 줄을 쓰는 입력칸
export const TextArea = (props: FieldProps) => (
  <Field {...props} multiline style={styles.area} />
);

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
  dangerButton: { borderColor: colors.red, backgroundColor: colors.red },
  lineButton: { backgroundColor: colors.background },
  dim: { opacity: 0.6 },
  buttonText: { fontSize: 16, fontWeight: '600', color: '#fff' },
  lineButtonText: { color: colors.green },
  link: {
    fontSize: 15,
    color: colors.green,
    textDecorationLine: 'underline',
  },
  screen: { padding: 20, gap: 16 },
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
  area: { minHeight: 120, paddingVertical: 12, textAlignVertical: 'top' },
  inputError: { borderColor: colors.red },
  hint: { fontSize: 13, color: colors.subText },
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
