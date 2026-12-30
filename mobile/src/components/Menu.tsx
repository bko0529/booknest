import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';
import { colors } from '../theme';

type MenuProps = { title?: string; children: ReactNode };

// 다른 화면으로 가는 줄을 모아 보여준다.
export const Menu = ({ title, children }: MenuProps) => (
  <View>
    {title && (
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
    )}
    <View style={styles.menu}>{children}</View>
  </View>
);

export const MenuItem = ({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={title}
    onPress={onPress}
    style={({ pressed }) => [styles.item, pressed && styles.pressed]}
  >
    <Text style={styles.itemText}>{title}</Text>
    <Text style={styles.arrow}>›</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  title: {
    marginBottom: 8,
    fontSize: 14,
    fontWeight: '600',
    color: colors.subText,
  },
  menu: { borderTopWidth: 1, borderTopColor: colors.line },
  item: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  itemText: { fontSize: 16, color: colors.text },
  arrow: { fontSize: 22, color: colors.subText },
});
