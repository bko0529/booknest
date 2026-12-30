import { StyleSheet, TextInput, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './ui';

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
};

export const SearchBox = ({ value, onChange, onSubmit }: Props) => (
  <View style={styles.box}>
    <TextInput
      accessibilityLabel="도서 검색어"
      placeholder="제목, 저자, 출판사, ISBN"
      placeholderTextColor={colors.subText}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      returnKeyType="search"
      autoCorrect={false}
      maxLength={100}
      style={styles.input}
    />
    <Button title="검색" onPress={onSubmit} />
  </View>
);

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
    fontSize: 16,
    color: colors.text,
  },
});
